import { TransactionStatus } from '../../domain/transaction';

export interface AcceptanceTokens {
  readonly acceptanceToken: string;
  readonly termsUrl: string;
  readonly personalDataAuthToken: string;
  readonly personalDataUrl: string;
}

export interface CardPaymentRequest {
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: 'COP';
  readonly customerEmail: string;
  readonly customerFullName: string;
  readonly customerPhoneNumber: string;
  readonly cardToken: string;
  readonly installments: number;
  readonly acceptanceToken: string;
  readonly personalDataAuthToken: string;
}

export interface GatewayTransaction {
  readonly id: string;
  readonly reference: string;
  readonly status: TransactionStatus;
  readonly statusMessage?: string;
  readonly cardBrand?: string;
  readonly cardLastFour?: string;
}

/**
 * The provider answered and refused the request (bad token, invalid data...).
 * Unlike a timeout, we know for sure that no charge happened.
 */
export class PaymentRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentRejectedError';
  }
}

/** Port to the external payment provider. */
export interface PaymentGateway {
  getAcceptanceTokens(): Promise<AcceptanceTokens>;
  createCardPayment(request: CardPaymentRequest): Promise<GatewayTransaction>;
  getTransaction(gatewayTransactionId: string): Promise<GatewayTransaction>;
  /** Checks the event checksum; resolves the transaction it reports, or null if forged. */
  verifyEvent(payload: unknown): GatewayTransaction | null;
}

export const PAYMENT_GATEWAY = Symbol('PaymentGateway');
