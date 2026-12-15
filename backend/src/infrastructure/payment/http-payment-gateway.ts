import { createHash, timingSafeEqual } from 'node:crypto';
import {
  AcceptanceTokens,
  CardPaymentRequest,
  GatewayTransaction,
  PaymentGateway,
  PaymentRejectedError,
} from '../../application/ports/payment-gateway';
import { TransactionStatus } from '../../domain/transaction';

export interface PaymentProviderConfig {
  readonly apiUrl: string;
  readonly publicKey: string;
  readonly privateKey: string;
  readonly integritySecret: string;
  readonly eventsSecret: string;
  readonly timeoutMs: number;
}

type Fetch = typeof fetch;
type Json = Record<string, unknown>;

const KNOWN_STATUSES: TransactionStatus[] = ['PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR'];
const ACCEPTANCE_TTL_MS = 5 * 60 * 1000;

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

const get = (source: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Json)[key] : undefined), source);

const text = (source: unknown, path: string): string | undefined => {
  const value = get(source, path);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
};

const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Adapter for the payment provider REST API (sandbox). The card itself is
 * tokenized by the browser; this adapter only ever sees the card token.
 */
export class HttpPaymentGateway implements PaymentGateway {
  private acceptanceCache?: { tokens: AcceptanceTokens; expiresAt: number };

  constructor(
    private readonly config: PaymentProviderConfig,
    private readonly fetchFn: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async getAcceptanceTokens(): Promise<AcceptanceTokens> {
    if (this.acceptanceCache && this.acceptanceCache.expiresAt > this.now()) {
      return this.acceptanceCache.tokens;
    }
    const body = await this.request('GET', `/merchants/${this.config.publicKey}`);
    const tokens: AcceptanceTokens = {
      acceptanceToken: text(body, 'data.presigned_acceptance.acceptance_token') ?? '',
      termsUrl: text(body, 'data.presigned_acceptance.permalink') ?? '',
      personalDataAuthToken: text(body, 'data.presigned_personal_data_auth.acceptance_token') ?? '',
      personalDataUrl: text(body, 'data.presigned_personal_data_auth.permalink') ?? '',
    };
    if (!tokens.acceptanceToken) throw new Error('the provider returned no acceptance token');
    this.acceptanceCache = { tokens, expiresAt: this.now() + ACCEPTANCE_TTL_MS };
    return tokens;
  }

  async createCardPayment(request: CardPaymentRequest): Promise<GatewayTransaction> {
    const body = await this.request(
      'POST',
      '/transactions',
      {
        acceptance_token: request.acceptanceToken,
        accept_personal_auth: request.personalDataAuthToken,
        amount_in_cents: request.amountInCents,
        currency: request.currency,
        signature: this.integritySignature(request),
        customer_email: request.customerEmail,
        reference: request.reference,
        payment_method: { type: 'CARD', token: request.cardToken, installments: request.installments },
        customer_data: { full_name: request.customerFullName, phone_number: request.customerPhoneNumber },
      },
      this.config.privateKey,
    );
    return this.toGatewayTransaction(get(body, 'data'));
  }

  async getTransaction(gatewayTransactionId: string): Promise<GatewayTransaction> {
    const body = await this.request('GET', `/transactions/${encodeURIComponent(gatewayTransactionId)}`);
    return this.toGatewayTransaction(get(body, 'data'));
  }

  /**
   * Events carry a checksum: SHA-256 of the values listed in
   * signature.properties, then the timestamp, then the events secret.
   */
  verifyEvent(payload: unknown): GatewayTransaction | null {
    const properties = get(payload, 'signature.properties');
    const checksum = text(payload, 'signature.checksum');
    const timestamp = text(payload, 'timestamp');
    const transaction = get(payload, 'data.transaction');
    if (!Array.isArray(properties) || !checksum || !timestamp || !transaction) return null;

    const values = properties.map((property) => text(get(payload, 'data'), String(property)) ?? '');
    const expected = sha256(values.join('') + timestamp + this.config.eventsSecret);
    return safeEqual(expected, checksum.toLowerCase()) ? this.toGatewayTransaction(transaction) : null;
  }

  private integritySignature(request: CardPaymentRequest): string {
    return sha256(`${request.reference}${request.amountInCents}${request.currency}${this.config.integritySecret}`);
  }

  private toGatewayTransaction(data: unknown): GatewayTransaction {
    const status = text(data, 'status') as TransactionStatus | undefined;
    return {
      id: text(data, 'id') ?? '',
      reference: text(data, 'reference') ?? '',
      status: status && KNOWN_STATUSES.includes(status) ? status : 'PENDING',
      statusMessage: text(data, 'status_message'),
      cardBrand: text(data, 'payment_method.extra.brand'),
      cardLastFour: text(data, 'payment_method.extra.last_four'),
    };
  }

  private async request(method: 'GET' | 'POST', path: string, payload?: Json, bearer?: string): Promise<unknown> {
    const response = await this.fetchFn(`${this.config.apiUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    const body: unknown = await response.json().catch(() => ({}));
    if (response.ok) return body;
    if (response.status >= 400 && response.status < 500) {
      throw new PaymentRejectedError(this.describeError(body, response.status));
    }
    throw new Error(`payment provider answered ${response.status}`);
  }

  /** Flattens the provider validation errors into one readable message. */
  private describeError(body: unknown, status: number): string {
    const messages = get(body, 'error.messages');
    if (messages && typeof messages === 'object') {
      const details = Object.entries(messages as Json).map(
        ([field, reasons]) => `${field}: ${Array.isArray(reasons) ? reasons.join(', ') : String(reasons)}`,
      );
      if (details.length) return details.join('; ');
    }
    return text(body, 'error.reason') ?? text(body, 'error.type') ?? `request refused (${status})`;
  }
}
