import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactElement } from 'react';
import { Provider } from 'react-redux';
import { CheckoutState, initialCheckoutState } from '../../src/store/checkoutSlice';
import { createStore } from '../../src/store';
import { STORAGE_KEY } from '../../src/store/persistence';
import { formatCop } from '../../src/domain/money';
import { Product, Transaction } from '../../src/domain/types';

/** formatCop uses a non-breaking space; Testing Library normalizes it to a plain one. */
export const cop = (cents: number) => formatCop(cents).replace(/\s/g, ' ');

/** Minimal Storage implementation, so each test starts from a clean slate. */
export class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

export const PRODUCT: Product = {
  id: 'prd-1',
  name: 'Aurora Headphones',
  description: 'Noise cancelling headphones',
  priceInCents: 10000000,
  currency: 'COP',
  stock: 4,
  imageUrl: '/products/headphones.webp',
};

export const CONFIG = {
  fees: { baseFeeInCents: 250000, deliveryFeeInCents: 1000000 },
  acceptance: {
    acceptanceToken: 'acc',
    termsUrl: 'https://terms.test',
    personalDataAuthToken: 'pers',
    personalDataUrl: 'https://data.test',
  },
};

export const CUSTOMER = { fullName: 'Ana Gomez', email: 'ana@example.com', phoneNumber: '3001234567' };
export const DELIVERY = { addressLine: 'Calle 10 # 43-12', city: 'Medellin', region: 'Antioquia', postalCode: '', notes: '' };
export const CARD = { token: 'tok_1', brand: 'VISA' as const, lastFour: '4242', holder: 'ANA GOMEZ', installments: 1 };

export const aTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 'tx-1',
  reference: 'TX-20261215-ABCD',
  status: 'PENDING',
  statusMessage: null,
  productId: 'prd-1',
  deliveryId: 'd-1',
  quantity: 1,
  amounts: { productInCents: 10000000, baseFeeInCents: 250000, deliveryFeeInCents: 1000000, totalInCents: 11250000 },
  paymentMethod: { brand: 'VISA', lastFour: '4242', installments: 1 },
  createdAt: '2026-12-15T10:00:00.000Z',
  finalizedAt: null,
  ...overrides,
});

export const setupStore = (checkout: Partial<CheckoutState> = {}, products: Product[] = [PRODUCT]) => {
  const storage = new MemoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...initialCheckoutState, ...checkout }));
  const store = createStore(storage);
  store.dispatch({ type: 'products/fetch/fulfilled', payload: products });
  if (checkout.config) store.dispatch({ type: 'checkout/loadConfig/fulfilled', payload: checkout.config });
  return { store, storage };
};

/** Dispatches outside of a user event, inside act so React flushes the update. */
export const dispatchInAct = (store: ReturnType<typeof setupStore>['store'], action: { type: string; [key: string]: unknown }) =>
  act(() => {
    store.dispatch(action);
  });

export const renderWithStore = (ui: ReactElement, checkout: Partial<CheckoutState> = {}, products?: Product[]) => {
  const { store, storage } = setupStore(checkout, products);
  const user = userEvent.setup();
  return { store, storage, user, ...render(<Provider store={store}>{ui}</Provider>) };
};
