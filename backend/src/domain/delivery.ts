import { TransactionStatus } from './transaction';

/**
 * PENDING    waiting for the payment result
 * ASSIGNED   paid and a unit was taken from stock for this customer
 * BACKORDER  paid, but the last unit was sold meanwhile; needs manual follow-up
 * CANCELLED  the payment did not go through
 */
export type DeliveryStatus = 'PENDING' | 'ASSIGNED' | 'BACKORDER' | 'CANCELLED';

export interface DeliveryAddress {
  readonly recipientName: string;
  readonly phoneNumber: string;
  readonly addressLine: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode?: string;
  readonly notes?: string;
}

export interface Delivery {
  readonly id: string;
  readonly transactionId: string;
  readonly customerId: string;
  readonly productId: string;
  readonly quantity: number;
  readonly address: DeliveryAddress;
  readonly status: DeliveryStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const deliveryStatusFor = (
  paymentStatus: TransactionStatus,
  stockAssigned: boolean,
): DeliveryStatus => {
  if (paymentStatus !== 'APPROVED') return 'CANCELLED';
  return stockAssigned ? 'ASSIGNED' : 'BACKORDER';
};
