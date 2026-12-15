import { PaymentRejectedError } from '../../../src/application/ports/payment-gateway';
import { GetCustomer, GetDelivery } from '../../../src/application/use-cases/customers-deliveries.use-cases';
import { GetCheckoutConfig } from '../../../src/application/use-cases/get-checkout-config';
import { GetProduct, ListProducts } from '../../../src/application/use-cases/products.use-cases';
import { InMemoryProductRepository } from '../../../src/infrastructure/persistence/memory/in-memory.repositories';
import {
  ACCEPTANCE,
  CHECKOUT_INPUT,
  FakePaymentGateway,
  PAY_INPUT,
  SETTINGS,
  aProduct,
  buildCheckout,
  expectErr,
  expectOk,
} from '../../support/fakes';

describe('CreateTransaction', () => {
  it('registers a PENDING transaction with server-side amounts and a pending delivery', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));

    expect(tx).toMatchObject({
      reference: 'TX-20261215-CODE1',
      status: 'PENDING',
      quantity: 2,
      amounts: {
        productInCents: 20000000,
        baseFeeInCents: SETTINGS.baseFeeInCents,
        deliveryFeeInCents: SETTINGS.deliveryFeeInCents,
        totalInCents: 21250000,
      },
    });
    const delivery = await checkout.deliveries.findById(tx.deliveryId);
    expect(delivery).toMatchObject({ status: 'PENDING', transactionId: tx.id, quantity: 2 });
    const customer = await checkout.customers.findById(tx.customerId);
    expect(customer?.email).toBe('ana@example.com');
  });

  it('reuses the customer when the email already exists', async () => {
    const checkout = buildCheckout();
    const first = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    const second = await expectOk(
      checkout.create.execute({
        ...CHECKOUT_INPUT,
        quantity: 1,
        customer: { ...CHECKOUT_INPUT.customer, email: 'ana@example.com', fullName: 'Ana M. Gomez' },
      }),
    );
    expect(second.customerId).toBe(first.customerId);
    expect((await checkout.customers.findById(first.customerId))?.fullName).toBe('Ana M. Gomez');
  });

  it('fails for an unknown product', async () => {
    const error = await expectErr(buildCheckout().create.execute({ ...CHECKOUT_INPUT, productId: 'nope' }));
    expect(error).toEqual({ kind: 'NOT_FOUND', entity: 'Product', id: 'nope' });
  });

  it('fails when the stock is not enough', async () => {
    const error = await expectErr(buildCheckout([aProduct({ stock: 1 })]).create.execute(CHECKOUT_INPUT));
    expect(error).toMatchObject({ kind: 'OUT_OF_STOCK', available: 1, requested: 2 });
  });

  it('fails on an invalid quantity before touching the database', async () => {
    const checkout = buildCheckout();
    const spy = jest.spyOn(checkout.products, 'findById');
    const error = await expectErr(checkout.create.execute({ ...CHECKOUT_INPUT, quantity: 0 }));
    expect(error.kind).toBe('VALIDATION');
    expect(spy).not.toHaveBeenCalled();
  });

  it('reports database failures as INFRASTRUCTURE errors', async () => {
    const checkout = buildCheckout();
    jest.spyOn(checkout.transactions, 'create').mockRejectedValue(new Error('throttled'));
    const error = await expectErr(checkout.create.execute(CHECKOUT_INPUT));
    expect(error).toEqual({ kind: 'INFRASTRUCTURE', message: 'throttled' });
  });
});

