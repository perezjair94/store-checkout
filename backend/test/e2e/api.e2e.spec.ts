import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Adapters, cryptoIds, systemClock } from '../../src/infrastructure/adapters';
import { createApp } from '../../src/infrastructure/bootstrap';
import { loadConfig } from '../../src/infrastructure/config/app-config';
import {
  InMemoryCustomerRepository,
  InMemoryDeliveryRepository,
  InMemoryProductRepository,
  InMemoryTransactionRepository,
} from '../../src/infrastructure/persistence/memory/in-memory.repositories';
import { ENV } from '../unit/infrastructure/config-and-http.spec';
import { CHECKOUT_INPUT, FakePaymentGateway, PAY_INPUT, aProduct } from '../support/fakes';

describe('HTTP API (e2e, in-memory adapters)', () => {
  let app: NestExpressApplication;
  let gateway: FakePaymentGateway;

  beforeEach(async () => {
    gateway = new FakePaymentGateway();
    const adapters: Adapters = {
      products: new InMemoryProductRepository([aProduct(), aProduct({ id: 'prd-low', name: 'Low stock', stock: 1 })]),
      customers: new InMemoryCustomerRepository(),
      transactions: new InMemoryTransactionRepository(),
      deliveries: new InMemoryDeliveryRepository(),
      gateway,
      clock: systemClock,
      ids: cryptoIds,
    };
    app = await createApp(loadConfig({ ...ENV, PERSISTENCE: 'memory' }), adapters);
    app.useLogger(false);
    await app.init();
  });

  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());

  it('serves products with security headers', async () => {
    const response = await http().get('/api/products').expect(200);
    expect(response.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'prd-1', stock: 5 })]));
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(response.headers['x-powered-by']).toBeUndefined();
    await http().get('/api/products/prd-1').expect(200);
    await http().get('/api/products/nope').expect(404);
  });

  it('serves the checkout config, health and the OpenAPI document', async () => {
    const config = await http().get('/api/checkout/config').expect(200);
    expect(config.body.fees).toEqual({ baseFeeInCents: 250000, deliveryFeeInCents: 1000000 });
    await http().get('/api/health').expect(200, { status: 'ok' });
    const docs = await http().get('/api/docs-json').expect(200);
    expect(Object.keys(docs.body.paths)).toContain('/api/transactions/{id}/payments');
  });

  it('runs the whole checkout: create, pay, poll, customer and delivery', async () => {
    const created = await http().post('/api/transactions').send(CHECKOUT_INPUT).expect(201);
    expect(created.body).toMatchObject({ status: 'PENDING', amounts: { totalInCents: 21250000 } });
    const { id, customerId, deliveryId } = created.body;

    const paid = await http().post(`/api/transactions/${id}/payments`).send(PAY_INPUT).expect(200);
    expect(paid.body.paymentMethod).toMatchObject({ brand: 'VISA', lastFour: '4242' });

    gateway.statusResult = async () => ({ id: 'gw-1', reference: created.body.reference, status: 'APPROVED' });
    const polled = await http().get(`/api/transactions/${id}`).expect(200);
    expect(polled.body.status).toBe('APPROVED');

    expect((await http().get('/api/products/prd-1')).body.stock).toBe(3);
    const customer = await http().get(`/api/customers/${customerId}`).expect(200);
    expect(customer.body).toMatchObject({ email: 'a***@example.com', phoneNumber: '******4567' });
    const delivery = await http().get(`/api/deliveries/${deliveryId}`).expect(200);
    expect(delivery.body).toMatchObject({ status: 'ASSIGNED', city: 'Medellin' });
  });

  it('treats empty optional fields as missing', async () => {
    await http()
      .post('/api/transactions')
      .send({ ...CHECKOUT_INPUT, delivery: { ...CHECKOUT_INPUT.delivery, postalCode: '', notes: '  ' } })
      .expect(201);
  });

  it('validates bodies and ids', async () => {
    const invalid = await http()
      .post('/api/transactions')
      .send({ productId: 'prd-1', quantity: 9, unexpected: true })
      .expect(400);
    expect(invalid.body.message).toEqual(
      expect.arrayContaining(['property unexpected should not exist', 'customer should not be null or undefined']),
    );
    await http()
      .post('/api/transactions')
      .send({ ...CHECKOUT_INPUT, customer: { ...CHECKOUT_INPUT.customer, email: 'not-an-email' } })
      .expect(400);
    await http().get('/api/transactions/not-a-uuid').expect(400);
    await http()
      .post('/api/transactions/6f1c2f7e-1111-4c4c-9c9c-123456789012/payments')
      .send({ ...PAY_INPUT, cardToken: '4242424242424242' })
      .expect(400);
  });

  it('maps business failures to HTTP statuses', async () => {
    await http().post('/api/transactions').send({ ...CHECKOUT_INPUT, quantity: 5, productId: 'nope' }).expect(404);
    const outOfStock = await http()
      .post('/api/transactions')
      .send({ ...CHECKOUT_INPUT, productId: 'prd-low' })
      .expect(409);
    expect(outOfStock.body).toMatchObject({ code: 'OUT_OF_STOCK', available: 1 });
    await http().get('/api/transactions/6f1c2f7e-1111-4c4c-9c9c-123456789012').expect(404);

    const { id } = (await http().post('/api/transactions').send(CHECKOUT_INPUT).expect(201)).body;
    await http().post(`/api/transactions/${id}/payments`).send(PAY_INPUT).expect(200);
    await http().post(`/api/transactions/${id}/payments`).send(PAY_INPUT).expect(409);
  });

  it('accepts verified webhooks and rejects forged ones', async () => {
    const { reference } = (await http().post('/api/transactions').send(CHECKOUT_INPUT)).body;
    await http().post('/api/webhooks/payments').send({ forged: true }).expect(401);
    gateway.event = { id: 'gw-1', reference, status: 'DECLINED' };
    await http().post('/api/webhooks/payments').send({}).expect(200, { received: true, status: 'DECLINED' });
  });
});
