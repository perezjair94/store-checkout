import { act, screen, waitFor } from '@testing-library/react';
import { storeApi } from '../../src/api/storeApi';
import { MAX_POLLS, POLL_INTERVAL_MS, StatusScreen } from '../../src/components/StatusScreen';
import { SummaryBackdrop } from '../../src/components/SummaryBackdrop';
import { CARD, CONFIG, CUSTOMER, DELIVERY, aTransaction, cop, renderWithStore } from '../support/render';

jest.mock('../../src/api/storeApi');
const api = jest.mocked(storeApi);

const summaryState = {
  step: 'SUMMARY' as const,
  productId: 'prd-1',
  quantity: 2,
  customer: CUSTOMER,
  delivery: DELIVERY,
  card: { ...CARD, installments: 3 },
  config: CONFIG,
};

beforeEach(() => {
  jest.resetAllMocks();
  api.getCheckoutConfig.mockResolvedValue(CONFIG);
});

describe('SummaryBackdrop', () => {
  it('shows the product amount, both fees and the total', async () => {
    renderWithStore(<SummaryBackdrop />, summaryState);
    expect(screen.getByRole('dialog', { name: 'Order summary' })).toBeInTheDocument();
    expect(await screen.findByTestId('summary-total')).toHaveTextContent(cop(21250000));
    expect(screen.getByText(cop(20000000))).toBeInTheDocument();
    expect(screen.getByText(cop(250000))).toBeInTheDocument();
    expect(screen.getByText(cop(1000000))).toBeInTheDocument();
    expect(screen.getByText(/•••• 4242 · 3 installments/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'terms and conditions' })).toHaveAttribute('href', 'https://terms.test');
  });

  it('requires accepting the terms before paying', async () => {
    api.createTransaction.mockResolvedValue(aTransaction({ paymentMethod: null }));
    api.payTransaction.mockResolvedValue(aTransaction());
    const { user, store } = renderWithStore(<SummaryBackdrop />, summaryState);
    const pay = await screen.findByRole('button', { name: /^Pay \$\s212\.500$/ });
    expect(pay).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));
    await user.click(pay);

    await waitFor(() => expect(store.getState().checkout.step).toBe('STATUS'));
  });

  it('shows payment errors and lets the customer edit the details', async () => {
    api.createTransaction.mockRejectedValue(new Error('Product prd-1 was not found'));
    const { user, store } = renderWithStore(<SummaryBackdrop />, summaryState);
    await user.click(await screen.findByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /^Pay/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('was not found');

    await user.click(screen.getByRole('button', { name: 'Edit details' }));
    expect(store.getState().checkout.step).toBe('DETAILS');
  });

  it('loads the fees when they are missing', async () => {
    renderWithStore(<SummaryBackdrop />, { ...summaryState, config: null });
    expect(screen.getByTestId('summary-total')).toHaveTextContent('…');
    expect(await screen.findByTestId('summary-total')).toHaveTextContent(cop(21250000));
    expect(api.getCheckoutConfig).toHaveBeenCalled();
  });

  it('renders nothing without a card', () => {
    const { container } = renderWithStore(<SummaryBackdrop />, { ...summaryState, card: null });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('StatusScreen', () => {
  const statusState = (transaction = aTransaction()) => ({ ...summaryState, step: 'STATUS' as const, transaction });

  afterEach(() => jest.useRealTimers());

  it.each([
    ['APPROVED', 'Payment approved'],
    ['DECLINED', 'Payment declined'],
    ['VOIDED', 'Payment voided'],
    ['ERROR', 'Payment failed'],
  ] as const)('shows the %s result', (status, title) => {
    renderWithStore(<StatusScreen />, statusState(aTransaction({ status, statusMessage: status === 'APPROVED' ? null : 'Insufficient funds' })));
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByText('TX-20261215-ABCD')).toBeInTheDocument();
    expect(screen.getByText('VISA •••• 4242')).toBeInTheDocument();
    expect(screen.queryByText('Insufficient funds') !== null).toBe(status !== 'APPROVED');
  });

  it('polls while PENDING until the payment settles', async () => {
    jest.useFakeTimers();
    api.getTransaction
      .mockResolvedValueOnce(aTransaction())
      .mockResolvedValueOnce(aTransaction({ status: 'APPROVED', finalizedAt: '2026-12-15T10:01:00Z' }));
    renderWithStore(<StatusScreen />, statusState());
    expect(screen.getByRole('heading', { name: 'Processing payment' })).toBeInTheDocument();
    expect(screen.getByText(/You can leave/)).toBeInTheDocument();

    await act(async () => jest.advanceTimersByTime(POLL_INTERVAL_MS));
    await act(async () => jest.advanceTimersByTime(POLL_INTERVAL_MS));

    expect(await screen.findByRole('heading', { name: 'Payment approved' })).toBeInTheDocument();
    expect(api.getTransaction).toHaveBeenCalledTimes(2);
  });

  it('stops polling after a while and offers to check again', async () => {
    jest.useFakeTimers();
    api.getTransaction.mockResolvedValue(aTransaction());
    renderWithStore(<StatusScreen />, statusState());
    for (let i = 0; i < MAX_POLLS; i++) {
      await act(async () => jest.advanceTimersByTime(POLL_INTERVAL_MS));
    }
    const checkAgain = await screen.findByRole('button', { name: 'Check again' });
    expect(api.getTransaction).toHaveBeenCalledTimes(MAX_POLLS);

    await act(async () => checkAgain.click());
    expect(api.getTransaction).toHaveBeenCalledTimes(MAX_POLLS + 1);
  });

  it('offers to complete a payment that was never sent', async () => {
    api.payTransaction.mockResolvedValue(aTransaction({ status: 'APPROVED' }));
    const { user } = renderWithStore(<StatusScreen />, statusState(aTransaction({ paymentMethod: null })));
    expect(screen.getByRole('heading', { name: 'Payment not completed' })).toBeInTheDocument();
    const complete = screen.getByRole('button', { name: 'Complete payment' });
    await waitFor(() => expect(complete).toBeEnabled());
    await user.click(complete);
    expect(await screen.findByRole('heading', { name: 'Payment approved' })).toBeInTheDocument();
  });

  it('returns to the store', async () => {
    api.getProducts.mockResolvedValue([]);
    const { user, store } = renderWithStore(<StatusScreen />, statusState(aTransaction({ status: 'APPROVED' })));
    await user.click(screen.getByRole('button', { name: 'Back to the store' }));
    await waitFor(() => expect(store.getState().checkout.step).toBe('PRODUCT'));
    expect(api.getProducts).toHaveBeenCalled();
  });

  it('shows refresh errors', async () => {
    const { store } = renderWithStore(<StatusScreen />, statusState(aTransaction({ status: 'DECLINED' })));
    act(() => {
      store.dispatch({ type: 'checkout/refreshTransaction/rejected', payload: 'offline', meta: {}, error: {} });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('offline');
  });
});
