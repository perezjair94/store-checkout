import { Product } from '../../../domain/product';

/** Dummy catalog loaded into the database. There is no endpoint to create products. */
export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prd-aurora-headphones',
    name: 'Aurora Wireless Headphones',
    description:
      'Over-ear headphones with active noise cancelling, 40 hours of battery and a foldable aluminium frame.',
    priceInCents: 34990000,
    currency: 'COP',
    stock: 12,
    imageUrl: '/products/headphones.webp',
  },
  {
    id: 'prd-pulse-smartwatch',
    name: 'Pulse Smartwatch',
    description:
      'AMOLED display, heart-rate and sleep tracking, GPS and 7 days of battery in a 38 g case.',
    priceInCents: 52900000,
    currency: 'COP',
    stock: 8,
    imageUrl: '/products/smartwatch.webp',
  },
  {
    id: 'prd-nomad-backpack',
    name: 'Nomad Travel Backpack',
    description:
      'Water-resistant 28 L backpack with a padded 16" laptop sleeve and a hidden passport pocket.',
    priceInCents: 18990000,
    currency: 'COP',
    stock: 20,
    imageUrl: '/products/backpack.webp',
  },
  {
    id: 'prd-origin-coffee-kit',
    name: 'Origin Coffee Tasting Kit',
    description:
      'Two double-wall ceramic cups and three 250 g bags of Colombian specialty coffee from Huila, Nariño and Cauca.',
    priceInCents: 14500000,
    currency: 'COP',
    stock: 3,
    imageUrl: '/products/coffee.webp',
  },
];