describe('PayTransaction', () => {
  const pendingTransaction = async (checkout = buildCheckout()) => ({
    checkout,
    tx: await expectOk(checkout.create.execute(CHECKOUT_INPUT)),
  });

  it('charges the server-side total and keeps the transaction PENDING while the provider processes it', async () => {
    const { checkout, tx } = await pendingTransaction();
    const paid = await expectOk(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));

    expect(checkout.gateway.payments[0]).toMatchObject({
      reference: tx.reference,
      amountInCents: 21250000,
      customerEmail: 'ana@example.com',
      cardToken: 'tok_test_123',
    });
    expect(paid).toMatchObject({
      status: 'PENDING',
      gatewayTransactionId: 'gw-1',
      paymentMethod: { brand: 'VISA', lastFour: '4242', installments: 1 },
    });
  });

  it('finalizes right away when the provider answers with a final status', async () => {
    const { checkout, tx } = await pendingTransaction();
    checkout.gateway.createResult = async () => ({ id: 'gw-2', reference: tx.reference, status: 'APPROVED' });

    const paid = await expectOk(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));

    expect(paid.status).toBe('APPROVED');
    expect((await checkout.products.findById('prd-1'))?.stock).toBe(3);
    expect((await checkout.deliveries.findById(tx.deliveryId))?.status).toBe('ASSIGNED');
  });

  it('marks the transaction as ERROR when the provider refuses the request', async () => {
    const { checkout, tx } = await pendingTransaction();
    checkout.gateway.createResult = async () => {
      throw new PaymentRejectedError('invalid card token');
    };

    const paid = await expectOk(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));

    expect(paid).toMatchObject({ status: 'ERROR', statusMessage: 'invalid card token' });
    expect(paid.gatewayTransactionId).toBeUndefined();
    expect((await checkout.deliveries.findById(tx.deliveryId))?.status).toBe('CANCELLED');
    expect((await checkout.products.findById('prd-1'))?.stock).toBe(5);
  });

  it('keeps the transaction PENDING and reports PAYMENT_GATEWAY when the provider is unreachable', async () => {
    const { checkout, tx } = await pendingTransaction();
    checkout.gateway.createResult = async () => {
      throw new Error('ECONNRESET');
    };

    const error = await expectErr(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));

    expect(error.kind).toBe('PAYMENT_GATEWAY');
    expect((await checkout.transactions.findById(tx.id))?.status).toBe('PENDING');
  });

  it('refuses to charge the same transaction twice', async () => {
    const { checkout, tx } = await pendingTransaction();
    await expectOk(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));
    const error = await expectErr(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));
    expect(error.kind).toBe('INVALID_STATE');
    expect(checkout.gateway.payments).toHaveLength(1);
  });

  it('refuses to pay a finalized transaction', async () => {
    const { checkout, tx } = await pendingTransaction();
    await checkout.transactions.update({ ...tx, status: 'DECLINED' });
    const error = await expectErr(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));
    expect(error.kind).toBe('INVALID_STATE');
  });

  it('fails for an unknown transaction', async () => {
    const error = await expectErr(buildCheckout().pay.execute({ ...PAY_INPUT, transactionId: 'missing' }));
    expect(error).toEqual({ kind: 'NOT_FOUND', entity: 'Transaction', id: 'missing' });
  });
});

describe('SyncTransaction', () => {
  const chargedTransaction = async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    await expectOk(checkout.pay.execute({ ...PAY_INPUT, transactionId: tx.id }));
    return { checkout, tx };
  };

  it('finalizes a PENDING transaction with the provider result', async () => {
    const { checkout, tx } = await chargedTransaction();
    checkout.gateway.statusResult = async () => ({
      id: 'gw-1',
      reference: tx.reference,
      status: 'DECLINED',
      statusMessage: 'Insufficient funds',
    });

    const synced = await expectOk(checkout.sync.execute(tx.id));

    expect(synced).toMatchObject({ status: 'DECLINED', statusMessage: 'Insufficient funds' });
    expect(synced.finalizedAt).toBeDefined();
    expect((await checkout.deliveries.findById(tx.deliveryId))?.status).toBe('CANCELLED');
  });

  it('keeps the stored transaction when the provider still reports PENDING', async () => {
    const { checkout, tx } = await chargedTransaction();
    checkout.gateway.statusResult = async () => ({ id: 'gw-1', reference: tx.reference, status: 'PENDING' });
    expect((await expectOk(checkout.sync.execute(tx.id))).status).toBe('PENDING');
  });

  it('falls back to the stored transaction when the provider is down', async () => {
    const { checkout, tx } = await chargedTransaction();
    const synced = await expectOk(checkout.sync.execute(tx.id));
    expect(synced.status).toBe('PENDING');
  });

  it('does not call the provider for a transaction that was never charged', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    const spy = jest.spyOn(checkout.gateway, 'getTransaction');
    await expectOk(checkout.sync.execute(tx.id));
    expect(spy).not.toHaveBeenCalled();
  });

  it('fails for an unknown transaction', async () => {
    expect((await expectErr(buildCheckout().sync.execute('nope'))).kind).toBe('NOT_FOUND');
  });
});

