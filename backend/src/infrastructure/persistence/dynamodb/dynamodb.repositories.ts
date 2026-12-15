import { createHash } from 'node:crypto';
import {
  ConditionalCheckFailedException,
} from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  CustomerRepository,
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../../../application/ports/repositories';
import { Customer, CustomerData, normalizeEmail } from '../../../domain/customer';
import { Delivery, DeliveryStatus } from '../../../domain/delivery';
import { Product } from '../../../domain/product';
import { Transaction } from '../../../domain/transaction';

type Client = Pick<DynamoDBDocumentClient, 'send'>;

export const REFERENCE_INDEX = 'reference-index';

/** A failed condition is an expected business outcome, not an infrastructure error. */
const conditionFailed = (error: unknown): boolean =>
  error instanceof ConditionalCheckFailedException ||
  (error instanceof Error && error.name === 'ConditionalCheckFailedException');

const whenConditionHolds = async (write: Promise<unknown>): Promise<boolean> => {
  try {
    await write;
    return true;
  } catch (error) {
    if (conditionFailed(error)) return false;
    throw error;
  }
};

export class DynamoProductRepository implements ProductRepository {
  constructor(private readonly client: Client, private readonly table: string) {}

  async findAll(): Promise<Product[]> {
    const items: Product[] = [];
    let cursor: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(new ScanCommand({ TableName: this.table, ExclusiveStartKey: cursor }));
      items.push(...((page.Items ?? []) as Product[]));
      cursor = page.LastEvaluatedKey;
    } while (cursor);
    return items;
  }

  async findById(id: string): Promise<Product | null> {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.table, Key: { id } }));
    return (Item as Product | undefined) ?? null;
  }

  /** The condition makes the check and the write one atomic step: stock never goes negative. */
  decrementStock(id: string, quantity: number): Promise<boolean> {
    return whenConditionHolds(
      this.client.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { id },
          UpdateExpression: 'SET stock = stock - :quantity',
          ConditionExpression: 'attribute_exists(id) AND stock >= :quantity',
          ExpressionAttributeValues: { ':quantity': quantity },
        }),
      ),
    );
  }
}

export class DynamoCustomerRepository implements CustomerRepository {
  constructor(
    private readonly client: Client,
    private readonly table: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The id derives from the email, so an upsert is a single idempotent write. */
  static idFor(email: string): string {
    return `cus_${createHash('sha256').update(normalizeEmail(email)).digest('hex').slice(0, 24)}`;
  }

  async findById(id: string): Promise<Customer | null> {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.table, Key: { id } }));
    return (Item as Customer | undefined) ?? null;
  }

  async upsertByEmail(data: CustomerData): Promise<Customer> {
    const timestamp = this.now().toISOString();
    const { Attributes } = await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { id: DynamoCustomerRepository.idFor(data.email) },
        UpdateExpression:
          'SET email = :email, fullName = :fullName, phoneNumber = :phoneNumber, updatedAt = :now, createdAt = if_not_exists(createdAt, :now)',
        ExpressionAttributeValues: {
          ':email': normalizeEmail(data.email),
          ':fullName': data.fullName,
          ':phoneNumber': data.phoneNumber,
          ':now': timestamp,
        },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return Attributes as Customer;
  }
}

export class DynamoTransactionRepository implements TransactionRepository {
  constructor(private readonly client: Client, private readonly table: string) {}

  async create(transaction: Transaction): Promise<Transaction> {
    await this.client.send(
      new PutCommand({ TableName: this.table, Item: transaction, ConditionExpression: 'attribute_not_exists(id)' }),
    );
    return transaction;
  }

  async findById(id: string): Promise<Transaction | null> {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.table, Key: { id } }));
    return (Item as Transaction | undefined) ?? null;
  }

  async findByReference(reference: string): Promise<Transaction | null> {
    const { Items } = await this.client.send(
      new QueryCommand({
        TableName: this.table,
        IndexName: REFERENCE_INDEX,
        KeyConditionExpression: 'reference = :reference',
        ExpressionAttributeValues: { ':reference': reference },
        Limit: 1,
      }),
    );
    const found = Items?.[0] as { id: string } | undefined;
    // The index projects keys only; read the full item from the table.
    return found ? this.findById(found.id) : null;
  }

  async update(transaction: Transaction): Promise<Transaction> {
    await this.client.send(
      new PutCommand({ TableName: this.table, Item: transaction, ConditionExpression: 'attribute_exists(id)' }),
    );
    return transaction;
  }

  finalizeIfPending(transaction: Transaction): Promise<boolean> {
    return whenConditionHolds(
      this.client.send(
        new PutCommand({
          TableName: this.table,
          Item: transaction,
          ConditionExpression: '#status = :pending',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':pending': 'PENDING' },
        }),
      ),
    );
  }
}

export class DynamoDeliveryRepository implements DeliveryRepository {
  constructor(private readonly client: Client, private readonly table: string) {}

  async create(delivery: Delivery): Promise<Delivery> {
    await this.client.send(
      new PutCommand({ TableName: this.table, Item: delivery, ConditionExpression: 'attribute_not_exists(id)' }),
    );
    return delivery;
  }

  async findById(id: string): Promise<Delivery | null> {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.table, Key: { id } }));
    return (Item as Delivery | undefined) ?? null;
  }

  async updateStatus(id: string, status: DeliveryStatus, updatedAt: string): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { id },
        UpdateExpression: 'SET #status = :status, updatedAt = :updatedAt',
        ConditionExpression: 'attribute_exists(id)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':status': status, ':updatedAt': updatedAt },
      }),
    );
  }
}
