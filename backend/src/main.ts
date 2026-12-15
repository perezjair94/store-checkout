import 'reflect-metadata';
import { createApp } from './infrastructure/bootstrap';
import { loadConfig } from './infrastructure/config/app-config';

const start = async (): Promise<void> => {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port);
  console.log(`API on http://localhost:${config.port}/api (docs: /api/docs, persistence: ${config.persistence})`);
};

void start();
