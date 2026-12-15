import { App } from 'aws-cdk-lib';
import { resolve } from 'node:path';
import { SEED_PRODUCTS } from '../../backend/src/infrastructure/persistence/seed/products.seed';
import { StoreCheckoutStack } from '../lib/store-checkout-stack';

const paymentApiUrl = process.env.PAYMENT_API_URL;
if (!paymentApiUrl) throw new Error('PAYMENT_API_URL is required to build the Content-Security-Policy');

const app = new App();
new StoreCheckoutStack(app, 'StoreCheckout', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  prefix: 'store-checkout',
  paymentApiOrigin: new URL(paymentApiUrl).origin,
  lambdaAssetPath: resolve(__dirname, '../../backend/.lambda'),
  siteAssetPath: resolve(__dirname, '../../frontend/dist'),
  products: SEED_PRODUCTS,
});
