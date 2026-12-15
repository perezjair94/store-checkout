import { CustomerData } from '../../domain/customer';
import { Delivery, DeliveryAddress } from '../../domain/delivery';
import { AppError } from '../../domain/errors';
import { ensureStock } from '../../domain/product';
import {
  Transaction,
  buildReference,
  calculateAmounts,
  validateQuantity,
} from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import {
  CustomerRepository,
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../ports/repositories';
import { CheckoutSettings, Clock, IdGenerator } from '../ports/system';
import { attempt, required } from './helpers';

export interface CreateTransactionInput {
  readonly productId: string;
  readonly quantity: number;
  readonly customer: CustomerData;
  readonly delivery: DeliveryAddress;
}

/**
 * Step 5.1 of the checkout: registers the order as PENDING and returns the
 * transaction number. Prices are always computed here, never taken from the client.
 */
export class CreateTransaction {
  constructor(
    private readonly products: ProductRepository,
    private readonly customers: CustomerRepository,
    private readonly transactions: TransactionRepository,
    private readonly deliveries: DeliveryRepository,
    private readonly settings: CheckoutSettings,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(input: CreateTransactionInput): ResultAsync<Transaction, AppError> {
    return ResultAsync.of(validateQuantity(input.quantity))
      .andThen(() => attempt(this.products.findById(input.productId)))
      .andThen(required('Product', input.productId))
      .andThen((product) => ensureStock(product, input.quantity))
      .andThen((product) =>
        attempt(this.customers.upsertByEmail(input.customer)).map((customer) => ({
          product,
          customer,
        })),
      )
      .andThen(({ product, customer }) => {
        const now = this.clock.now();
        const timestamp = now.toISOString();
        const transaction: Transaction = {
          id: this.ids.uuid(),
          reference: buildReference(now, this.ids.shortCode()),
          productId: product.id,
          customerId: customer.id,
          deliveryId: this.ids.uuid(),
          quantity: input.quantity,
          currency: product.currency,
          amounts: calculateAmounts(product.priceInCents, input.quantity, this.settings),
          status: 'PENDING',
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        const delivery: Delivery = {
          id: transaction.deliveryId,
          transactionId: transaction.id,
          customerId: customer.id,
          productId: product.id,
          quantity: input.quantity,
          address: input.delivery,
          status: 'PENDING',
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        return attempt(this.deliveries.create(delivery)).andThen(() =>
          attempt(this.transactions.create(transaction)),
        );
      });
  }
}
