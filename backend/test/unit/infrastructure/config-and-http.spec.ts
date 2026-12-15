import { HttpException } from '@nestjs/common';
import { AppErrors } from '../../../src/domain/errors';
import { buildAdapters } from '../../../src/infrastructure/adapters';
import { loadConfig } from '../../../src/infrastructure/config/app-config';
import { maskEmail, maskPhone } from '../../../src/infrastructure/http/presenters';
import { toHttpException, unwrap } from '../../../src/infrastructure/http/result-to-http';
import { InMemoryProductRepository } from '../../../src/infrastructure/persistence/memory/in-memory.repositories';
import { DynamoProductRepository } from '../../../src/infrastructure/persistence/dynamodb/dynamodb.repositories';
import { err, ok } from '../../../src/shared/result';

export const ENV = {
  PAYMENT_API_URL: 'https://provider.test/v1/',
  PAYMENT_PUBLIC_KEY: 'pub',
  PAYMENT_PRIVATE_KEY: 'prv',
  PAYMENT_INTEGRITY_SECRET: 'int',
  PAYMENT_EVENTS_SECRET: 'evt',
};

describe('loadConfig', () => {
  it('applies defaults and normalizes values', () => {
    const config = loadConfig({ ...ENV, CORS_ORIGINS: 'https://a.com, https://b.com,' });
    expect(config).toMatchObject({
      port: 3000,
      persistence: 'dynamodb',
      corsOrigins: ['https://a.com', 'https://b.com'],
      fees: { baseFeeInCents: 250000, deliveryFeeInCents: 1000000 },
      dynamo: { region: 'us-east-2', endpoint: undefined, tables: { products: 'store-checkout-products' } },
      payment: { apiUrl: 'https://provider.test/v1', timeoutMs: 10000 },
    });
  });

  it('reads overrides', () => {
    const config = loadConfig({
      ...ENV,
      PORT: '8080',
      PERSISTENCE: 'memory',
      TABLE_PREFIX: 'prod',
      BASE_FEE_IN_CENTS: '0',
      DYNAMODB_ENDPOINT: 'http://localhost:8000',
      AWS_REGION: 'sa-east-1',
    });
    expect(config).toMatchObject({
      port: 8080,
      persistence: 'memory',
      fees: { baseFeeInCents: 0 },
      dynamo: { region: 'sa-east-1', endpoint: 'http://localhost:8000', tables: { deliveries: 'prod-deliveries' } },
    });
    expect(loadConfig(ENV).corsOrigins).toEqual(['http://localhost:5173']);
  });

  it('fails fast on missing or invalid values', () => {
    expect(() => loadConfig({ ...ENV, PAYMENT_PRIVATE_KEY: ' ' })).toThrow('PAYMENT_PRIVATE_KEY');
    expect(() => loadConfig({ ...ENV, PERSISTENCE: 'sql' })).toThrow('PERSISTENCE');
    expect(() => loadConfig({ ...ENV, PORT: '-1' })).toThrow('PORT');
    expect(() => loadConfig({ ...ENV, DELIVERY_FEE_IN_CENTS: '1.5' })).toThrow('DELIVERY_FEE_IN_CENTS');
  });
});

describe('buildAdapters', () => {
  it('plugs the adapters chosen by PERSISTENCE', () => {
    expect(buildAdapters(loadConfig({ ...ENV, PERSISTENCE: 'memory' })).products).toBeInstanceOf(InMemoryProductRepository);
    expect(buildAdapters(loadConfig(ENV)).products).toBeInstanceOf(DynamoProductRepository);
    expect(buildAdapters(loadConfig({ ...ENV, DYNAMODB_ENDPOINT: 'http://localhost:8000' })).products).toBeInstanceOf(
      DynamoProductRepository,
    );
  });

  it('stores class instances (validated DTOs) as plain DynamoDB maps', () => {
    const repo = buildAdapters(loadConfig(ENV)).deliveries as unknown as {
      client: { config: { translateConfig: { marshallOptions: Record<string, boolean> } } };
    };
    expect(repo.client.config.translateConfig.marshallOptions).toMatchObject({
      removeUndefinedValues: true,
      convertClassInstanceToMap: true,
    });
  });

  it('generates unique ids and short codes', () => {
    const { ids, clock } = buildAdapters(loadConfig({ ...ENV, PERSISTENCE: 'memory' }));
    expect(ids.uuid()).not.toBe(ids.uuid());
    expect(ids.shortCode()).toMatch(/^[0-9a-f]{8}$/);
    expect(clock.now()).toBeInstanceOf(Date);
  });
});

describe('HTTP mapping', () => {
  it.each([
    [AppErrors.validation('bad'), 400],
    [AppErrors.notFound('Product', 'x'), 404],
    [AppErrors.outOfStock('p', 1, 2), 409],
    [AppErrors.invalidState('paid'), 409],
    [AppErrors.unauthorized('sig'), 401],
    [AppErrors.paymentGateway('down'), 502],
    [AppErrors.infrastructure(new Error('secret detail')), 500],
  ])('maps %o to %i', (error, status) => {
    const exception = toHttpException(error);
    expect(exception.getStatus()).toBe(status);
    expect(JSON.stringify(exception.getResponse())).not.toContain('secret detail');
  });

  it('unwraps the success track and throws on the failure track', async () => {
    await expect(unwrap(Promise.resolve(ok(1)))).resolves.toBe(1);
    await expect(unwrap(Promise.resolve(err(AppErrors.notFound('X', '1'))))).rejects.toBeInstanceOf(HttpException);
  });

  it('masks personal data', () => {
    expect(maskEmail('ana@example.com')).toBe('a***@example.com');
    expect(maskEmail('broken')).toBe('***');
    expect(maskPhone('3001234567')).toBe('******4567');
    expect(maskPhone('123')).toBe('****');
  });
});
