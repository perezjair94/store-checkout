import { randomBytes, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { PaymentGateway } from '../application/ports/payment-gateway';
import {
  CustomerRepository,
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../application/ports/repositories';
import { Clock, IdGenerator } from '../application/ports/system';
import { AppConfig } from './config/app-config';
import { HttpPaymentGateway } from './payment/http-payment-gateway';
import {
  DynamoCustomerRepository,
  DynamoDeliveryRepository,
  DynamoProductRepository,
  DynamoTransactionRepository,
} from './persistence/dynamodb/dynamodb.repositories';
import {
  InMemoryCustomerRepository,
  InMemoryDeliveryRepository,
  InMemoryProductRepository,
  InMemoryTransactionRepository,
} from './persistence/memory/in-memory.repositories';
import { SEED_PRODUCTS } from './persistence/seed/products.seed';

export interface Adapters {
  readonly products: ProductRepository;
  readonly customers: CustomerRepository;
  readonly transactions: TransactionRepository;
  readonly deliveries: DeliveryRepository;
  readonly gateway: PaymentGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export const systemClock: Clock = { now: () => new Date() };

export const cryptoIds: IdGenerator = {
  uuid: () => randomUUID(),
  shortCode: () => randomBytes(4).toString('hex'),
};

/** The one place that decides which adapter plugs into each port. */
export const buildAdapters = (config: AppConfig): Adapters => {
  const gateway = new HttpPaymentGateway(config.payment);
  if (config.persistence === 'memory') {
    return {
      products: new InMemoryProductRepository(SEED_PRODUCTS),
      customers: new InMemoryCustomerRepository(),
      transactions: new InMemoryTransactionRepository(),
      deliveries: new InMemoryDeliveryRepository(),
      gateway,
      clock: systemClock,
      ids: cryptoIds,
    };
  }
  const client = DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: config.dynamo.region,
      endpoint: config.dynamo.endpoint,
      // DynamoDB Local accepts any credentials; in AWS the Lambda role is used.
      ...(config.dynamo.endpoint ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {}),
    }),
    // Validated request DTOs are class instances (ValidationPipe transform), e.g. the
    // delivery address: store them as plain maps instead of rejecting the write.
    { marshallOptions: { removeUndefinedValues: true, convertClassInstanceToMap: true } },
  );
  const { tables } = config.dynamo;
  return {
    products: new DynamoProductRepository(client, tables.products),
    customers: new DynamoCustomerRepository(client, tables.customers),
    transactions: new DynamoTransactionRepository(client, tables.transactions),
    deliveries: new DynamoDeliveryRepository(client, tables.deliveries),
    gateway,
    clock: systemClock,
    ids: cryptoIds,
  };
};