describe('FinalizeTransaction', () => {
  it('runs the stock and delivery side effects only once', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    const approved = { id: 'gw-9', reference: tx.reference, status: 'APPROVED' as const, cardBrand: 'MASTERCARD', cardLastFour: '5100' };

    const first = await expectOk(checkout.finalize.execute(tx, approved));
    const second = await expectOk(checkout.finalize.execute(tx, approved));

    expect(first).toMatchObject({ status: 'APPROVED', gatewayTransactionId: 'gw-9', paymentMethod: { brand: 'MASTERCARD' } });
    expect(second.status).toBe('APPROVED');
    expect((await checkout.products.findById('prd-1'))?.stock).toBe(3);
  });

  it('marks the delivery as BACKORDER when the last units were sold meanwhile', async () => {
    const checkout = buildCheckout([aProduct({ stock: 2 })]);
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    await checkout.products.decrementStock('prd-1', 2);

    await expectOk(checkout.finalize.execute(tx, { id: 'gw', reference: tx.reference, status: 'APPROVED' }));

    expect((await checkout.deliveries.findById(tx.deliveryId))?.status).toBe('BACKORDER');
  });

  it('ignores non-final results and already final transactions', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    const spy = jest.spyOn(checkout.transactions, 'finalizeIfPending');

    await expectOk(checkout.finalize.execute(tx, { id: 'gw', reference: tx.reference, status: 'PENDING' }));
    await expectOk(checkout.finalize.execute({ ...tx, status: 'APPROVED' }, { id: 'gw', reference: tx.reference, status: 'DECLINED' }));

    expect(spy).not.toHaveBeenCalled();
  });
});

describe('HandlePaymentEvent', () => {
  it('finalizes the transaction named by a verified event', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    checkout.gateway.event = { id: 'gw-5', reference: tx.reference, status: 'APPROVED' };

    const handled = await expectOk(checkout.handleEvent.execute({ any: 'payload' }));

    expect(handled.status).toBe('APPROVED');
  });

  it('rejects events with an invalid signature', async () => {
    const error = await expectErr(buildCheckout().handleEvent.execute({}));
    expect(error.kind).toBe('UNAUTHORIZED');
  });

  it('fails when the event names an unknown transaction', async () => {
    const checkout = buildCheckout();
    checkout.gateway.event = { id: 'gw-5', reference: 'TX-UNKNOWN', status: 'APPROVED' };
    expect((await expectErr(checkout.handleEvent.execute({}))).kind).toBe('NOT_FOUND');
  });
});

describe('catalog, customers, deliveries and config', () => {
  it('lists products sorted by name and finds one by id', async () => {
    const repo = new InMemoryProductRepository([aProduct({ id: 'b', name: 'Zeta' }), aProduct({ id: 'a', name: 'Alfa' })]);
    const listed = await expectOk(new ListProducts(repo).execute());
    expect(listed.map((p) => p.name)).toEqual(['Alfa', 'Zeta']);
    expect((await expectOk(new GetProduct(repo).execute('a'))).name).toBe('Alfa');
    expect((await expectErr(new GetProduct(repo).execute('x'))).kind).toBe('NOT_FOUND');
  });

  it('finds customers and deliveries', async () => {
    const checkout = buildCheckout();
    const tx = await expectOk(checkout.create.execute(CHECKOUT_INPUT));
    expect((await expectOk(new GetCustomer(checkout.customers).execute(tx.customerId))).email).toBe('ana@example.com');
    expect((await expectOk(new GetDelivery(checkout.deliveries).execute(tx.deliveryId))).status).toBe('PENDING');
    expect((await expectErr(new GetCustomer(checkout.customers).execute('x'))).kind).toBe('NOT_FOUND');
    expect((await expectErr(new GetDelivery(checkout.deliveries).execute('x'))).kind).toBe('NOT_FOUND');
  });

  it('returns the fees with the acceptance terms', async () => {
    const gateway = new FakePaymentGateway();
    const config = await expectOk(new GetCheckoutConfig(gateway, SETTINGS).execute());
    expect(config).toEqual({ acceptance: ACCEPTANCE, fees: SETTINGS });
  });

  it('reports a provider failure when the terms cannot be loaded', async () => {
    const gateway = new FakePaymentGateway();
    gateway.acceptance = async () => {
      throw new Error('down');
    };
    expect((await expectErr(new GetCheckoutConfig(gateway, SETTINGS).execute())).kind).toBe('PAYMENT_GATEWAY');
  });
});
