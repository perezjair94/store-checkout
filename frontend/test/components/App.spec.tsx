import { screen, waitFor } from '@testing-library/react';
import { storeApi } from '../../src/api/storeApi';
import { App } from '../../src/App';
import { CARD, CONFIG, CUSTOMER, DELIVERY, PRODUCT, aTransaction, renderWithStore } from '../support/render';

jest.mock('../../src/api/storeApi');
const api = jest.mocked(storeApi);

beforeEach(() => {
  jest.resetAllMocks();
  api.getProducts.mockResolvedValue([PRODUCT]);
  api.getCheckoutConfig.mockResolvedValue(CONFIG);
});

describe('App', () => {
  it('starts on the product page', async () => {
    renderWithStore(<App />);
    expect(await screen.findByRole('heading', { name: 'Gear for the road' })).toBeInTheDocument();
    expect(screen.getByText('Secure checkout')).toBeInTheDocument();
    expect(api.getTransaction).not.toHaveBeenCalled();
  });

  it('opens the card modal from the product page', async () => {
    const { user } = renderWithStore(<App />);
    await user.click(await screen.findByRole('button', { name: 'Pay with credit card' }));
    expect(screen.getByRole('dialog', { name: 'Payment details' })).toBeInTheDocument();
  });

  it('restores the summary after a refresh', async () => {
    renderWithStore(<App />, { step: 'SUMMARY', productId: 'prd-1', quantity: 1, card: CARD, customer: CUSTOMER, delivery: DELIVERY });
    expect(await screen.findByRole('dialog', { name: 'Order summary' })).toBeInTheDocument();
  });

  it('resumes a charged transaction on the status screen after a refresh', async () => {
    api.getTransaction.mockResolvedValue(aTransaction({ status: 'APPROVED' }));
    renderWithStore(<App />, { step: 'SUMMARY', productId: 'prd-1', card: CARD, transaction: aTransaction() });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Payment approved' })).toBeInTheDocument());
  });
});
