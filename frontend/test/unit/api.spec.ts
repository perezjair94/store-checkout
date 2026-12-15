import { ApiError, requestJson } from '../../src/api/http';
import { tokenizeCard } from '../../src/api/paymentProvider';
import { storeApi } from '../../src/api/storeApi';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

afterEach(() => jest.restoreAllMocks());

describe('requestJson', () => {
  it('returns the parsed body', async () => {
    global.fetch = respond(200, { a: 1 });
    await expect(requestJson('http://x')).resolves.toEqual({ a: 1 });
  });

  it.each([
    [{ message: ['a', 'b'] }, 'a. b', undefined],
    [{ code: 'OUT_OF_STOCK', message: 'only 1 left' }, 'only 1 left', 'OUT_OF_STOCK'],
    [{ error: { messages: { number: ['invalid'] } } }, 'number: invalid', undefined],
    [{ error: { messages: {}, reason: 'Bad key' } }, 'Bad key', undefined],
    [null, 'Request failed (500)', undefined],
  ])('turns %o into a readable ApiError', async (body, message, code) => {
    global.fetch = respond(500, body);
    const failure = requestJson('http://x');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ message, status: 500, code });
  });

  it('handles bodies that are not JSON', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 502, json: () => Promise.reject(new Error('html')) });
    await expect(requestJson('http://x')).rejects.toThrow('Request failed (502)');
  });

  it('reports network failures', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(requestJson('http://x')).rejects.toMatchObject({ status: 0, message: expect.stringContaining('connection') });
  });
});

describe('storeApi', () => {
  it('calls our backend endpoints', async () => {
    const fetchMock = respond(200, {});
    global.fetch = fetchMock;
    await storeApi.getProducts();
    await storeApi.getCheckoutConfig();
    await storeApi.getTransaction('tx 1');
    await storeApi.createTransaction({ productId: 'p', quantity: 1 } as never);
    await storeApi.payTransaction('tx-1', { cardToken: 'tok', installments: 1, acceptanceToken: 'a', personalDataAuthToken: 'b' });

    const calls = fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
    expect(calls).toEqual([
      'GET http://api.test/api/products',
      'GET http://api.test/api/checkout/config',
      'GET http://api.test/api/transactions/tx%201',
      'POST http://api.test/api/transactions',
      'POST http://api.test/api/transactions/tx-1/payments',
    ]);
  });
});

describe('tokenizeCard', () => {
  const card = { number: '4242 4242 4242 4242', cvc: '123', expiry: '08/29', holder: ' ANA GOMEZ ' };

  it('sends the card to the provider with the public key and keeps only the token', async () => {
    const fetchMock = respond(201, { data: { id: 'tok_1', brand: 'visa', last_four: '4242' } });
    global.fetch = fetchMock;

    await expect(tokenizeCard(card)).resolves.toEqual({ token: 'tok_1', brand: 'VISA', lastFour: '4242' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://provider.test/v1/tokens/cards');
    expect(init.headers.Authorization).toBe('Bearer pub_test');
    expect(JSON.parse(init.body)).toEqual({
      number: '4242424242424242',
      cvc: '123',
      exp_month: '08',
      exp_year: '29',
      card_holder: 'ANA GOMEZ',
    });
  });

  it('falls back to local detection when the provider omits the brand', async () => {
    global.fetch = respond(201, { data: { id: 'tok_2' } });
    await expect(tokenizeCard({ ...card, number: '5100000000000000', expiry: 'bad' })).resolves.toEqual({
      token: 'tok_2',
      brand: 'MASTERCARD',
      lastFour: '0000',
    });
  });
});
