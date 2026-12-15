import { createHash } from 'node:crypto';
import { PaymentRejectedError } from '../../../src/application/ports/payment-gateway';
import { HttpPaymentGateway, PaymentProviderConfig } from '../../../src/infrastructure/payment/http-payment-gateway';

const CONFIG: PaymentProviderConfig = {
  apiUrl: 'https://provider.test/v1',
  publicKey: 'pub_test',
  privateKey: 'prv_test',
  integritySecret: 'integrity',
  eventsSecret: 'events',
  timeoutMs: 1000,
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

const TX_BODY = {
  data: {
    id: 'gw-1',
    reference: 'TX-1',
    status: 'APPROVED',
    status_message: null,
    payment_method: { extra: { brand: 'VISA', last_four: '4242' } },
  },
};

const REQUEST = {
  reference: 'TX-1',
  amountInCents: 5000000,
  currency: 'COP' as const,
  customerEmail: 'ana@example.com',
  customerFullName: 'Ana Gomez',
  customerPhoneNumber: '3001234567',
  cardToken: 'tok_1',
  installments: 2,
  acceptanceToken: 'acc',
  personalDataAuthToken: 'pers',
};

describe('HttpPaymentGateway', () => {
  it('reads and caches the acceptance tokens', async () => {
    const fetchFn = respond(200, {
      data: {
        presigned_acceptance: { acceptance_token: 'acc', permalink: 'https://terms' },
        presigned_personal_data_auth: { acceptance_token: 'pers', permalink: 'https://data' },
      },
    });
    let now = 0;
    const gateway = new HttpPaymentGateway(CONFIG, fetchFn, () => now);

    const tokens = await gateway.getAcceptanceTokens();
    await gateway.getAcceptanceTokens();

    expect(tokens).toEqual({
      acceptanceToken: 'acc',
      termsUrl: 'https://terms',
      personalDataAuthToken: 'pers',
      personalDataUrl: 'https://data',
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe('https://provider.test/v1/merchants/pub_test');

    now = 10 * 60 * 1000;
    await gateway.getAcceptanceTokens();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('fails when the provider returns no acceptance token', async () => {
    const gateway = new HttpPaymentGateway(CONFIG, respond(200, { data: {} }));
    await expect(gateway.getAcceptanceTokens()).rejects.toThrow('no acceptance token');
  });

  it('creates a card payment with the private key and the integrity signature', async () => {
    const fetchFn = respond(201, TX_BODY);
    const result = await new HttpPaymentGateway(CONFIG, fetchFn).createCardPayment(REQUEST);

    const [url, init] = fetchFn.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toBe('https://provider.test/v1/transactions');
    expect(init.headers.Authorization).toBe('Bearer prv_test');
    expect(body).toMatchObject({
      amount_in_cents: 5000000,
      reference: 'TX-1',
      signature: sha256('TX-15000000COPintegrity'),
      payment_method: { type: 'CARD', token: 'tok_1', installments: 2 },
      accept_personal_auth: 'pers',
    });
    expect(result).toEqual({
      id: 'gw-1',
      reference: 'TX-1',
      status: 'APPROVED',
      statusMessage: undefined,
      cardBrand: 'VISA',
      cardLastFour: '4242',
    });
  });

  it('turns 4xx answers into a PaymentRejectedError with readable details', async () => {
    const gateway = new HttpPaymentGateway(
      CONFIG,
      respond(422, { error: { type: 'INPUT_VALIDATION_ERROR', messages: { token: ['invalid'], amount: 'too low' } } }),
    );
    const failure = gateway.createCardPayment(REQUEST);
    await expect(failure).rejects.toBeInstanceOf(PaymentRejectedError);
    await expect(failure).rejects.toThrow('token: invalid; amount: too low');
  });

  it('falls back to the error type or the status code', async () => {
    await expect(
      new HttpPaymentGateway(CONFIG, respond(401, { error: { type: 'NOT_AUTHORIZED' } })).getTransaction('x'),
    ).rejects.toThrow('NOT_AUTHORIZED');
    await expect(
      new HttpPaymentGateway(CONFIG, respond(404, { error: { messages: {} } })).getTransaction('x'),
    ).rejects.toThrow('request refused (404)');
    const unreadable = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => Promise.reject(new Error('html')) });
    await expect(new HttpPaymentGateway(CONFIG, unreadable).getTransaction('x')).rejects.toThrow('request refused (400)');
  });

  it('treats 5xx answers as an unavailable provider, not as a rejection', async () => {
    const failure = new HttpPaymentGateway(CONFIG, respond(503, {})).getTransaction('x');
    await expect(failure).rejects.toThrow('payment provider answered 503');
    await expect(failure).rejects.not.toBeInstanceOf(PaymentRejectedError);
  });

  it('reads a transaction and maps unknown statuses to PENDING', async () => {
    const fetchFn = respond(200, { data: { id: 'gw-2', reference: 'TX-2', status: 'SOMETHING_NEW' } });
    const result = await new HttpPaymentGateway(CONFIG, fetchFn).getTransaction('gw 2');
    expect(fetchFn.mock.calls[0][0]).toBe('https://provider.test/v1/transactions/gw%202');
    expect(result.status).toBe('PENDING');
  });

  describe('verifyEvent', () => {
    const transaction = { id: 'gw-3', reference: 'TX-3', status: 'DECLINED', amount_in_cents: 4990000 };
    const event = (checksum: string) => ({
      event: 'transaction.updated',
      data: { transaction },
      signature: {
        properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
        checksum,
      },
      timestamp: 1530291411,
    });
    const gateway = new HttpPaymentGateway(CONFIG, jest.fn());

    it('accepts an event with a valid checksum', () => {
      const checksum = sha256('gw-3DECLINED49900001530291411events').toUpperCase();
      expect(gateway.verifyEvent(event(checksum))).toMatchObject({ id: 'gw-3', reference: 'TX-3', status: 'DECLINED' });
    });

    it('rejects forged or malformed events', () => {
      expect(gateway.verifyEvent(event(sha256('forged')))).toBeNull();
      expect(gateway.verifyEvent(event('short'))).toBeNull();
      expect(gateway.verifyEvent({})).toBeNull();
      expect(gateway.verifyEvent(null)).toBeNull();
    });
  });
});
