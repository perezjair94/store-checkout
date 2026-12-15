import { PayloadAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { ApiError } from '../api/http';
import { tokenizeCard } from '../api/paymentProvider';
import { storeApi } from '../api/storeApi';
import { CardForm } from '../domain/forms';
import {
  CardSummary,
  CheckoutConfig,
  CustomerInfo,
  DeliveryInfo,
  Transaction,
} from '../domain/types';
import { fetchProducts } from './productsSlice';

/** The 5-step flow: PRODUCT -> DETAILS -> SUMMARY -> STATUS -> PRODUCT. */
export type Step = 'PRODUCT' | 'DETAILS' | 'SUMMARY' | 'STATUS';
export type Phase = 'idle' | 'tokenizing' | 'paying' | 'refreshing';

export interface CheckoutState {
  step: Step;
  productId: string | null;
  quantity: number;
  customer: CustomerInfo;
  delivery: DeliveryInfo;
  card: CardSummary | null;
  transaction: Transaction | null;
  config: CheckoutConfig | null;
  phase: Phase;
  error: string | null;
}

export const emptyCustomer: CustomerInfo = { fullName: '', email: '', phoneNumber: '' };
export const emptyDelivery: DeliveryInfo = { addressLine: '', city: '', region: '', postalCode: '', notes: '' };

export const initialCheckoutState: CheckoutState = {
  step: 'PRODUCT',
  productId: null,
  quantity: 1,
  customer: emptyCustomer,
  delivery: emptyDelivery,
  card: null,
  transaction: null,
  config: null,
  phase: 'idle',
  error: null,
};

interface ThunkState {
  checkout: CheckoutState;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong, please try again';

export const loadCheckoutConfig = createAsyncThunk('checkout/loadConfig', () => storeApi.getCheckoutConfig());

export interface DetailsInput {
  customer: CustomerInfo;
  delivery: DeliveryInfo;
  card: CardForm;
}

/** Tokenizes the card in the browser; only the token and the last four digits are kept. */
export const submitDetails = createAsyncThunk<
  { customer: CustomerInfo; delivery: DeliveryInfo; card: CardSummary },
  DetailsInput,
  { rejectValue: string }
>('checkout/submitDetails', async ({ customer, delivery, card }, { rejectWithValue }) => {
  try {
    const token = await tokenizeCard(card);
    return {
      customer,
      delivery,
      card: { ...token, holder: card.holder.trim(), installments: card.installments },
    };
  } catch (error) {
    return rejectWithValue(messageOf(error));
  }
});

/**
 * Step 5: create the PENDING transaction (once), then charge it. The created
 * transaction is stored before charging, so a refresh can resume the same one
 * instead of creating a duplicate order.
 */
export const submitPayment = createAsyncThunk<Transaction, void, { state: ThunkState; rejectValue: string }>(
  'checkout/submitPayment',
  async (_, { getState, dispatch, rejectWithValue }) => {
    const { checkout } = getState();
    const { card, config, productId } = checkout;
    if (!card || !config || !productId) return rejectWithValue('Your checkout is incomplete, please review it');

    try {
      let transaction = checkout.transaction;
      if (!transaction) {
        transaction = await storeApi.createTransaction({
          productId,
          quantity: checkout.quantity,
          customer: checkout.customer,
          delivery: {
            addressLine: checkout.delivery.addressLine,
            city: checkout.delivery.city,
            region: checkout.delivery.region,
            ...(checkout.delivery.postalCode ? { postalCode: checkout.delivery.postalCode } : {}),
            ...(checkout.delivery.notes.trim() ? { notes: checkout.delivery.notes.trim() } : {}),
            recipientName: checkout.customer.fullName,
            phoneNumber: checkout.customer.phoneNumber,
          },
        });
        dispatch(transactionCreated(transaction));
      }
      return await storeApi.payTransaction(transaction.id, {
        cardToken: card.token,
        installments: card.installments,
        acceptanceToken: config.acceptance.acceptanceToken,
        personalDataAuthToken: config.acceptance.personalDataAuthToken,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'OUT_OF_STOCK') void dispatch(fetchProducts());
      // Already charged (e.g. a second tab): show the status instead of failing.
      const latest = getState().checkout.transaction;
      if (error instanceof ApiError && error.code === 'INVALID_STATE' && latest) {
        return storeApi.getTransaction(latest.id);
      }
      return rejectWithValue(messageOf(error));
    }
  },
);

export const refreshTransaction = createAsyncThunk<Transaction, void, { state: ThunkState; rejectValue: string }>(
  'checkout/refreshTransaction',
  async (_, { getState, rejectWithValue }) => {
    const transaction = getState().checkout.transaction;
    if (!transaction) return rejectWithValue('There is no transaction to check');
    try {
      return await storeApi.getTransaction(transaction.id);
    } catch (error) {
      return rejectWithValue(messageOf(error));
    }
  },
);

/** After a refresh, re-reads the stored transaction (if any) so the UI shows its real status. */
export const resumeCheckout = createAsyncThunk<void, void, { state: ThunkState }>(
  'checkout/resume',
  async (_, { getState, dispatch }) => {
    if (getState().checkout.transaction) await dispatch(refreshTransaction());
  },
);

/** Back to the product page with fresh stock. */
export const finishCheckout = createAsyncThunk('checkout/finish', async (_, { dispatch }) => {
  dispatch(checkoutReset());
  await dispatch(fetchProducts());
});

const checkoutSlice = createSlice({
  name: 'checkout',
  initialState: initialCheckoutState,
  reducers: {
    checkoutStarted(state, action: PayloadAction<{ productId: string; quantity: number }>) {
      if (state.productId !== action.payload.productId) state.card = null;
      state.productId = action.payload.productId;
      state.quantity = action.payload.quantity;
      state.transaction = null;
      state.step = 'DETAILS';
      state.error = null;
    },
    detailsClosed(state) {
      state.step = 'PRODUCT';
      state.error = null;
    },
    detailsReopened(state) {
      // Editing the order means a new transaction; never reuse one that was created.
      if (state.transaction) return;
      state.step = 'DETAILS';
      state.error = null;
    },
    draftChanged(state, action: PayloadAction<{ customer: CustomerInfo; delivery: DeliveryInfo }>) {
      state.customer = action.payload.customer;
      state.delivery = action.payload.delivery;
    },
    transactionCreated(state, action: PayloadAction<Transaction>) {
      state.transaction = action.payload;
    },
    checkoutReset(state) {
      return { ...initialCheckoutState, customer: state.customer, delivery: state.delivery, config: state.config };
    },
    errorDismissed(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadCheckoutConfig.fulfilled, (state, action) => {
        state.config = action.payload;
      })
      .addCase(loadCheckoutConfig.rejected, (state, action) => {
        state.error = action.error.message ?? 'Could not load the checkout';
      })
      .addCase(submitDetails.pending, (state) => {
        state.phase = 'tokenizing';
        state.error = null;
      })
      .addCase(submitDetails.fulfilled, (state, action) => {
        state.phase = 'idle';
        state.customer = action.payload.customer;
        state.delivery = action.payload.delivery;
        state.card = action.payload.card;
        state.step = 'SUMMARY';
      })
      .addCase(submitDetails.rejected, (state, action) => {
        state.phase = 'idle';
        state.error = action.payload ?? 'We could not validate your card';
      })
      .addCase(submitPayment.pending, (state) => {
        state.phase = 'paying';
        state.error = null;
      })
      .addCase(submitPayment.fulfilled, (state, action) => {
        state.phase = 'idle';
        state.transaction = action.payload;
        state.step = 'STATUS';
      })
      .addCase(submitPayment.rejected, (state, action) => {
        state.phase = 'idle';
        state.error = action.payload ?? 'The payment could not be completed';
      })
      .addCase(refreshTransaction.pending, (state) => {
        state.phase = 'refreshing';
      })
      .addCase(refreshTransaction.fulfilled, (state, action) => {
        state.phase = 'idle';
        state.transaction = action.payload;
        // A charged transaction found after a refresh belongs on the status screen.
        if (action.payload.paymentMethod || action.payload.status !== 'PENDING') state.step = 'STATUS';
      })
      .addCase(refreshTransaction.rejected, (state, action) => {
        state.phase = 'idle';
        state.error = action.payload ?? 'Could not check the payment status';
      });
  },
});

export const {
  checkoutStarted,
  detailsClosed,
  detailsReopened,
  draftChanged,
  transactionCreated,
  checkoutReset,
  errorDismissed,
} = checkoutSlice.actions;

export const checkoutReducer = checkoutSlice.reducer;
