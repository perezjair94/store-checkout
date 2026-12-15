import { AppError } from '../../domain/errors';
import { Product } from '../../domain/product';
import { ResultAsync } from '../../shared/result';
import { ProductRepository } from '../ports/repositories';
import { attempt, required } from './helpers';

export class ListProducts {
  constructor(private readonly products: ProductRepository) {}

  execute(): ResultAsync<Product[], AppError> {
    return attempt(this.products.findAll()).map((products) =>
      [...products].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }
}

export class GetProduct {
  constructor(private readonly products: ProductRepository) {}

  execute(id: string): ResultAsync<Product, AppError> {
    return attempt(this.products.findById(id)).andThen(required('Product', id));
  }
}
