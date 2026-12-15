import { useAppDispatch, useAppSelector } from '../store';
import { checkoutStarted } from '../store/checkoutSlice';
import { fetchProducts } from '../store/productsSlice';
import { ProductCard } from './ProductCard';
import styles from './ProductPage.module.css';

export function ProductPage() {
  const dispatch = useAppDispatch();
  const { items, status, error } = useAppSelector((state) => state.products);

  return (
    <section className={styles.page} aria-labelledby="catalog-title">
      <header className={styles.hero}>
        <p className={styles.kicker}>New season</p>
        <h1 id="catalog-title" className={styles.title}>
          Gear for the road
        </h1>
        <p className={styles.lead}>Free returns for 30 days. Paid in one step with your VISA or Mastercard.</p>
      </header>

      {status === 'failed' && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-dark" onClick={() => dispatch(fetchProducts())}>
            Try again
          </button>
        </div>
      )}

      {(status === 'loading' || status === 'idle') && items.length === 0 && (
        <div className={styles.grid} aria-busy="true" aria-label="Loading products">
          {[0, 1, 2].map((key) => (
            <div key={key} className={styles.skeleton} />
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className={styles.grid}>
          {items.map((product, index) => (
            <ProductCard
              key={product.id}
              product={product}
              priority={index === 0}
              onBuy={(productId, quantity) => dispatch(checkoutStarted({ productId, quantity }))}
            />
          ))}
        </div>
      )}
    </section>
  );
}
