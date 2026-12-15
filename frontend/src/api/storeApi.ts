import { config } from '../runtime-config';
import { CheckoutConfig, CustomerInfo, DeliveryInfo, Product, Transaction } from '../domain/types';
import { requestJson } from './http';

export interface CreateTransactionRequest {
  productId: string;
  quantity: number;
  customer: CustomerInfo;
  delivery: Pick<DeliveryInfo, 'addressLine' | 'city' | 'region'> &
    Partial<Pick<DeliveryInfo, 'postalCode' | 'notes'>> & { recipientName: string; phoneNumber: string };
}

export interface PayTransactionRequest {
  cardToken: string;
  installments: number;
  acceptanceToken: string;
  personalDataAuthToken: string;
}

const url = (path: string) => `${config.apiUrl}${path}`;
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** Client for our own backend API. */
export const storeApi = {
  getProducts: () => requestJson<Product[]>(url('/products')),
  getCheckoutConfig: () => requestJson<CheckoutConfig>(url('/checkout/config')),
  createTransaction: (body: CreateTransactionRequest) => requestJson<Transaction>(url('/transactions'), post(body)),
  payTransaction: (id: string, body: PayTransactionRequest) =>
    requestJson<Transaction>(url(`/transactions/${encodeURIComponent(id)}/payments`), post(body)),
  getTransaction: (id: string) => requestJson<Transaction>(url(`/transactions/${encodeURIComponent(id)}`)),
};
