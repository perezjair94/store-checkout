import { CardBrand } from './types';

export const digitsOnly = (value: string): string => value.replace(/\D/g, '');

/** VISA starts with 4; Mastercard with 51-55 or 2221-2720. */
export const detectBrand = (number: string): CardBrand => {
  const digits = digitsOnly(number);
  if (/^4/.test(digits)) return 'VISA';
  if (/^5[1-5]/.test(digits)) return 'MASTERCARD';
  const prefix = Number(digits.slice(0, 4));
  if (digits.length >= 4 && prefix >= 2221 && prefix <= 2720) return 'MASTERCARD';
  return 'UNKNOWN';
};

/** Luhn checksum: catches mistyped digits before the card leaves the browser. */
export const passesLuhn = (number: string): boolean => {
  const digits = digitsOnly(number);
  if (digits.length === 0) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
};

/** Groups the digits in blocks of four, as printed on the card. */
export const formatCardNumber = (value: string): string =>
  digitsOnly(value)
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');

/** Turns "0828" or "08/28" into "08/28" while the user types. */
export const formatExpiry = (value: string): string => {
  const digits = digitsOnly(value).slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};

export const parseExpiry = (value: string): { month: string; year: string } | null => {
  const match = /^(\d{2})\/(\d{2})$/.exec(value);
  return match ? { month: match[1], year: match[2] } : null;
};

export const isExpiryValid = (value: string, today: Date = new Date()): boolean => {
  const parsed = parseExpiry(value);
  if (!parsed) return false;
  const month = Number(parsed.month);
  const year = 2000 + Number(parsed.year);
  if (month < 1 || month > 12) return false;
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) return false;
  return year <= currentYear + 20;
};

/** Number shown on the card preview: typed digits, then placeholders. */
export const previewCardNumber = (value: string): string =>
  digitsOnly(value)
    .slice(0, 16)
    .padEnd(16, '•')
    .replace(/(.{4})(?=.)/g, '$1 ');
