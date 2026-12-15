import { ApiError } from '../../src/api/http';
import * as provider from '../../src/api/paymentProvider';
import { storeApi } from '../../src/api/storeApi';
import {
  checkoutReset,
  checkoutStarted,
  detailsClosed,
  detailsReopened,
  errorDismissed,
  finishCheckout,
  initialCheckoutState,
  loadCheckoutConfig,
  refreshTransaction,
  resumeCheckout,
  submitDetails,
  submitPayment,
  transactionCreated,
} from '../../src/store/checkoutSlice';
import { STORAGE_KEY, loadCheckout, saveCheckout } from '../../src/store/persistence';
import { fetchProducts } from '../../src/store/productsSlice';
import { CARD, CONFIG, CUSTOMER, DELIVERY, MemoryStorage, PRODUCT, aTransaction, setupStore } from '../support/render';

jest.mock('../../src/api/storeApi');
jest.mock('../../src/api/paymentProvider');
const api = jest.mocked(storeApi);
const tokenize = jest.mocked(provider.tokenizeCard);

const readyToPay = {
  step: 'SUMMARY' as const,
  productId: 'prd-1',
  quantity: 2,
  customer: CUSTOMER,
  delivery: { ...DELIVERY, notes: ' ring twice ' },
  card: CARD,
  config: CONFIG,
};

beforeEach(() => jest.resetAllMocks());

describe('products slice', () => {
  it('loads products and reports failures', async () => {
    const { store } = setupStore();
    api.getProducts.mockResolvedValueOnce([PRODUCT]).mockRejectedValueOnce(new Error('down'));

    await store.dispatch(fetchProducts());
    expect(store.getState().products).toMatchObject({ status: 'ready', items: [PRODUCT] });

    await store.dispatch(fetchProducts());
    expect(store.getState().products).toMatchObject({ status: 'failed', error: 'down' });
  });
});

describe('checkout navigation', () => {
  it('moves between the steps', () => {
    const { store } = setupStore({ card: CARD, productId: 'other' });
    store.dispatch(checkoutStarted({ productId: 'prd-1', quantity: 2 }));
    expect(store.getState().checkout).toMatchObject({ step: 'DETAILS', quantity: 2, card: null });

    store.dispatch(detailsClosed());
    expect(store.getState().checkout.step).toBe('PRODUCT');

    store.dispatch(detailsReopened());
    expect(store.getState().checkout.step).toBe('DETAILS');
  });

  it('never reopens the form once a transaction exists', () => {
    const { store } = setupStore({ step: 'SUMMARY', card: CARD, transaction: aTransaction() });
    store.dispatch(detailsReopened());
    expect(store.getState().checkout.step).toBe('SUMMARY');
  });

  it('keeps contact data but clears the order on reset', () => {
    const { store } = setupStore({ ...readyToPay, transaction: aTransaction(), error: 'x' });
    store.dispatch(errorDismissed());
    store.dispatch(checkoutReset());
    expect(store.getState().checkout).toMatchObject({ step: 'PRODUCT', card: null, transaction: null, customer: CUSTOMER });
  });
});

describe('submitDetails', () => {
  const input = {
    customer: CUSTOMER,
    delivery: DELIVERY,
    card: { number: '4242424242424242', holder: ' ANA GOMEZ ', expiry: '08/29', cvc: '123', installments: 3 },
  };

  it('tokenizes the card and opens the summary', async () => {
    const { store } = setupStore({ step: 'DETAILS', productId: 'prd-1' });
    tokenize.mockResolvedValue({ token: 'tok_9', brand: 'VISA', lastFour: '4242' });

    await store.dispatch(submitDetails(input));

    expect(store.getState().checkout).toMatchObject({
      step: 'SUMMARY',
      phase: 'idle',
      card: { token: 'tok_9', holder: 'ANA GOMEZ', installments: 3, lastFour: '4242' },
    });
  });

  it('stays on the form with the provider message on failure', async () => {
    const { store } = setupStore({ step: 'DETAILS' });
    tokenize.mockRejectedValue(new ApiError('number: invalid', 422));
    await store.dispatch(submitDetails(input));
    expect(store.getState().checkout).toMatchObject({ step: 'DETAILS', error: 'number: invalid', card: null });
  });

  it('uses a generic message for unknown failures', async () => {
    const { store } = setupStore({ step: 'DETAILS' });
    tokenize.mockRejectedValue('boom');
    await store.dispatch(submitDetails(input));
    expect(store.getState().checkout.error).toBe('Something went wrong, please try again');
  });
});

