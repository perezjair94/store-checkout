import styles from './Header.module.css';

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a className={styles.brand} href="/" aria-label="Andes Store, home">
          <svg aria-hidden="true" viewBox="0 0 32 32" width="30" height="30">
            <rect width="32" height="32" rx="8" fill="#14161f" />
            <path d="M6 23 13.5 9l4.5 8.4L20.5 13 26 23z" fill="#ff5a36" />
          </svg>
          <span>Andes Store</span>
        </a>
        <span className={styles.secure}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          Secure checkout
        </span>
      </div>
    </header>
  );
}
