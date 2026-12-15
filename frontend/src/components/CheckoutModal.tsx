import { FormEvent, useCallback, useRef, useState } from 'react';
import { detectBrand, digitsOnly, formatCardNumber, formatExpiry } from '../domain/card';
import {
  COLOMBIA_REGIONS,
  CardForm,
  Errors,
  hasErrors,
  validateCard,
  validateCustomer,
  validateDelivery,
} from '../domain/forms';
import { formatCop } from '../domain/money';
import { CustomerInfo, DeliveryInfo } from '../domain/types';
import { useAppDispatch, useAppSelector } from '../store';
import { detailsClosed, draftChanged, submitDetails } from '../store/checkoutSlice';
import { BrandLogo } from './BrandLogo';
import { CardPreview } from './CardPreview';
import styles from './CheckoutModal.module.css';
import { Field } from './Field';
import fieldStyles from './Field.module.css';
import { useOverlay } from './useOverlay';

const INSTALLMENTS = [1, 2, 3, 6, 12, 24, 36];

type AllErrors = Errors<CardForm> & Errors<CustomerInfo> & Errors<DeliveryInfo>;

/** Step 2: card data plus contact and delivery data, validated before tokenizing. */
export function CheckoutModal() {
  const dispatch = useAppDispatch();
  const { customer, delivery, phase, error, productId, quantity } = useAppSelector((state) => state.checkout);
  const product = useAppSelector((state) => state.products.items.find((item) => item.id === productId));

  // Card data lives only in this component: it is never put in the store.
  const [card, setCard] = useState<CardForm>({ number: '', holder: '', expiry: '', cvc: '', installments: 1 });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => dispatch(detailsClosed()), [dispatch]);
  useOverlay(dialogRef, close);

  const errors: AllErrors = {
    ...validateCard(card),
    ...validateCustomer(customer),
    ...validateDelivery(delivery),
  };
  const show = (name: keyof AllErrors) => (submitted || touched[name] ? errors[name] : undefined);
  const blur = (name: string) => () => setTouched((current) => ({ ...current, [name]: true }));

  const setCustomer = (patch: Partial<CustomerInfo>) =>
    dispatch(draftChanged({ customer: { ...customer, ...patch }, delivery }));
  const setDelivery = (patch: Partial<DeliveryInfo>) =>
    dispatch(draftChanged({ customer, delivery: { ...delivery, ...patch } }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (hasErrors(errors)) return;
    void dispatch(
      submitDetails({
        card,
        customer: { ...customer, fullName: customer.fullName.trim(), email: customer.email.trim() },
        delivery: { ...delivery, addressLine: delivery.addressLine.trim(), city: delivery.city.trim() },
      }),
    );
  };

  const busy = phase === 'tokenizing';
  const brand = detectBrand(card.number);

  return (
    <div className={styles.overlay} onClick={(event) => event.target === event.currentTarget && close()}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <header className={styles.header}>
          <div>
            <h2 id="checkout-title">Payment details</h2>
            {product && (
              <p className={styles.subtitle}>
                {quantity} × {product.name} · {formatCop(product.priceInCents * quantity)}
              </p>
            )}
          </div>
          <button type="button" className={styles.close} aria-label="Close" onClick={close}>
            ×
          </button>
        </header>

        <form className={styles.form} onSubmit={onSubmit} noValidate>
          <section className={styles.section} aria-labelledby="card-section">
            <h3 id="card-section">Credit card</h3>
            <CardPreview number={card.number} holder={card.holder} expiry={card.expiry} />
            <Field
              id="card-number"
              label="Card number"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="4242 4242 4242 4242"
              value={card.number}
              onChange={(event) => setCard({ ...card, number: formatCardNumber(event.target.value) })}
              onBlur={blur('number')}
              error={show('number')}
              adornment={brand !== 'UNKNOWN' ? <BrandLogo brand={brand} /> : undefined}
            />
            <Field
              id="card-holder"
              label="Name on card"
              autoComplete="cc-name"
              placeholder="ANA GOMEZ"
              value={card.holder}
              onChange={(event) => setCard({ ...card, holder: event.target.value.toUpperCase() })}
              onBlur={blur('holder')}
              error={show('holder')}
            />
            <div className={styles.row}>
              <Field
                id="card-expiry"
                label="Expiry"
                inputMode="numeric"
                autoComplete="cc-exp"
                placeholder="MM/YY"
                value={card.expiry}
                onChange={(event) => setCard({ ...card, expiry: formatExpiry(event.target.value) })}
                onBlur={blur('expiry')}
                error={show('expiry')}
              />
              <Field
                id="card-cvc"
                label="CVC"
                inputMode="numeric"
                autoComplete="cc-csc"
                placeholder="123"
                type="password"
                maxLength={4}
                value={card.cvc}
                onChange={(event) => setCard({ ...card, cvc: digitsOnly(event.target.value).slice(0, 4) })}
                onBlur={blur('cvc')}
                error={show('cvc')}
              />
            </div>
            <div className={fieldStyles.field}>
              <label htmlFor="card-installments">Installments</label>
              <select
                id="card-installments"
                value={card.installments}
                onChange={(event) => setCard({ ...card, installments: Number(event.target.value) })}
              >
                {INSTALLMENTS.map((count) => (
                  <option key={count} value={count}>
                    {count === 1 ? '1 (single payment)' : `${count} installments`}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="delivery-section">
            <h3 id="delivery-section">Contact and delivery</h3>
            <Field
              id="full-name"
              label="Full name"
              autoComplete="name"
              value={customer.fullName}
              onChange={(event) => setCustomer({ fullName: event.target.value })}
              onBlur={blur('fullName')}
              error={show('fullName')}
            />
            <div className={styles.row}>
              <Field
                id="email"
                label="Email"
                type="email"
                autoComplete="email"
                value={customer.email}
                onChange={(event) => setCustomer({ email: event.target.value })}
                onBlur={blur('email')}
                error={show('email')}
              />
              <Field
                id="phone"
                label="Mobile phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={customer.phoneNumber}
                onChange={(event) => setCustomer({ phoneNumber: event.target.value })}
                onBlur={blur('phoneNumber')}
                error={show('phoneNumber')}
              />
            </div>
            <Field
              id="address"
              label="Address"
              autoComplete="street-address"
              placeholder="Calle 10 # 43-12, Apto 501"
              value={delivery.addressLine}
              onChange={(event) => setDelivery({ addressLine: event.target.value })}
              onBlur={blur('addressLine')}
              error={show('addressLine')}
            />
            <div className={styles.row}>
              <Field
                id="city"
                label="City"
                autoComplete="address-level2"
                value={delivery.city}
                onChange={(event) => setDelivery({ city: event.target.value })}
                onBlur={blur('city')}
                error={show('city')}
              />
              <div className={fieldStyles.field}>
                <label htmlFor="region">Department</label>
                <select
                  id="region"
                  value={delivery.region}
                  aria-invalid={Boolean(show('region'))}
                  onChange={(event) => setDelivery({ region: event.target.value })}
                  onBlur={blur('region')}
                >
                  <option value="">Choose…</option>
                  {COLOMBIA_REGIONS.map((region) => (
                    <option key={region}>{region}</option>
                  ))}
                </select>
                {show('region') && <p className={fieldStyles.error}>{show('region')}</p>}
              </div>
            </div>
            <div className={styles.row}>
              <Field
                id="postal-code"
                label="Postal code (optional)"
                inputMode="numeric"
                autoComplete="postal-code"
                value={delivery.postalCode}
                onChange={(event) => setDelivery({ postalCode: digitsOnly(event.target.value).slice(0, 10) })}
                onBlur={blur('postalCode')}
                error={show('postalCode')}
              />
              <Field
                id="notes"
                label="Delivery notes (optional)"
                maxLength={200}
                value={delivery.notes}
                onChange={(event) => setDelivery({ notes: event.target.value })}
                error={show('notes')}
              />
            </div>
          </section>

          {error && (
            <p className={styles.alert} role="alert">
              {error}
            </p>
          )}

          <footer className={styles.footer}>
            <button type="submit" className="btn btn-dark btn-block" disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy ? 'Securing your card…' : 'Continue to summary'}
            </button>
            <p className={styles.secure}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              Your card goes straight to the payment provider; we only keep a token.
            </p>
          </footer>
        </form>
      </div>
    </div>
  );
}
