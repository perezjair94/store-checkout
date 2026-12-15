import { GetParametersByPathCommand, SSMClient } from '@aws-sdk/client-ssm';

type Client = Pick<SSMClient, 'send'>;

/**
 * In AWS the provider keys live in SSM Parameter Store as SecureStrings, not
 * in the Lambda configuration. Each parameter under `path` becomes an
 * environment variable named after its last segment, before the config loads.
 */
export const loadSsmIntoEnv = async (
  path: string | undefined,
  env: Record<string, string | undefined> = process.env,
  client: Client = new SSMClient({}),
): Promise<number> => {
  if (!path) return 0;
  let loaded = 0;
  let nextToken: string | undefined;
  do {
    const page = await client.send(
      new GetParametersByPathCommand({ Path: path, WithDecryption: true, Recursive: false, NextToken: nextToken }),
    );
    for (const parameter of page.Parameters ?? []) {
      const name = parameter.Name?.split('/').pop();
      if (name && parameter.Value !== undefined) {
        env[name] = parameter.Value;
        loaded++;
      }
    }
    nextToken = page.NextToken;
  } while (nextToken);
  return loaded;
};
