import {
  detectBrand,
  formatCardNumber,
  formatExpiry,
  isExpiryValid,
  parseExpiry,
  passesLuhn,
  previewCardNumber,
} from '../../src/domain/card';
import { hasErrors, validateCard, validateCustomer, validateDelivery } from '../../src/domain/forms';
import { formatCop } from '../../src/domain/money';

const TODAY = new Date('2026-12-15T12:00:00');

describe('card', () => {
  it.each([
    ['4242 4242 4242 4242', 'VISA'],
    ['5100000000000000', 'MASTERCARD'],
    ['5500000000000004', 'MASTERCARD'],
    ['2221000000000009', 'MASTERCARD'],
    ['2720990000000007', 'MASTERCARD'],
    ['2721000000000000', 'UNKNOWN'],
    ['378282246310005', 'UNKNOWN'],
    ['', 'UNKNOWN'],
  ])('detects the brand of %s', (number, brand) => {
    expect(detectBrand(number)).toBe(brand);
  });

  it('validates the Luhn checksum', () => {
    expect(passesLuhn('4242424242424242')).toBe(true);
    expect(passesLuhn('4111 1111 1111 1111')).toBe(true);
    expect(passesLuhn('4242424242424241')).toBe(false);
    expect(passesLuhn('')).toBe(false);
  });

  it('formats numbers and expiry dates while typing', () => {
    expect(formatCardNumber('4242a4242424242424299')).toBe('4242 4242 4242 4242');
    expect(formatExpiry('0')).toBe('0');
    expect(formatExpiry('082')).toBe('08/2');
    expect(formatExpiry('08/2999')).toBe('08/29');
    expect(previewCardNumber('42424')).toBe('4242 4••• •••• ••••');
  });

  it('parses and validates expiry dates', () => {
    expect(parseExpiry('08/29')).toEqual({ month: '08', year: '29' });
    expect(parseExpiry('8/29')).toBeNull();
    expect(isExpiryValid('12/26', TODAY)).toBe(true);
    expect(isExpiryValid('11/26', TODAY)).toBe(false);
    expect(isExpiryValid('01/25', TODAY)).toBe(false);
    expect(isExpiryValid('13/27', TODAY)).toBe(false);
    expect(isExpiryValid('00/27', TODAY)).toBe(false);
    expect(isExpiryValid('01/48', TODAY)).toBe(false);
    expect(isExpiryValid('nope', TODAY)).toBe(false);
    expect(isExpiryValid('08/99')).toBe(false);
  });
});

describe('forms', () => {
  const card = { number: '4242 4242 4242 4242', holder: 'ANA GOMEZ', expiry: '08/29', cvc: '123', installments: 1 };

  it('accepts a valid card', () => {
    expect(validateCard(card, TODAY)).toEqual({});
  });

  it('explains what is wrong with a card', () => {
    expect(validateCard({ number: '4242', holder: 'A', expiry: '01/20', cvc: '1', installments: 0 }, TODAY)).toEqual({
      number: 'Enter a valid card number',
      holder: 'Enter the name as printed on the card',
      expiry: 'Use a future date as MM/YY',
      cvc: '3 or 4 digits',
      installments: 'Choose between 1 and 36 installments',
    });
    expect(validateCard({ ...card, number: '378282246310005' }, TODAY).number).toBe('Only VISA and Mastercard are accepted');
  });

  it('validates contact data', () => {
    expect(validateCustomer({ fullName: 'Ana Gómez', email: 'ana@example.com', phoneNumber: '300 123-4567' })).toEqual({});
    expect(Object.keys(validateCustomer({ fullName: '1', email: 'x@y', phoneNumber: '12' }))).toEqual([
      'fullName',
      'email',
      'phoneNumber',
    ]);
  });

  it('validates delivery data', () => {
    const delivery = { addressLine: 'Calle 10 # 43-12', city: 'Medellín', region: 'Antioquia', postalCode: '', notes: '' };
    expect(validateDelivery(delivery)).toEqual({});
    expect(
      Object.keys(validateDelivery({ addressLine: 'x', city: '', region: '', postalCode: '12', notes: 'n'.repeat(201) })),
    ).toEqual(['addressLine', 'city', 'region', 'postalCode', 'notes']);
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ a: 'b' })).toBe(true);
  });
});

describe('money', () => {
  it('formats cents as Colombian pesos without decimals', () => {
    expect(formatCop(34990000).replace(/\s/g, ' ')).toBe('$ 349.900');
  });
});
