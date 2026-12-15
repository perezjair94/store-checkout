import { detectBrand, digitsOnly, isExpiryValid, passesLuhn } from './card';
import { CustomerInfo, DeliveryInfo } from './types';

export type Errors<T> = Partial<Record<keyof T, string>>;

export interface CardForm {
  number: string;
  holder: string;
  expiry: string;
  cvc: string;
  installments: number;
}

const NAME = /^[\p{L}][\p{L} .'-]{2,}$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?\d{7,15}$/;

export const validateCard = (form: CardForm, today?: Date): Errors<CardForm> => {
  const errors: Errors<CardForm> = {};
  const number = digitsOnly(form.number);
  if (number.length < 13 || number.length > 19 || !passesLuhn(number)) {
    errors.number = 'Enter a valid card number';
  } else if (detectBrand(number) === 'UNKNOWN') {
    errors.number = 'Only VISA and Mastercard are accepted';
  }
  if (!NAME.test(form.holder.trim())) errors.holder = 'Enter the name as printed on the card';
  if (!isExpiryValid(form.expiry, today)) errors.expiry = 'Use a future date as MM/YY';
  if (!/^\d{3,4}$/.test(form.cvc)) errors.cvc = '3 or 4 digits';
  if (!Number.isInteger(form.installments) || form.installments < 1 || form.installments > 36) {
    errors.installments = 'Choose between 1 and 36 installments';
  }
  return errors;
};

export const validateCustomer = (form: CustomerInfo): Errors<CustomerInfo> => {
  const errors: Errors<CustomerInfo> = {};
  if (!NAME.test(form.fullName.trim())) errors.fullName = 'Enter your full name';
  if (!EMAIL.test(form.email.trim())) errors.email = 'Enter a valid email';
  if (!PHONE.test(form.phoneNumber.replace(/[\s-]/g, ''))) errors.phoneNumber = '7 to 15 digits';
  return errors;
};

export const validateDelivery = (form: DeliveryInfo): Errors<DeliveryInfo> => {
  const errors: Errors<DeliveryInfo> = {};
  if (form.addressLine.trim().length < 5) errors.addressLine = 'Enter the street address';
  if (form.city.trim().length < 2) errors.city = 'Enter the city';
  if (form.region.trim().length < 2) errors.region = 'Choose the department';
  if (form.postalCode && !/^\d{4,10}$/.test(form.postalCode)) errors.postalCode = '4 to 10 digits';
  if (form.notes.length > 200) errors.notes = 'Up to 200 characters';
  return errors;
};

export const hasErrors = (errors: object): boolean => Object.keys(errors).length > 0;

export const COLOMBIA_REGIONS = [
  'Amazonas', 'Antioquia', 'Arauca', 'Atlántico', 'Bogotá D.C.', 'Bolívar', 'Boyacá', 'Caldas',
  'Caquetá', 'Casanare', 'Cauca', 'Cesar', 'Chocó', 'Córdoba', 'Cundinamarca', 'Guainía',
  'Guaviare', 'Huila', 'La Guajira', 'Magdalena', 'Meta', 'Nariño', 'Norte de Santander',
  'Putumayo', 'Quindío', 'Risaralda', 'San Andrés y Providencia', 'Santander', 'Sucre',
  'Tolima', 'Valle del Cauca', 'Vaupés', 'Vichada',
];
