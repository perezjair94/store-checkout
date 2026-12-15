import { CardBrand } from '../domain/types';

interface Props {
  brand: CardBrand;
  className?: string;
}

/** Inline SVG logos: no extra requests, crisp at any size. */
export function BrandLogo({ brand, className }: Props) {
  if (brand === 'VISA') {
    return (
      <svg className={className} viewBox="0 0 48 16" role="img" aria-label="VISA">
        <text x="0" y="14" fontFamily="Arial Black, Arial, sans-serif" fontStyle="italic" fontWeight="900" fontSize="16" fill="currentColor">
          VISA
        </text>
      </svg>
    );
  }
  if (brand === 'MASTERCARD') {
    return (
      <svg className={className} viewBox="0 0 40 24" role="img" aria-label="Mastercard">
        <circle cx="14" cy="12" r="11" fill="#eb001b" />
        <circle cx="26" cy="12" r="11" fill="#f79e1b" />
        <path d="M20 3.3a11 11 0 0 1 0 17.4 11 11 0 0 1 0-17.4z" fill="#ff5f00" />
      </svg>
    );
  }
  return null;
}
