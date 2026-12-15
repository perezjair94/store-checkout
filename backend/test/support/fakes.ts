import {
  AcceptanceTokens,
  CardPaymentRequest,
  GatewayTransaction,
  PaymentGateway,
} from '../../src/application/ports/payment-gateway';
import { CheckoutSettings, Clock, IdGenerator } from '../../src/application/ports/system';
import { CreateTransaction } from '../../src/application/use-cases/create-transaction';
import { FinalizeTransaction } from '../../src/application/use-cases/finalize-transaction';
import { HandlePaymentEvent } from '../../src/application/use-cases/handle-payment-event';
import { PayTransaction } from '../../src/application/use-cases/pay-transaction';
import { SyncTransaction } from '../../src/application/use-cases/sync-transaction';
import { Product } from '../../src/domain/product';
import {
  InMemoryCustomerRepository,
  InMemoryDeliveryRepository,
  InMemoryProductRepository,
  InMemoryTransactionRepository,
} from '../../src/infrastructure/persistence/memory/in-memory.repositories';

export const NOW = new Date('2026-12-15T10:00:00.000Z');

export const fixedClock = (date: Date = NOW): Clock => ({ now: () => date });

export const sequentialIds = (): IdGenerator => {
  let next = 0;
  return {
    uuid: () => `id-${++next}`,
    shortCode: () => `code${next}`,
  };
};

export const SETTINGS: CheckoutSettings = { baseFeeInCents: 250000, deliveryFeeInCents: 1000000 };

export const ACCEPTANCE: AcceptanceTokens = {
  acceptanceToken: 'acceptance-token',
  termsUrl: 'https://example.com/terms.pdf',
  personalDataAuthToken: 'personal-token',
  personalDataUrl: 'https://example.com/data.pdf',
};

export const aProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prd-1',
  name: 'Test product',
  description: 'A product used in tests',
  priceInCents: 10000000,
  currency: 'COP',
  stock: 5,
  imageUrl: '/products/test.webp',
  ...overrides,
});

/** Payment provider double: answers with whatever the test queues up. */
export class FakePaymentGateway implements PaymentGateway {
  readonly payments: CardPaymentRequest[] = [];
  createResult: () => Promise<GatewayTransaction> = async () => ({
    id: 'gw-1',
    reference: this.payments.at(-1)?.reference ?? '',
    status: 'PENDING',
    cardBrand: 'VISA',
    cardLastFour: '4242',
  });
  statusResult: () => Promise<GatewayTransaction> = async () => {
    throw new Error('not configured');
  };
  acceptance: () => Promise<AcceptanceTokens> = async () => ACCEPTANCE;
  event: GatewayTransaction | null = null;

  getAcceptanceTokens(): Promise<AcceptanceTokens> {
    return this.acceptance();
  }

  createCardPayment(request: CardPaymentRequest): Promise<GatewayTransaction> {
    this.payments.push(request);
    return this.createResult();
  }

  getTransaction(): Promise<GatewayTransaction> {
    return this.statusResult();
  }

  verifyEvent(): GatewayTransaction | null {
    return this.event;
  }
}

/** Wires every use case on top of in-memory adapters, like the Nest module does. */
export const buildCheckout = (products: Product[] = [aProduct()]) => {
  const clock = fixedClock();
  const repos = {
    products: new InMemoryProductRepository(products),
    customers: new InMemoryCustomerRepository(clock.now),
    transactions: new InMemoryTransactionRepository(),
    deliveries: new InMemoryDeliveryRepository(),
  };
  const gateway = new FakePaymentGateway();
  const finalize = new FinalizeTransaction(repos.transactions, repos.products, repos.deliveries, clock);
  return {
    ...repos,
    gateway,
    finalize,
    create: new CreateTransaction(
      repos.products,
      repos.customers,
      repos.transactions,
      repos.deliveries,
      SETTINGS,
      sequentialIds(),
      clock,
    ),
    pay: new PayTransaction(repos.transactions, repos.customers, gateway, finalize, clock),
    sync: new SyncTransaction(repos.transactions, gateway, finalize),
    handleEvent: new HandlePaymentEvent(repos.transactions, gateway, finalize),
  };
};

export const CHECKOUT_INPUT = {
  productId: 'prd-1',
  quantity: 2,
  customer: { email: 'Ana@Example.com ', fullName: 'Ana Gomez', phoneNumber: '3001234567' },
  delivery: {
    recipientName: 'Ana Gomez',
    phoneNumber: '3001234567',
    addressLine: 'Calle 10 # 43-12',
    city: 'Medellin',
    region: 'Antioquia',
  },
};

export const PAY_INPUT = {
  cardToken: 'tok_test_123',
  installments: 1,
  acceptanceToken: 'acceptance-token',
  personalDataAuthToken: 'personal-token',
};

/** Unwraps a ResultAsync that the test expects to succeed. */
export const expectOk = async <T, E>(result: PromiseLike<{ ok: true; value: T } | { ok: false; error: E }>): Promise<T> => {
  const settled = await result;
  if (!settled.ok) throw new Error(`expected ok, got ${JSON.stringify(settled.error)}`);
  return settled.value;
};

export const expectErr = async <T, E>(result: PromiseLike<{ ok: true; value: T } | { ok: false; error: E }>): Promise<E> => {
  const settled = await result;
  if (settled.ok) throw new Error(`expected error, got ${JSON.stringify(settled.value)}`);
  return settled.error;
};