describe('submitPayment', () => {
  it('creates the transaction once, stores it, then charges it', async () => {
    const { store, storage } = setupStore(readyToPay);
    const created = aTransaction({ paymentMethod: null });
    api.createTransaction.mockResolvedValue(created);
    api.payTransaction.mockImplementation(async () => {
      // The transaction is persisted before the charge starts.
      expect(JSON.parse(storage.getItem(STORAGE_KEY) as string).transaction.id).toBe('tx-1');
      return aTransaction();
    });
    store.dispatch({ type: 'checkout/loadConfig/fulfilled', payload: CONFIG });

    await store.dispatch(submitPayment());

    expect(api.createTransaction).toHaveBeenCalledWith({
      productId: 'prd-1',
      quantity: 2,
      customer: CUSTOMER,
      delivery: {
        addressLine: DELIVERY.addressLine,
        city: DELIVERY.city,
        region: DELIVERY.region,
        notes: 'ring twice',
        recipientName: CUSTOMER.fullName,
        phoneNumber: CUSTOMER.phoneNumber,
      },
    });
    expect(api.payTransaction).toHaveBeenCalledWith('tx-1', {
      cardToken: 'tok_1',
      installments: 1,
      acceptanceToken: 'acc',
      personalDataAuthToken: 'pers',
    });
    expect(store.getState().checkout).toMatchObject({ step: 'STATUS', phase: 'idle' });
  });

  it('reuses an existing transaction instead of creating a duplicate', async () => {
    const { store } = setupStore({ ...readyToPay, delivery: { ...DELIVERY, postalCode: '050021' }, transaction: aTransaction({ paymentMethod: null }) });
    store.dispatch({ type: 'checkout/loadConfig/fulfilled', payload: CONFIG });
    api.payTransaction.mockResolvedValue(aTransaction({ status: 'APPROVED' }));
    await store.dispatch(submitPayment());
    expect(api.createTransaction).not.toHaveBeenCalled();
    expect(store.getState().checkout.transaction?.status).toBe('APPROVED');
  });

  it('shows the status when the transaction was already charged elsewhere', async () => {
    const { store } = setupStore({ ...readyToPay, transaction: aTransaction() });
    store.dispatch({ type: 'checkout/loadConfig/fulfilled', payload: CONFIG });
    api.payTransaction.mockRejectedValue(new ApiError('already sent', 409, 'INVALID_STATE'));
    api.getTransaction.mockResolvedValue(aTransaction({ status: 'DECLINED' }));
    await store.dispatch(submitPayment());
    expect(store.getState().checkout).toMatchObject({ step: 'STATUS', transaction: { status: 'DECLINED' } });
  });

  it('refreshes the stock when the product ran out', async () => {
    const { store } = setupStore(readyToPay);
    store.dispatch({ type: 'checkout/loadConfig/fulfilled', payload: CONFIG });
    api.createTransaction.mockRejectedValue(new ApiError('only 1 units left', 409, 'OUT_OF_STOCK'));
    api.getProducts.mockResolvedValue([{ ...PRODUCT, stock: 1 }]);
    await store.dispatch(submitPayment());
    expect(store.getState().checkout).toMatchObject({ step: 'SUMMARY', error: 'only 1 units left' });
    expect(api.getProducts).toHaveBeenCalled();
  });

  it('refuses to pay an incomplete checkout', async () => {
    const { store } = setupStore({ ...readyToPay, card: null, step: 'DETAILS' });
    await store.dispatch(submitPayment());
    expect(store.getState().checkout.error).toBe('Your checkout is incomplete, please review it');
  });
});

