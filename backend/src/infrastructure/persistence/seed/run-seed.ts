/* Local helper: creates the tables in DynamoDB Local and loads the dummy products. */
import {
  CreateTableCommand,
  DynamoDBClient,
  ListTablesCommand,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { REFERENCE_INDEX } from '../dynamodb/dynamodb.repositories';
import { SEED_PRODUCTS } from './products.seed';

const prefix = process.env.TABLE_PREFIX ?? 'store-checkout';
const endpoint = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';

const main = async (): Promise<void> => {
  const raw = new DynamoDBClient({
    region: process.env.AWS_REGION ?? 'us-east-2',
    endpoint,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  const client = DynamoDBDocumentClient.from(raw);
  const { TableNames = [] } = await raw.send(new ListTablesCommand({}));

  for (const name of ['products', 'customers', 'transactions', 'deliveries']) {
    const table = `${prefix}-${name}`;
    if (TableNames.includes(table)) continue;
    const withReferenceIndex = name === 'transactions';
    await raw.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: 'PAY_PER_REQUEST',
        KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
        AttributeDefinitions: [
          { AttributeName: 'id', AttributeType: 'S' },
          ...(withReferenceIndex ? [{ AttributeName: 'reference', AttributeType: 'S' as const }] : []),
        ],
        GlobalSecondaryIndexes: withReferenceIndex
          ? [
              {
                IndexName: REFERENCE_INDEX,
                KeySchema: [{ AttributeName: 'reference', KeyType: 'HASH' }],
                Projection: { ProjectionType: 'KEYS_ONLY' },
              },
            ]
          : undefined,
      }),
    );
    console.log(`created ${table}`);
  }

  for (const product of SEED_PRODUCTS) {
    await client.send(new PutCommand({ TableName: `${prefix}-products`, Item: product }));
  }
  console.log(`seeded ${SEED_PRODUCTS.length} products into ${endpoint}`);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
