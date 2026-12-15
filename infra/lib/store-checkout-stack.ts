import { CfnOutput, Duration, Fn, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  OriginRequestPolicy,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AttributeType, BillingMode, ProjectionType, Table } from 'aws-cdk-lib/aws-dynamodb';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { AwsCustomResource, AwsCustomResourcePolicy, PhysicalResourceId } from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

export interface SeedProduct {
  id: string;
  name: string;
  description: string;
  priceInCents: number;
  currency: string;
  stock: number;
  imageUrl: string;
}

export interface StoreCheckoutProps extends StackProps {
  /** Prefix of the tables and of the SSM parameters. */
  readonly prefix: string;
  /** Origin of the payment provider API, allowed in the CSP for card tokenization. */
  readonly paymentApiOrigin: string;
  /** Built Lambda bundle (backend/.lambda). */
  readonly lambdaAssetPath: string;
  /** Built SPA (frontend/dist); omitted in tests. */
  readonly siteAssetPath?: string;
  readonly products: SeedProduct[];
}

const TABLES = ['products', 'customers', 'transactions', 'deliveries'] as const;

/**
 * Serverless deployment:
 *   CloudFront ─┬─ /*      → private S3 bucket (SPA)
 *               └─ /api/*  → HTTP API → Lambda (NestJS) → DynamoDB
 * One HTTPS origin for the browser: no CORS, one set of security headers.
 */
export class StoreCheckoutStack extends Stack {
  constructor(scope: Construct, id: string, props: StoreCheckoutProps) {
    super(scope, id, props);
    const { prefix } = props;

    const tables = Object.fromEntries(
      TABLES.map((name) => [
        name,
        new Table(this, `${name}-table`, {
          tableName: `${prefix}-${name}`,
          partitionKey: { name: 'id', type: AttributeType.STRING },
          billingMode: BillingMode.PAY_PER_REQUEST,
          pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      ]),
    ) as Record<(typeof TABLES)[number], Table>;

    tables.transactions.addGlobalSecondaryIndex({
      indexName: 'reference-index',
      partitionKey: { name: 'reference', type: AttributeType.STRING },
      projectionType: ProjectionType.KEYS_ONLY,
    });

    const parametersPath = `/${prefix}`;
    const api = new LambdaFunction(this, 'api-function', {
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      handler: 'index.handler',
      code: Code.fromAsset(props.lambdaAssetPath),
      memorySize: 512,
      // The provider call takes a few seconds; leave room for it.
      timeout: Duration.seconds(20),
      logGroup: new LogGroup(this, 'api-logs', {
        retention: RetentionDays.TWO_WEEKS,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
      environment: {
        NODE_ENV: 'production',
        PERSISTENCE: 'dynamodb',
        TABLE_PREFIX: prefix,
        SSM_PARAMETERS_PATH: parametersPath,
      },
    });
    Object.values(tables).forEach((table) => table.grantReadWriteData(api));
    api.addToRolePolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ['ssm:GetParametersByPath'],
        resources: [this.formatArn({ service: 'ssm', resource: 'parameter', resourceName: prefix })],
      }),
    );

    const httpApi = new HttpApi(this, 'http-api', {
      apiName: `${prefix}-api`,
      defaultIntegration: new HttpLambdaIntegration('api-integration', api),
      createDefaultStage: false,
    });
    // Coarse throttling at the edge; the API adds per-IP limits on top.
    httpApi.addStage('default-stage', {
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 50, burstLimit: 100 },
    });

    const site = new Bucket(this, 'site-bucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const securityHeaders = new ResponseHeadersPolicy(this, 'security-headers', {
      securityHeadersBehavior: {
        strictTransportSecurity: { accessControlMaxAge: Duration.days(365), includeSubdomains: true, preload: true, override: true },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
        xssProtection: { protection: true, modeBlock: true, override: true },
        contentSecurityPolicy: {
          contentSecurityPolicy: [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' data:",
            `connect-src 'self' ${props.paymentApiOrigin}`,
            "font-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
            'upgrade-insecure-requests',
          ].join('; '),
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [
          { header: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self)', override: true },
          { header: 'Cross-Origin-Opener-Policy', value: 'same-origin', override: true },
        ],
      },
    });

    // "https://abc.execute-api.us-east-2.amazonaws.com" -> "abc.execute-api.us-east-2.amazonaws.com"
    const apiDomain = Fn.select(2, Fn.split('/', httpApi.apiEndpoint));

    const distribution = new Distribution(this, 'distribution', {
      comment: `${prefix} storefront`,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(site),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: securityHeaders,
        compress: true,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new HttpOrigin(apiDomain),
          viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          compress: true,
        },
      },
    });

    if (props.siteAssetPath) {
      new BucketDeployment(this, 'site-deployment', {
        sources: [Source.asset(props.siteAssetPath)],
        destinationBucket: site,
        distribution,
        distributionPaths: ['/*'],
        memoryLimit: 512,
      });
    }

    // Seeds the dummy products once (and again only if the catalog changes).
    const seedItems = props.products.map((product) => ({
      PutRequest: {
        Item: {
          id: { S: product.id },
          name: { S: product.name },
          description: { S: product.description },
          priceInCents: { N: String(product.priceInCents) },
          currency: { S: product.currency },
          stock: { N: String(product.stock) },
          imageUrl: { S: product.imageUrl },
        },
      },
    }));
    const seedCall = {
      service: 'DynamoDB',
      action: 'batchWriteItem',
      parameters: { RequestItems: { [tables.products.tableName]: seedItems } },
      physicalResourceId: PhysicalResourceId.of(`${prefix}-products-seed-v1`),
    };
    const seed = new AwsCustomResource(this, 'seed-products', {
      onCreate: seedCall,
      policy: AwsCustomResourcePolicy.fromSdkCalls({ resources: [tables.products.tableArn] }),
      installLatestAwsSdk: false,
    });
    seed.node.addDependency(tables.products);

    new CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'ApiUrl', { value: `https://${distribution.distributionDomainName}/api` });
    new CfnOutput(this, 'SwaggerUrl', { value: `https://${distribution.distributionDomainName}/api/docs` });
    new CfnOutput(this, 'SiteBucket', { value: site.bucketName });
    new CfnOutput(this, 'ParametersPath', { value: parametersPath });
  }
}
