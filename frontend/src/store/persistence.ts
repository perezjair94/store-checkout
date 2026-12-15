import { CheckoutState, initialCheckoutState } from './checkoutSlice';

export const STORAGE_KEY = 'store-checkout/checkout/v1';

/**
 * The slice of the checkout that survives a refresh. It holds the card token
 * and the last four digits at most: the card number and CVC are never in the
 * store, so they can never be written here.
 */
type Persisted = Pick<
  CheckoutState,
  'step' | 'productId' | 'quantity' | 'customer' | 'delivery' | 'card' | 'transaction'
>;

const STEPS = ['PRODUCT', 'DETAILS', 'SUMMARY', 'STATUS'];

export const pickPersisted = (state: CheckoutState): Persisted => ({
  step: state.step,
  productId: state.productId,
  quantity: state.quantity,
  customer: state.customer,
  delivery: state.delivery,
  card: state.card,
  transaction: state.transaction,
});

export const saveCheckout = (state: CheckoutState, storage: Storage = window.localStorage): void => {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(pickPersisted(state)));
  } catch {
    // Private mode or a full quota: the app keeps working, only without resume.
  }
};

/** Restores the checkout, discarding anything that does not look like ours. */
export const loadCheckout = (storage: Storage = window.localStorage): CheckoutState => {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return initialCheckoutState;
    const saved = JSON.parse(raw) as Partial<Persisted>;
    if (!saved || typeof saved !== 'object' || !STEPS.includes(String(saved.step))) return initialCheckoutState;
    // Only the persisted keys are read back; anything else in storage is ignored.
    const restored: CheckoutState = {
      ...initialCheckoutState,
      ...pickPersisted({ ...initialCheckoutState, ...saved }),
      customer: { ...initialCheckoutState.customer, ...saved.customer },
      delivery: { ...initialCheckoutState.delivery, ...saved.delivery },
    };
    // The summary needs a card token; without it, go back to the form.
    if (restored.step === 'SUMMARY' && !restored.card) restored.step = 'DETAILS';
    if (restored.step === 'STATUS' && !restored.transaction) restored.step = 'PRODUCT';
    return restored;
  } catch {
    return initialCheckoutState;
  }
};
