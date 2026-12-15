import { PaymentProviderConfig } from '../payment/http-payment-gateway';

export interface AppConfig {
  readonly port: number;
  readonly persistence: 'memory' | 'dynamodb';
  readonly corsOrigins: string[];
  readonly fees: { readonly baseFeeInCents: number; readonly deliveryFeeInCents: number };
  readonly dynamo: {
    readonly region: string;
    readonly endpoint?: string;
    readonly tables: {
      readonly products: string;
      readonly customers: string;
      readonly transactions: string;
      readonly deliveries: string;
    };
  };
  readonly payment: PaymentProviderConfig;
}

type Env = Record<string, string | undefined>;

const required = (env: Env, name: string): string => {
  const value = env[name]?.trim();
  if (!value) throw new Error(`missing required environment variable ${name}`);
  return value;
};

const integer = (env: Env, name: string, fallback: number): number => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a non-negative integer`);
  return value;
};

/** Reads and validates the configuration once, failing fast on startup. */
export const loadConfig = (env: Env = process.env): AppConfig => {
  const persistence = env.PERSISTENCE ?? 'dynamodb';
  if (persistence !== 'memory' && persistence !== 'dynamodb') {
    throw new Error('PERSISTENCE must be "memory" or "dynamodb"');
  }
  const prefix = env.TABLE_PREFIX ?? 'store-checkout';
  return {
    port: integer(env, 'PORT', 3000),
    persistence,
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    fees: {
      baseFeeInCents: integer(env, 'BASE_FEE_IN_CENTS', 250000),
      deliveryFeeInCents: integer(env, 'DELIVERY_FEE_IN_CENTS', 1000000),
    },
    dynamo: {
      region: env.AWS_REGION ?? 'us-east-1',
      endpoint: env.DYNAMODB_ENDPOINT || undefined,
      tables: {
        products: `${prefix}-products`,
        customers: `${prefix}-customers`,
        transactions: `${prefix}-transactions`,
        deliveries: `${prefix}-deliveries`,
      },
    },
    payment: {
      apiUrl: required(env, 'PAYMENT_API_URL').replace(/\/+$/, ''),
      publicKey: required(env, 'PAYMENT_PUBLIC_KEY'),
      privateKey: required(env, 'PAYMENT_PRIVATE_KEY'),
      integritySecret: required(env, 'PAYMENT_INTEGRITY_SECRET'),
      eventsSecret: required(env, 'PAYMENT_EVENTS_SECRET'),
      timeoutMs: integer(env, 'PAYMENT_TIMEOUT_MS', 10000),
    },
  };
};
