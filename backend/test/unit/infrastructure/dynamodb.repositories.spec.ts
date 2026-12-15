import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  DynamoCustomerRepository,
  DynamoDeliveryRepository,
  DynamoProductRepository,
  DynamoTransactionRepository,
} from '../../../src/infrastructure/persistence/dynamodb/dynamodb.repositories';
import { aProduct } from '../../support/fakes';

const conditionFailure = () =>
  new ConditionalCheckFailedException({ message: 'condition', $metadata: {} });

const clientReturning = (...responses: unknown[]) => {
  const send = jest.fn();
  responses.forEach((response) =>
    response instanceof Error ? send.mockRejectedValueOnce(response) : send.mockResolvedValueOnce(response),
  );
  return { send };
};

const inputOf = (client: { send: jest.Mock }, call = 0) => client.send.mock.calls[call][0].input;

const transaction = { id: 'tx-1', reference: 'TX-1', status: 'APPROVED' } as never;

describe('DynamoProductRepository', () => {
  it('scans every page of the catalog', async () => {
    const client = clientReturning(
      { Items: [aProduct({ id: 'a' })], LastEvaluatedKey: { id: 'a' } },
      { Items: [aProduct({ id: 'b' })] },
    );
    const products = await new DynamoProductRepository(client, 'products').findAll();
    expect(products.map((p) => p.id)).toEqual(['a', 'b']);
    expect(inputOf(client, 1).ExclusiveStartKey).toEqual({ id: 'a' });
  });

  it('handles empty pages and missing items', async () => {
    expect(await new DynamoProductRepository(clientReturning({}), 'products').findAll()).toEqual([]);
    expect(await new DynamoProductRepository(clientReturning({}), 'products').findById('x')).toBeNull();
    const found = await new DynamoProductRepository(clientReturning({ Item: aProduct() }), 'products').findById('prd-1');
    expect(found?.id).toBe('prd-1');
  });

  it('decrements stock with an atomic condition', async () => {
    const client = clientReturning({});
    expect(await new DynamoProductRepository(client, 'products').decrementStock('prd-1', 2)).toBe(true);
    expect(inputOf(client)).toMatchObject({
      Key: { id: 'prd-1' },
      ConditionExpression: 'attribute_exists(id) AND stock >= :quantity',
      ExpressionAttributeValues: { ':quantity': 2 },
    });
  });

  it('answers false when the condition fails and rethrows anything else', async () => {
    expect(await new DynamoProductRepository(clientReturning(conditionFailure()), 't').decrementStock('p', 1)).toBe(false);
    const named = Object.assign(new Error('x'), { name: 'ConditionalCheckFailedException' });
    expect(await new DynamoProductRepository(clientReturning(named), 't').decrementStock('p', 1)).toBe(false);
    await expect(
      new DynamoProductRepository(clientReturning(new Error('throttled')), 't').decrementStock('p', 1),
    ).rejects.toThrow('throttled');
  });
});

describe('DynamoCustomerRepository', () => {
  it('upserts by a stable id derived from the email', async () => {
    const saved = { id: 'cus_x', email: 'ana@example.com' };
    const client = clientReturning({ Attributes: saved });
    const repo = new DynamoCustomerRepository(client, 'customers', () => new Date('2026-12-15T00:00:00Z'));

    expect(await repo.upsertByEmail({ email: ' ANA@example.com', fullName: 'Ana', phoneNumber: '300' })).toBe(saved);
    expect(inputOf(client)).toMatchObject({
      Key: { id: DynamoCustomerRepository.idFor('ana@example.com') },
      ExpressionAttributeValues: { ':email': 'ana@example.com', ':now': '2026-12-15T00:00:00.000Z' },
      ReturnValues: 'ALL_NEW',
    });
    expect(DynamoCustomerRepository.idFor('Ana@Example.com')).toBe(DynamoCustomerRepository.idFor('ana@example.com'));
  });

  it('finds customers by id', async () => {
    expect(await new DynamoCustomerRepository(clientReturning({}), 'c').findById('x')).toBeNull();
    expect(await new DynamoCustomerRepository(clientReturning({ Item: { id: 'x' } }), 'c').findById('x')).toEqual({ id: 'x' });
  });

  it('uses the current time by default', async () => {
    const client = clientReturning({ Attributes: {} });
    await new DynamoCustomerRepository(client, 'c').upsertByEmail({ email: 'a@b.co', fullName: 'A', phoneNumber: '1' });
    expect(typeof inputOf(client).ExpressionAttributeValues[':now']).toBe('string');
  });
});

describe('DynamoTransactionRepository', () => {
  it('creates only new transactions and updates only existing ones', async () => {
    const client = clientReturning({}, {});
    const repo = new DynamoTransactionRepository(client, 'transactions');
    await repo.create(transaction);
    await repo.update(transaction);
    expect(inputOf(client, 0).ConditionExpression).toBe('attribute_not_exists(id)');
    expect(inputOf(client, 1).ConditionExpression).toBe('attribute_exists(id)');
  });

  it('finalizes only while PENDING', async () => {
    const won = clientReturning({});
    expect(await new DynamoTransactionRepository(won, 't').finalizeIfPending(transaction)).toBe(true);
    expect(inputOf(won)).toMatchObject({
      ConditionExpression: '#status = :pending',
      ExpressionAttributeValues: { ':pending': 'PENDING' },
    });
    expect(await new DynamoTransactionRepository(clientReturning(conditionFailure()), 't').finalizeIfPending(transaction)).toBe(false);
  });

  it('finds by id and by reference through the index', async () => {
    const client = clientReturning({ Items: [{ id: 'tx-1' }] }, { Item: transaction });
    const repo = new DynamoTransactionRepository(client, 'transactions');
    expect(await repo.findByReference('TX-1')).toBe(transaction);
    expect(inputOf(client, 0)).toMatchObject({ IndexName: 'reference-index' });

    expect(await new DynamoTransactionRepository(clientReturning({}), 't').findByReference('x')).toBeNull();
    expect(await new DynamoTransactionRepository(clientReturning({}), 't').findById('x')).toBeNull();
  });
});

describe('DynamoDeliveryRepository', () => {
  it('creates, reads and updates the status of deliveries', async () => {
    const client = clientReturning({}, { Item: { id: 'd-1' } }, {}, {});
    const repo = new DynamoDeliveryRepository(client, 'deliveries');
    await repo.create({ id: 'd-1' } as never);
    expect(await repo.findById('d-1')).toEqual({ id: 'd-1' });
    expect(await repo.findById('d-2')).toBeNull();
    await repo.updateStatus('d-1', 'ASSIGNED', 'now');
    expect(inputOf(client, 3)).toMatchObject({
      Key: { id: 'd-1' },
      ExpressionAttributeValues: { ':status': 'ASSIGNED', ':updatedAt': 'now' },
    });
  });
});
