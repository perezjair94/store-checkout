import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StoreCheckoutStack } from '../lib/store-checkout-stack';

const lambdaDir = mkdtempSync(join(tmpdir(), 'lambda-'));
writeFileSync(join(lambdaDir, 'index.js'), 'exports.handler = async () => ({});');

const template = Template.fromStack(
  new StoreCheckoutStack(new App(), 'Test', {
    prefix: 'store-checkout',
    paymentApiOrigin: 'https://provider.test',
    lambdaAssetPath: lambdaDir,
    products: [{ id: 'p1', name: 'P', description: 'D', priceInCents: 100, currency: 'COP', stock: 2, imageUrl: '/p.webp' }],
  }),
);

describe('StoreCheckoutStack', () => {
  it('creates the four tables, with the reference index on transactions', () => {
    template.resourceCountIs('AWS::DynamoDB::Table', 4);
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'store-checkout-transactions',
      GlobalSecondaryIndexes: [Match.objectLike({ IndexName: 'reference-index' })],
    });
  });

  it('runs the API on Lambda with secrets from SSM, not in its environment', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs22.x',
      Environment: {
        Variables: Match.objectEquals({
          NODE_ENV: 'production',
          PERSISTENCE: 'dynamodb',
          TABLE_PREFIX: 'store-checkout',
          SSM_PARAMETERS_PATH: '/store-checkout',
        }),
      },
    });
  });

  it('keeps the bucket private and serves everything over HTTPS with security headers', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicAcls: true, RestrictPublicBuckets: true }),
    });
    template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: Match.objectLike({
          ContentSecurityPolicy: Match.objectLike({
            ContentSecurityPolicy: Match.stringLikeRegexp("connect-src 'self' https://provider.test"),
          }),
          StrictTransportSecurity: Match.objectLike({ AccessControlMaxAgeSec: 31536000 }),
        }),
      },
    });
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
        CacheBehaviors: [Match.objectLike({ PathPattern: '/api/*', ViewerProtocolPolicy: 'https-only' })],
      }),
    });
  });

  it('throttles the HTTP API stage', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: { ThrottlingRateLimit: 50, ThrottlingBurstLimit: 100 },
    });
  });
});
