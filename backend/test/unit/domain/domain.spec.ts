import { normalizeEmail } from '../../../src/domain/customer';
import { deliveryStatusFor } from '../../../src/domain/delivery';
import { AppErrors } from '../../../src/domain/errors';
import { ensureStock } from '../../../src/domain/product';
import {
  MAX_UNITS_PER_ORDER,
  buildReference,
  calculateAmounts,
  ensureNotCharged,
  ensurePending,
  isFinal,
  validateQuantity,
} from '../../../src/domain/transaction';
import { aProduct } from '../../support/fakes';

const pendingTx = {
  id: 'tx-1',
  reference: 'TX-1',
  productId: 'prd-1',
  customerId: 'c-1',
  deliveryId: 'd-1',
  quantity: 1,
  currency: 'COP' as const,
  amounts: { productInCents: 1, baseFeeInCents: 0, deliveryFeeInCents: 0, totalInCents: 1 },
  status: 'PENDING' as const,
  createdAt: '',
  updatedAt: '',
};

describe('transaction rules', () => {
  it('adds the base fee and the delivery fee to the product amount', () => {
    expect(calculateAmounts(1000, 3, { baseFeeInCents: 50, deliveryFeeInCents: 200 })).toEqual({
      productInCents: 3000,
      baseFeeInCents: 50,
      deliveryFeeInCents: 200,
      totalInCents: 3250,
    });
  });

  it.each([1, MAX_UNITS_PER_ORDER])('accepts %i units', (quantity) => {
    expect(validateQuantity(quantity).ok).toBe(true);
  });

  it.each([0, -1, 1.5, MAX_UNITS_PER_ORDER + 1, Number.NaN])('rejects %p units', (quantity) => {
    const result = validateQuantity(quantity);
    expect(result.ok).toBe(false);
  });

  it('knows which statuses are final', () => {
    expect(isFinal('PENDING')).toBe(false);
    expect(['APPROVED', 'DECLINED', 'VOIDED', 'ERROR'].every((s) => isFinal(s as never))).toBe(true);
  });

  it('only lets PENDING transactions be paid, and only once', () => {
    expect(ensurePending(pendingTx).ok).toBe(true);
    expect(ensurePending({ ...pendingTx, status: 'APPROVED' })).toEqual({
      ok: false,
      error: AppErrors.invalidState('transaction TX-1 is already APPROVED'),
    });
    expect(ensureNotCharged(pendingTx).ok).toBe(true);
    expect(ensureNotCharged({ ...pendingTx, gatewayTransactionId: 'gw' }).ok).toBe(false);
  });

  it('builds a readable reference from the date', () => {
    expect(buildReference(new Date('2026-12-15T23:00:00Z'), 'ab12cd')).toBe('TX-20261215-AB12CD');
  });
});

describe('product rules', () => {
  it('checks that enough units are in stock', () => {
    const product = aProduct({ stock: 2 });
    expect(ensureStock(product, 2)).toEqual({ ok: true, value: product });
    expect(ensureStock(product, 3)).toEqual({
      ok: false,
      error: { kind: 'OUT_OF_STOCK', productId: 'prd-1', available: 2, requested: 3 },
    });
  });
});

describe('delivery rules', () => {
  it('assigns, backorders or cancels depending on the payment', () => {
    expect(deliveryStatusFor('APPROVED', true)).toBe('ASSIGNED');
    expect(deliveryStatusFor('APPROVED', false)).toBe('BACKORDER');
    expect(deliveryStatusFor('DECLINED', false)).toBe('CANCELLED');
    expect(deliveryStatusFor('ERROR', false)).toBe('CANCELLED');
  });
});

describe('customer rules and errors', () => {
  it('normalizes emails', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com');
  });

  it('describes infrastructure causes', () => {
    expect(AppErrors.infrastructure(new Error('timeout')).kind).toBe('INFRASTRUCTURE');
    expect(AppErrors.infrastructure('raw')).toEqual({ kind: 'INFRASTRUCTURE', message: 'raw' });
    expect(AppErrors.unauthorized('x').kind).toBe('UNAUTHORIZED');
    expect(AppErrors.paymentGateway('x').kind).toBe('PAYMENT_GATEWAY');
  });
});
