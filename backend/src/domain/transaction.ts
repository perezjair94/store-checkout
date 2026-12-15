import { AppError, AppErrors } from './errors';
import { Result, err, ok } from '../shared/result';

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export const FINAL_STATUSES: readonly TransactionStatus[] = [
  'APPROVED',
  'DECLINED',
  'VOIDED',
  'ERROR',
];

export const isFinal = (status: TransactionStatus): boolean => FINAL_STATUSES.includes(status);

export interface Fees {
  readonly baseFeeInCents: number;
  readonly deliveryFeeInCents: number;
}

export interface Amounts {
  readonly productInCents: number;
  readonly baseFeeInCents: number;
  readonly deliveryFeeInCents: number;
  readonly totalInCents: number;
}

export interface PaymentMethodSummary {
  readonly type: 'CARD';
  readonly brand?: string;
  readonly lastFour?: string;
  readonly installments: number;
}

export interface Transaction {
  readonly id: string;
  /** Human readable transaction number, also sent to the payment provider. */
  readonly reference: string;
  readonly productId: string;
  readonly customerId: string;
  readonly deliveryId: string;
  readonly quantity: number;
  readonly currency: 'COP';
  readonly amounts: Amounts;
  readonly status: TransactionStatus;
  readonly statusMessage?: string;
  readonly gatewayTransactionId?: string;
  readonly paymentMethod?: PaymentMethodSummary;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finalizedAt?: string;
}

export const MAX_UNITS_PER_ORDER = 5;

export const calculateAmounts = (
  unitPriceInCents: number,
  quantity: number,
  fees: Fees,
): Amounts => {
  const productInCents = unitPriceInCents * quantity;
  return {
    productInCents,
    baseFeeInCents: fees.baseFeeInCents,
    deliveryFeeInCents: fees.deliveryFeeInCents,
    totalInCents: productInCents + fees.baseFeeInCents + fees.deliveryFeeInCents,
  };
};

export const validateQuantity = (quantity: number): Result<number, AppError> =>
  Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_UNITS_PER_ORDER
    ? ok(quantity)
    : err(AppErrors.validation(`quantity must be an integer between 1 and ${MAX_UNITS_PER_ORDER}`));

export const ensurePending = (transaction: Transaction): Result<Transaction, AppError> =>
  transaction.status === 'PENDING'
    ? ok(transaction)
    : err(AppErrors.invalidState(`transaction ${transaction.reference} is already ${transaction.status}`));

export const ensureNotCharged = (transaction: Transaction): Result<Transaction, AppError> =>
  transaction.gatewayTransactionId
    ? err(AppErrors.invalidState(`transaction ${transaction.reference} was already sent for payment`))
    : ok(transaction);

/** Builds a short, unique, readable reference such as TX-20261215-7F3A9C. */
export const buildReference = (date: Date, randomSuffix: string): string => {
  const day = date.toISOString().slice(0, 10).replace(/-/g, '');
  return `TX-${day}-${randomSuffix.toUpperCase()}`;
};
