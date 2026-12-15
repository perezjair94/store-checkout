import { AppError } from '../../domain/errors';
import { Transaction } from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import { PaymentGateway } from '../ports/payment-gateway';
import { TransactionRepository } from '../ports/repositories';
import { FinalizeTransaction } from './finalize-transaction';
import { attempt, required } from './helpers';

/**
 * Reads a transaction. While it is PENDING and was sent to the provider, asks
 * the provider for news first, so a refreshed page always converges to the
 * final result even if the webhook never arrives.
 */
export class SyncTransaction {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly gateway: PaymentGateway,
    private readonly finalize: FinalizeTransaction,
  ) {}

  execute(id: string): ResultAsync<Transaction, AppError> {
    return attempt(this.transactions.findById(id))
      .andThen(required('Transaction', id))
      .andThen((transaction) => {
        const gatewayId = transaction.gatewayTransactionId;
        if (transaction.status !== 'PENDING' || !gatewayId) {
          return ResultAsync.okAsync<Transaction, AppError>(transaction);
        }
        return attempt(this.gateway.getTransaction(gatewayId))
          .andThen((result) => this.finalize.execute(transaction, result))
          // The provider being down must not break reads: show what we have.
          .orElse(() => ResultAsync.okAsync<Transaction, AppError>(transaction));
      });
  }
}