describe('refresh, resume and finish', () => {
  it('moves a charged transaction to the status screen', async () => {
    const { store } = setupStore({ ...readyToPay, transaction: aTransaction() });
    api.getTransaction.mockResolvedValue(aTransaction({ status: 'APPROVED' }));
    await store.dispatch(resumeCheckout());
    expect(store.getState().checkout).toMatchObject({ step: 'STATUS', transaction: { status: 'APPROVED' } });
  });

  it('keeps an uncharged PENDING transaction on its current step', async () => {
    const { store } = setupStore({ ...readyToPay, transaction: aTransaction({ paymentMethod: null }) });
    api.getTransaction.mockResolvedValue(aTransaction({ paymentMethod: null }));
    await store.dispatch(refreshTransaction());
    expect(store.getState().checkout.step).toBe('SUMMARY');
  });

  it('does nothing on resume without a transaction', async () => {
    const { store } = setupStore();
    await store.dispatch(resumeCheckout());
    expect(api.getTransaction).not.toHaveBeenCalled();
    expect(store.getState().checkout.error).toBeNull();
  });

  it('reports refresh failures', async () => {
    const { store } = setupStore({ transaction: aTransaction(), step: 'STATUS' });
    api.getTransaction.mockRejectedValue(new Error('offline'));
    await store.dispatch(refreshTransaction());
    expect(store.getState().checkout).toMatchObject({ error: 'offline', phase: 'idle' });
    const { store: empty } = setupStore();
    await empty.dispatch(refreshTransaction());
    expect(empty.getState().checkout.error).toBe('There is no transaction to check');
  });

  it('loads the checkout config and reports failures', async () => {
    const { store } = setupStore();
    api.getCheckoutConfig.mockResolvedValueOnce(CONFIG).mockRejectedValueOnce(new Error('terms down'));
    await store.dispatch(loadCheckoutConfig());
    expect(store.getState().checkout.config).toEqual(CONFIG);
    await store.dispatch(loadCheckoutConfig());
    expect(store.getState().checkout.error).toBe('terms down');
  });

  it('returns to the product page with fresh stock', async () => {
    const { store } = setupStore({ step: 'STATUS', transaction: aTransaction({ status: 'APPROVED' }) });
    api.getProducts.mockResolvedValue([{ ...PRODUCT, stock: 3 }]);
    await store.dispatch(finishCheckout());
    expect(store.getState().checkout).toMatchObject({ step: 'PRODUCT', transaction: null });
    expect(store.getState().products.items[0].stock).toBe(3);
  });

  it('stores a created transaction', () => {
    const { store } = setupStore();
    store.dispatch(transactionCreated(aTransaction()));
    expect(store.getState().checkout.transaction?.id).toBe('tx-1');
  });
});

describe('persistence', () => {
  it('saves only what is needed to resume, never config or errors', () => {
    const storage = new MemoryStorage();
    saveCheckout({ ...initialCheckoutState, ...readyToPay, error: 'x', phase: 'paying' }, storage);
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) as string);
    expect(Object.keys(saved).sort()).toEqual(['card', 'customer', 'delivery', 'productId', 'quantity', 'step', 'transaction']);
    expect(JSON.stringify(saved)).not.toMatch(/cvc|number/);
  });

  it('restores a saved checkout', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ step: 'SUMMARY', card: CARD, productId: 'prd-1', customer: { fullName: 'A' } }));
    expect(loadCheckout(storage)).toMatchObject({ step: 'SUMMARY', card: CARD, customer: { fullName: 'A', email: '' } });
  });

  it.each([
    ['nothing stored', null],
    ['invalid JSON', '{oops'],
    ['an unknown step', JSON.stringify({ step: 'HACKED' })],
    ['null', 'null'],
  ])('falls back to a fresh checkout with %s', (_, raw) => {
    const storage = new MemoryStorage();
    if (raw !== null) storage.setItem(STORAGE_KEY, raw);
    expect(loadCheckout(storage)).toEqual(initialCheckoutState);
  });

  it('repairs steps that cannot be shown', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ step: 'SUMMARY' }));
    expect(loadCheckout(storage).step).toBe('DETAILS');
    storage.setItem(STORAGE_KEY, JSON.stringify({ step: 'STATUS' }));
    expect(loadCheckout(storage).step).toBe('PRODUCT');
  });

  it('keeps working when storage is unavailable', () => {
    const broken = { setItem: () => { throw new Error('quota'); } } as unknown as Storage;
    expect(() => saveCheckout(initialCheckoutState, broken)).not.toThrow();
  });
});
