import { useState } from 'react';
import { formatCop } from '../domain/money';
import { Product } from '../domain/types';
import styles from './ProductCard.module.css';

const MAX_PER_ORDER = 5;
const LOW_STOCK = 3;

interface Props {
  product: Product;
  priority?: boolean;
  onBuy: (productId: string, quantity: number) => void;
}

const stockLabel = (stock: number): string => {
  if (stock === 0) return 'Sold out';
  if (stock <= LOW_STOCK) return `Only ${stock} left`;
  return `${stock} in stock`;
};

export function ProductCard({ product, priority = false, onBuy }: Props) {
  const [quantity, setQuantity] = useState(1);
  const soldOut = product.stock === 0;
  const max = Math.min(MAX_PER_ORDER, product.stock);
  const chosen = Math.min(quantity, Math.max(max, 1));
  const stockTone = soldOut ? styles.out : product.stock <= LOW_STOCK ? styles.low : styles.ok;

  return (
    <article className={styles.card} aria-labelledby={`${product.id}-name`}>
      <div className={styles.media}>
        <img
          src={product.imageUrl}
          alt={product.name}
          width={800}
          height={800}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
        />
        <span className={`${styles.stock} ${stockTone}`} data-testid={`stock-${product.id}`}>
          {stockLabel(product.stock)}
        </span>
      </div>

      <div className={styles.body}>
        <h2 id={`${product.id}-name`} className={styles.name}>
          {product.name}
        </h2>
        <p className={styles.description}>{product.description}</p>

        <div className={styles.row}>
          <p className={styles.price}>{formatCop(product.priceInCents)}</p>
          <div className={styles.stepper} role="group" aria-label={`Quantity of ${product.name}`}>
            <button
              type="button"
              aria-label="Decrease quantity"
              disabled={soldOut || chosen <= 1}
              onClick={() => setQuantity(chosen - 1)}
            >
              −
            </button>
            <output aria-live="polite">{soldOut ? 0 : chosen}</output>
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={soldOut || chosen >= max}
              onClick={() => setQuantity(chosen + 1)}
            >
              +
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={soldOut}
          onClick={() => onBuy(product.id, chosen)}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M2 10h20" />
          </svg>
          {soldOut ? 'Sold out' : 'Pay with credit card'}
        </button>
      </div>
    </article>
  );
}
