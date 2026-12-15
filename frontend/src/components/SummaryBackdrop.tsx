import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCop } from '../domain/money';
import { useAppDispatch, useAppSelector } from '../store';
import { detailsReopened, loadCheckoutConfig, submitPayment } from '../store/checkoutSlice';
import { BrandLogo } from './BrandLogo';
import styles from './SummaryBackdrop.module.css';
import { useOverlay } from './useOverlay';

/**
 * Step 3, as a Material "backdrop": the back layer keeps the order context
 * visible while the front layer slides up with the amounts and the pay button.
 */
export function SummaryBackdrop() {
  const dispatch = useAppDispatch();
  const { productId, quantity, card, customer, delivery, config, phase, error, transaction } = useAppSelector(
    (state) => state.checkout,
  );
  const product = useAppSelector((state) => state.products.items.find((item) => item.id === productId));
  const [accepted, setAccepted] = useState(false);
  const frontRef = useRef<HTMLDivElement>(null);
  const edit = useCallback(() => dispatch(detailsReopened()), [dispatch]);
  useOverlay(frontRef, edit);

  useEffect(() => {
    if (!config) void dispatch(loadCheckoutConfig());
  }, [config, dispatch]);

  if (!product || !card) return null;

  const productAmount = product.priceInCents * quantity;
  const fees = config?.fees;
  const total = fees ? productAmount + fees.baseFeeInCents + fees.deliveryFeeInCents : null;
  const paying = phase === 'paying';
  const canPay = Boolean(config && accepted && !paying);

  return (
    <div className={styles.backdrop}>
      <div className={styles.backLayer} aria-hidden="true">
        <img src={product.imageUrl} alt="" width={96} height={96} />
        <div>
          <p className={styles.backTitle}>{product.name}</p>
          <p className={styles.backMeta}>
            {quantity} {quantity === 1 ? 'unit' : 'units'} · ships to {delivery.city}
          </p>
        </div>
      </div>

      <div ref={frontRef} className={styles.frontLayer} role="dialog" aria-modal="true" aria-labelledby="summary-title">
        <span className={styles.handle} aria-hidden="true" />
        <h2 id="summary-title" className={styles.title}>
          Order summary
        </h2>

        <dl className={styles.lines}>
          <div>
            <dt>
              Product ({quantity} × {formatCop(product.priceInCents)})
            </dt>
            <dd>{formatCop(productAmount)}</dd>
          </div>
          <div>
            <dt>Base fee</dt>
            <dd>{fees ? formatCop(fees.baseFeeInCents) : '…'}</dd>
          </div>
          <div>
            <dt>Delivery fee</dt>
            <dd>{fees ? formatCop(fees.deliveryFeeInCents) : '…'}</dd>
          </div>
          <div className={styles.total}>
            <dt>Total</dt>
            <dd data-testid="summary-total">{total === null ? '…' : formatCop(total)}</dd>
          </div>
        </dl>

        <div className={styles.details}>
          <div className={styles.detail}>
            <BrandLogo brand={card.brand} className={styles.brand} />
            <span>
              •••• {card.lastFour}
              {card.installments > 1 ? ` · ${card.installments} installments` : ''}
            </span>
          </div>
          <div className={styles.detail}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
              <circle cx="12" cy="9.5" r="2.5" />
            </svg>
            <span>
              {customer.fullName}, {delivery.addressLine}, {delivery.city} ({delivery.region})
            </span>
          </div>
        </div>

        <label className={styles.terms}>
          <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
          <span>
            I accept the{' '}
            <a href={config?.acceptance.termsUrl} target="_blank" rel="noopener noreferrer">
              terms and conditions
            </a>{' '}
            and the{' '}
            <a href={config?.acceptance.personalDataUrl} target="_blank" rel="noopener noreferrer">
              personal data policy
            </a>{' '}
            of the payment provider.
          </span>
        </label>

        {error && (
          <p className={styles.alert} role="alert">
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" className="btn btn-primary btn-block" disabled={!canPay} onClick={() => dispatch(submitPayment())}>
            {paying && <span className="spinner" aria-hidden="true" />}
            {paying ? 'Processing payment…' : `Pay ${total === null ? '' : formatCop(total)}`}
          </button>
          {!transaction && (
            <button type="button" className="btn btn-ghost btn-block" disabled={paying} onClick={edit}>
              Edit details
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
