import { useEffect, useState } from 'react';
import { formatCop } from '../domain/money';
import { TransactionStatus } from '../domain/types';
import { useAppDispatch, useAppSelector } from '../store';
import { finishCheckout, loadCheckoutConfig, refreshTransaction, submitPayment } from '../store/checkoutSlice';
import styles from './StatusScreen.module.css';

export const POLL_INTERVAL_MS = 3000;
export const MAX_POLLS = 40;

const COPY: Record<TransactionStatus, { title: string; text: string; tone: string }> = {
  APPROVED: { title: 'Payment approved', text: 'Your order is confirmed and on its way.', tone: 'success' },
  DECLINED: { title: 'Payment declined', text: 'Your bank declined the payment. No money was taken.', tone: 'danger' },
  VOIDED: { title: 'Payment voided', text: 'The payment was cancelled. No money was taken.', tone: 'danger' },
  ERROR: { title: 'Payment failed', text: 'We could not process the payment. No money was taken.', tone: 'danger' },
  PENDING: { title: 'Processing payment', text: 'Your bank is confirming the payment. This can take a moment.', tone: 'pending' },
};

/** Step 4: the result of the payment. While PENDING it keeps asking the API. */
export function StatusScreen() {
  const dispatch = useAppDispatch();
  const { transaction, phase, error, config, card } = useAppSelector((state) => state.checkout);
  const product = useAppSelector((state) => state.products.items.find((item) => item.id === transaction?.productId));
  const [polls, setPolls] = useState(0);

  const charged = Boolean(transaction?.paymentMethod);
  const pending = transaction?.status === 'PENDING';
  const polling = pending && charged && polls < MAX_POLLS;

  useEffect(() => {
    if (!polling) return;
    const timer = setTimeout(() => {
      void dispatch(refreshTransaction());
      setPolls((count) => count + 1);
    }, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [polling, polls, dispatch]);

  useEffect(() => {
    if (pending && !charged && !config) void dispatch(loadCheckoutConfig());
  }, [pending, charged, config, dispatch]);

  if (!transaction) return null;

  const notSent = pending && !charged;
  const copy = notSent
    ? { title: 'Payment not completed', text: 'Your order is saved but the card was not charged yet.', tone: 'pending' }
    : COPY[transaction.status];

  return (
    <section className={styles.screen} aria-labelledby="status-title">
      <div className={`${styles.badge} ${styles[copy.tone]}`} aria-hidden="true">
        {copy.tone === 'success' && (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
        {copy.tone === 'danger' && (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M7 7l10 10M17 7L7 17" />
          </svg>
        )}
        {copy.tone === 'pending' && <span className={styles.pulse} />}
      </div>

      <h1 id="status-title" className={styles.title} aria-live="polite">
        {copy.title}
      </h1>
      <p className={styles.text}>{copy.text}</p>
      {transaction.statusMessage && transaction.status !== 'APPROVED' && (
        <p className={styles.reason}>{transaction.statusMessage}</p>
      )}

      <dl className={styles.receipt}>
        <div>
          <dt>Transaction</dt>
          <dd className={styles.mono}>{transaction.reference}</dd>
        </div>
        {product && (
          <div>
            <dt>Product</dt>
            <dd>
              {transaction.quantity} × {product.name}
            </dd>
          </div>
        )}
        <div>
          <dt>Total</dt>
          <dd>{formatCop(transaction.amounts.totalInCents)}</dd>
        </div>
        {transaction.paymentMethod?.lastFour && (
          <div>
            <dt>Card</dt>
            <dd>
              {transaction.paymentMethod.brand} •••• {transaction.paymentMethod.lastFour}
            </dd>
          </div>
        )}
      </dl>

      {error && (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      )}

      <div className={styles.actions}>
        {notSent && card && (
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={!config || phase === 'paying'}
            onClick={() => dispatch(submitPayment())}
          >
            {phase === 'paying' ? 'Processing payment…' : 'Complete payment'}
          </button>
        )}
        {pending && charged && !polling && (
          <button
            type="button"
            className="btn btn-dark btn-block"
            disabled={phase === 'refreshing'}
            onClick={() => {
              setPolls(0);
              void dispatch(refreshTransaction());
            }}
          >
            Check again
          </button>
        )}
        <button
          type="button"
          className={`btn btn-block ${pending ? 'btn-ghost' : 'btn-dark'}`}
          onClick={() => dispatch(finishCheckout())}
        >
          Back to the store
        </button>
        {pending && charged && (
          <p className={styles.hint}>You can leave: the payment keeps processing and your order is saved.</p>
        )}
      </div>
    </section>
  );
}
