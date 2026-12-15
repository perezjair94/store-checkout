/* Writes docs/openapi.json from the running app definition (no network calls). */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildOpenApiDocument, createApp } from '../src/infrastructure/bootstrap';
import { loadConfig } from '../src/infrastructure/config/app-config';

const main = async () => {
  const config = loadConfig({
    PERSISTENCE: 'memory',
    PAYMENT_API_URL: 'https://provider.invalid/v1',
    PAYMENT_PUBLIC_KEY: '-',
    PAYMENT_PRIVATE_KEY: '-',
    PAYMENT_INTEGRITY_SECRET: '-',
    PAYMENT_EVENTS_SECRET: '-',
  });
  const app = await createApp(config);
  app.useLogger(false);
  const target = resolve(__dirname, '../../docs/openapi.json');
  writeFileSync(target, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
  await app.close();
  console.log(`wrote ${target}`);
};

void main();
