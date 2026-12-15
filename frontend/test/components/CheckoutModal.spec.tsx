import { fireEvent, screen, waitFor } from '@testing-library/react';
import * as provider from '../../src/api/paymentProvider';
import { CheckoutModal } from '../../src/components/CheckoutModal';
import { CUSTOMER, renderWithStore } from '../support/render';

jest.mock('../../src/api/paymentProvider');
const tokenize = jest.mocked(provider.tokenizeCard);

const open = () => renderWithStore(<CheckoutModal />, { step: 'DETAILS', productId: 'prd-1', quantity: 2 });

const fillCard = async (user: ReturnType<typeof open>['user'], number = '4242424242424242') => {
  await user.type(screen.getByLabelText('Card number'), number);
  await user.type(screen.getByLabelText('Name on card'), 'Ana Gomez');
  await user.type(screen.getByLabelText('Expiry'), '0829');
  await user.type(screen.getByLabelText('CVC'), '12a3');
};

const fillDelivery = async (user: ReturnType<typeof open>['user']) => {
  await user.type(screen.getByLabelText('Full name'), CUSTOMER.fullName);
  await user.type(screen.getByLabelText('Email'), CUSTOMER.email);
  await user.type(screen.getByLabelText('Mobile phone'), CUSTOMER.phoneNumber);
  await user.type(screen.getByLabelText('Address'), 'Calle 10 # 43-12');
  await user.type(screen.getByLabelText('City'), 'Medellin');
  await user.selectOptions(screen.getByLabelText('Department'), 'Antioquia');
  await user.type(screen.getByLabelText('Postal code (optional)'), '05a0021');
  await user.type(screen.getByLabelText('Delivery notes (optional)'), 'Ring twice');
};

describe('CheckoutModal', () => {
  beforeEach(() => jest.resetAllMocks());

  it('formats the card while typing and detects VISA', async () => {
    const { user } = open();
    expect(screen.getByRole('dialog', { name: 'Payment details' })).toBeInTheDocument();
    expect(screen.getByText(/2 × Aurora Headphones/)).toBeInTheDocument();
    await fillCard(user);
    expect(screen.getByLabelText('Card number')).toHaveValue('4242 4242 4242 4242');
    expect(screen.getByLabelText('Name on card')).toHaveValue('ANA GOMEZ');
    expect(screen.getByLabelText('Expiry')).toHaveValue('08/29');
    expect(screen.getByLabelText('CVC')).toHaveValue('123');
    expect(screen.getAllByRole('img', { name: 'VISA' }).length).toBeGreaterThan(0);
  });

  it('detects Mastercard', async () => {
    const { user } = open();
    await user.type(screen.getByLabelText('Card number'), '5100000000000000');
    expect(screen.getAllByRole('img', { name: 'Mastercard' }).length).toBeGreaterThan(0);
  });

  it('shows every error on submit and does not tokenize', async () => {
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Continue to summary' }));
    expect(screen.getByText('Enter a valid card number')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(screen.getByText('Choose the department')).toBeInTheDocument();
    expect(screen.getByLabelText('Card number')).toHaveAttribute('aria-invalid', 'true');
    expect(tokenize).not.toHaveBeenCalled();
  });

  it('shows a field error once the field is left', async () => {
    const { user } = open();
    await user.type(screen.getByLabelText('Card number'), '4242424242424241');
    await user.tab();
    expect(screen.getByText('Enter a valid card number')).toBeInTheDocument();
    expect(screen.queryByText('Enter a valid email')).not.toBeInTheDocument();
  });

  it('tokenizes a valid form and moves to the summary, keeping the card out of the store', async () => {
    tokenize.mockResolvedValue({ token: 'tok_1', brand: 'VISA', lastFour: '4242' });
    const { user, store, storage } = open();
    await fillCard(user);
    await fillDelivery(user);
    await user.selectOptions(screen.getByLabelText('Installments'), '6');
    await user.click(screen.getByRole('button', { name: 'Continue to summary' }));

    await waitFor(() => expect(store.getState().checkout.step).toBe('SUMMARY'));
    expect(tokenize).toHaveBeenCalledWith(
      expect.objectContaining({ number: '4242 4242 4242 4242', cvc: '123', expiry: '08/29', installments: 6 }),
    );
    expect(store.getState().checkout.delivery).toMatchObject({ postalCode: '050021', notes: 'Ring twice' });
    expect(JSON.stringify(store.getState())).not.toContain('4242 4242 4242 4242');
    expect([...Array(storage.length).keys()].map((i) => storage.getItem(storage.key(i) as string)).join()).not.toContain('123"');
  });

  it('shows the provider error and lets the customer retry', async () => {
    tokenize.mockRejectedValue(new Error('number: card declined by issuer'));
    const { user } = open();
    await fillCard(user);
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continue to summary' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('card declined by issuer');
    expect(screen.getByRole('button', { name: 'Continue to summary' })).toBeEnabled();
  });

  it('closes with the button, Escape or a click outside', async () => {
    const first = open();
    await first.user.click(screen.getByRole('button', { name: 'Close' }));
    expect(first.store.getState().checkout.step).toBe('PRODUCT');
    first.unmount();

    const second = open();
    await second.user.keyboard('{Escape}');
    expect(second.store.getState().checkout.step).toBe('PRODUCT');
    second.unmount();

    const third = open();
    fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(third.store.getState().checkout.step).toBe('PRODUCT');
  });
});
