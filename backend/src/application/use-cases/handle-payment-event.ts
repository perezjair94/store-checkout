import { AppError, AppErrors } from '../../domain/errors';
import { Transaction } from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import { PaymentGateway } from '../ports/payment-gateway';
import { TransactionRepository } from '../ports/repositories';
import { FinalizeTransaction } from './finalize-transaction';
import { attempt, required } from './helpers';

/** Webhook from the payment provider reporting a transaction status change. */
export class HandlePaymentEvent {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly gateway: PaymentGateway,
    private readonly finalize: FinalizeTransaction,
  ) {}

  execute(payload: unknown): ResultAsync<Transaction, AppError> {
    const event = this.gateway.verifyEvent(payload);
    if (!event) {
      return ResultAsync.errAsync(AppErrors.unauthorized('invalid event signature'));
    }
    return attempt(this.transactions.findByReference(event.reference))
      .andThen(required('Transaction', event.reference))
      .andThen((transaction) => this.finalize.execute(transaction, event));
  }
}
