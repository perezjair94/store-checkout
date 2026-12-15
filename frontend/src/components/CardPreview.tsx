import { detectBrand, previewCardNumber } from '../domain/card';
import { BrandLogo } from './BrandLogo';
import styles from './CardPreview.module.css';

interface Props {
  number: string;
  holder: string;
  expiry: string;
}

/** Live picture of the card being typed; the colour follows the detected brand. */
export function CardPreview({ number, holder, expiry }: Props) {
  const brand = detectBrand(number);
  return (
    <div className={`${styles.card} ${styles[brand.toLowerCase()]}`} aria-hidden="true" data-brand={brand}>
      <div className={styles.top}>
        <span className={styles.chip} />
        <BrandLogo brand={brand} className={styles.logo} />
      </div>
      <p className={styles.number}>{previewCardNumber(number)}</p>
      <div className={styles.bottom}>
        <span className={styles.holder}>{holder.trim() || 'CARD HOLDER'}</span>
        <span className={styles.expiry}>{expiry || 'MM/YY'}</span>
      </div>
    </div>
  );
}
