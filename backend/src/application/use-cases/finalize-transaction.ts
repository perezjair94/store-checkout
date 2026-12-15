import { deliveryStatusFor } from '../../domain/delivery';
import { AppError } from '../../domain/errors';
import { Transaction, isFinal } from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import { GatewayTransaction } from '../ports/payment-gateway';
import {
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../ports/repositories';
import { Clock } from '../ports/system';
import { attempt, required } from './helpers';

/**
 * Step 5.3 of the checkout: once the provider settles the payment, record the
 * result, assign (or cancel) the delivery and take the units from stock.
 *
 * Several paths can report the same result (the pay call, a status poll, a
 * webhook). Only the first one to flip the PENDING record runs the side effects.
 */
export class FinalizeTransaction {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly products: ProductRepository,
    private readonly deliveries: DeliveryRepository,
    private readonly clock: Clock,
  ) {}

  execute(
    transaction: Transaction,
    result: GatewayTransaction,
  ): ResultAsync<Transaction, AppError> {
    if (!isFinal(result.status) || transaction.status !== 'PENDING') {
      return ResultAsync.okAsync(transaction);
    }

    const timestamp = this.clock.now().toISOString();
    const finalized: Transaction = {
      ...transaction,
      status: result.status,
      statusMessage: result.statusMessage,
      gatewayTransactionId: transaction.gatewayTransactionId ?? (result.id || undefined),
      paymentMethod: {
        type: 'CARD',
        installments: transaction.paymentMethod?.installments ?? 1,
        brand: result.cardBrand ?? transaction.paymentMethod?.brand,
        lastFour: result.cardLastFour ?? transaction.paymentMethod?.lastFour,
      },
      updatedAt: timestamp,
      finalizedAt: timestamp,
    };

    return attempt(this.transactions.finalizeIfPending(finalized)).andThen((won) =>
      won ? this.applySideEffects(finalized, timestamp) : this.reload(transaction.id),
    );
  }

  private applySideEffects(
    transaction: Transaction,
    timestamp: string,
  ): ResultAsync<Transaction, AppError> {
    const takeStock =
      transaction.status === 'APPROVED'
        ? this.products.decrementStock(transaction.productId, transaction.quantity)
        : Promise.resolve(false);

    return attempt(takeStock)
      .andThen((stockAssigned) =>
        attempt(
          this.deliveries.updateStatus(
            transaction.deliveryId,
            deliveryStatusFor(transaction.status, stockAssigned),
            timestamp,
          ),
        ),
      )
      .map(() => transaction);
  }

  private reload(id: string): ResultAsync<Transaction, AppError> {
    return attempt(this.transactions.findById(id)).andThen(required('Transaction', id));
  }
}
