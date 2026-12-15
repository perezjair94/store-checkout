import { AppError, AppErrors } from './errors';
import { Result, err, ok } from '../shared/result';

export interface Product {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priceInCents: number;
  readonly currency: 'COP';
  readonly stock: number;
  readonly imageUrl: string;
}

export const ensureStock = (
  product: Product,
  quantity: number,
): Result<Product, AppError> =>
  product.stock >= quantity
    ? ok(product)
    : err(AppErrors.outOfStock(product.id, product.stock, quantity));
