import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Adapters, buildAdapters } from './adapters';
import { AppModule } from './app.module';
import { AppConfig } from './config/app-config';

export const API_PREFIX = 'api';

export const buildOpenApiDocument = (app: INestApplication) =>
  SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Store Checkout API')
      .setDescription('Products, customers, transactions and deliveries of the card checkout')
      .setVersion('1.0.0')
      .build(),
  );

/** Applies the HTTP hardening shared by the local server, the Lambda and the e2e tests. */
export const configureApp = (app: NestExpressApplication, config: AppConfig): NestExpressApplication => {
  app.setGlobalPrefix(API_PREFIX);
  app.disable('x-powered-by');
  // API Gateway / CloudFront sit in front: trust their X-Forwarded-For for rate limiting.
  app.set('trust proxy', true);
  app.use(
    helmet({
      // The API only serves JSON (plus the Swagger page, which needs its inline assets).
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
      strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
    }),
  );
  app.enableCors({ origin: config.corsOrigins, methods: ['GET', 'POST'], maxAge: 600 });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, buildOpenApiDocument(app));
  return app;
};

export const createApp = async (config: AppConfig, adapters: Adapters = buildAdapters(config)) => {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config, adapters), {
    logger: ['error', 'warn', 'log'],
  });
  return configureApp(app, config);
};
