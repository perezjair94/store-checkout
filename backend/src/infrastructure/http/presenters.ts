import { Customer } from '../../domain/customer';
import { Delivery } from '../../domain/delivery';
import { Transaction } from '../../domain/transaction';

/** Keeps the first character of the user part: ana@example.com -> a***@example.com */
export const maskEmail = (email: string): string => {
  const [user, domain] = email.split('@');
  return domain ? `${user.charAt(0)}***@${domain}` : '***';
};

export const maskPhone = (phone: string): string =>
  phone.length <= 4 ? '****' : `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}`;

/** Customer data leaves the API masked: an id is not proof of identity. */
export const presentCustomer = (customer: Customer) => ({
  id: customer.id,
  fullName: customer.fullName,
  email: maskEmail(customer.email),
  phoneNumber: maskPhone(customer.phoneNumber),
});

export const presentDelivery = (delivery: Delivery) => ({
  id: delivery.id,
  transactionId: delivery.transactionId,
  productId: delivery.productId,
  quantity: delivery.quantity,
  status: delivery.status,
  city: delivery.address.city,
  region: delivery.address.region,
  updatedAt: delivery.updatedAt,
});

export const presentTransaction = (transaction: Transaction) => ({
  id: transaction.id,
  reference: transaction.reference,
  status: transaction.status,
  statusMessage: transaction.statusMessage ?? null,
  productId: transaction.productId,
  customerId: transaction.customerId,
  deliveryId: transaction.deliveryId,
  quantity: transaction.quantity,
  currency: transaction.currency,
  amounts: transaction.amounts,
  paymentMethod: transaction.paymentMethod ?? null,
  createdAt: transaction.createdAt,
  updatedAt: transaction.updatedAt,
  finalizedAt: transaction.finalizedAt ?? null,
});
