import { screen, within } from '@testing-library/react';
import { storeApi } from '../../src/api/storeApi';
import { ProductPage } from '../../src/components/ProductPage';
import { PRODUCT, cop, dispatchInAct, renderWithStore } from '../support/render';

jest.mock('../../src/api/storeApi');
const api = jest.mocked(storeApi);

describe('ProductPage', () => {
  it('shows each product with price, stock and the pay button', () => {
    renderWithStore(<ProductPage />, {}, [PRODUCT, { ...PRODUCT, id: 'prd-2', name: 'Watch', stock: 12 }]);
    const card = screen.getByRole('article', { name: 'Aurora Headphones' });
    expect(within(card).getByText(cop(PRODUCT.priceInCents))).toBeInTheDocument();
    expect(within(card).getByText('4 in stock')).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Aurora Headphones' })).toHaveAttribute('loading', 'eager');
    expect(screen.getByTestId('stock-prd-2')).toHaveTextContent('12 in stock');
    expect(screen.getByRole('img', { name: 'Watch' })).toHaveAttribute('loading', 'lazy');
  });

  it('lets the customer choose a quantity within the stock and starts the checkout', async () => {
    const { user, store } = renderWithStore(<ProductPage />, {}, [{ ...PRODUCT, stock: 2 }]);
    const increase = screen.getByRole('button', { name: 'Increase quantity' });
    const decrease = screen.getByRole('button', { name: 'Decrease quantity' });
    expect(decrease).toBeDisabled();

    await user.click(increase);
    expect(increase).toBeDisabled();
    expect(screen.getByText('Only 2 left')).toBeInTheDocument();
    await user.click(decrease);
    await user.click(increase);

    await user.click(screen.getByRole('button', { name: 'Pay with credit card' }));
    expect(store.getState().checkout).toMatchObject({ step: 'DETAILS', productId: 'prd-1', quantity: 2 });
  });

  it('disables sold out products', () => {
    renderWithStore(<ProductPage />, {}, [{ ...PRODUCT, stock: 0 }]);
    expect(screen.getAllByText('Sold out')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
  });

  it('shows skeletons while loading and a retry on failure', async () => {
    const { user, store } = renderWithStore(<ProductPage />, {}, []);
    dispatchInAct(store, { type: 'products/fetch/pending' });
    expect(await screen.findByLabelText('Loading products')).toBeInTheDocument();

    dispatchInAct(store, { type: 'products/fetch/rejected', error: { message: 'Server down' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');

    api.getProducts.mockResolvedValue([PRODUCT]);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Aurora Headphones')).toBeInTheDocument();
  });
});
