import 'reflect-metadata';
import serverlessExpress from '@codegenie/serverless-express';
import type { Callback, Context, Handler } from 'aws-lambda';
import { createApp } from './infrastructure/bootstrap';
import { loadConfig } from './infrastructure/config/app-config';
import { loadSsmIntoEnv } from './infrastructure/config/ssm-env';

let server: Handler | undefined;

/** Boots Nest once per container and reuses it across invocations. */
const bootstrap = async (): Promise<Handler> => {
  await loadSsmIntoEnv(process.env.SSM_PARAMETERS_PATH);
  const app = await createApp(loadConfig());
  await app.init();
  return serverlessExpress({ app: app.getHttpAdapter().getInstance() });
};

export const handler: Handler = async (event: unknown, context: Context, callback: Callback) => {
  server ??= await bootstrap();
  return server(event, context, callback);
};
