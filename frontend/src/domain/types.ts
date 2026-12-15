export interface Product {
  id: string;
  name: string;
  description: string;
  priceInCents: number;
  currency: 'COP';
  stock: number;
  imageUrl: string;
}

export interface Fees {
  baseFeeInCents: number;
  deliveryFeeInCents: number;
}

export interface Acceptance {
  acceptanceToken: string;
  termsUrl: string;
  personalDataAuthToken: string;
  personalDataUrl: string;
}

export interface CheckoutConfig {
  fees: Fees;
  acceptance: Acceptance;
}

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export interface Transaction {
  id: string;
  reference: string;
  status: TransactionStatus;
  statusMessage: string | null;
  productId: string;
  deliveryId: string;
  quantity: number;
  amounts: {
    productInCents: number;
    baseFeeInCents: number;
    deliveryFeeInCents: number;
    totalInCents: number;
  };
  paymentMethod: { brand?: string; lastFour?: string; installments: number } | null;
  createdAt: string;
  finalizedAt: string | null;
}

export interface CustomerInfo {
  fullName: string;
  email: string;
  phoneNumber: string;
}

export interface DeliveryInfo {
  addressLine: string;
  city: string;
  region: string;
  postalCode: string;
  notes: string;
}

/** What survives tokenization: never the card number or the CVC. */
export interface CardSummary {
  token: string;
  brand: CardBrand;
  lastFour: string;
  holder: string;
  installments: number;
}

export type CardBrand = 'VISA' | 'MASTERCARD' | 'UNKNOWN';
