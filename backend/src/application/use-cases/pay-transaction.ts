import { AppError, AppErrors } from '../../domain/errors';
import { Transaction, ensureNotCharged, ensurePending } from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import {
  GatewayTransaction,
  PaymentGateway,
  PaymentRejectedError,
} from '../ports/payment-gateway';
import { CustomerRepository, TransactionRepository } from '../ports/repositories';
import { Clock } from '../ports/system';
import { FinalizeTransaction } from './finalize-transaction';
import { attempt, required } from './helpers';

export interface PayTransactionInput {
  readonly transactionId: string;
  /** Card token created in the browser; the card number never reaches this API. */
  readonly cardToken: string;
  readonly installments: number;
  readonly acceptanceToken: string;
  readonly personalDataAuthToken: string;
}

/** Step 5.2 of the checkout: charge the card for a PENDING transaction. */
export class PayTransaction {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly customers: CustomerRepository,
    private readonly gateway: PaymentGateway,
    private readonly finalize: FinalizeTransaction,
    private readonly clock: Clock,
  ) {}

  execute(input: PayTransactionInput): ResultAsync<Transaction, AppError> {
    return attempt(this.transactions.findById(input.transactionId))
      .andThen(required('Transaction', input.transactionId))
      .andThen(ensurePending)
      .andThen(ensureNotCharged)
      .andThen((transaction) =>
        attempt(this.customers.findById(transaction.customerId))
          .andThen(required('Customer', transaction.customerId))
          .map((customer) => ({ transaction, customer })),
      )
      .andThen(({ transaction, customer }) =>
        this.charge(transaction, {
          reference: transaction.reference,
          amountInCents: transaction.amounts.totalInCents,
          currency: transaction.currency,
          customerEmail: customer.email,
          customerFullName: customer.fullName,
          customerPhoneNumber: customer.phoneNumber,
          cardToken: input.cardToken,
          installments: input.installments,
          acceptanceToken: input.acceptanceToken,
          personalDataAuthToken: input.personalDataAuthToken,
        }).andThen((result) => this.recordCharge(transaction, result, input.installments)),
      );
  }

  /**
   * A refused request is a final ERROR result: we know nothing was charged.
   * Any other failure (timeout, 5xx) leaves the transaction PENDING so it is
   * never marked as failed while the charge might have happened.
   */
  private charge(
    transaction: Transaction,
    request: Parameters<PaymentGateway['createCardPayment']>[0],
  ): ResultAsync<GatewayTransaction, AppError> {
    return ResultAsync.fromPromise(this.gateway.createCardPayment(request), (cause) => cause).orElse(
      (cause) =>
        cause instanceof PaymentRejectedError
          ? ResultAsync.okAsync<GatewayTransaction, AppError>({
              id: '',
              reference: transaction.reference,
              status: 'ERROR',
              statusMessage: cause.message,
            })
          : ResultAsync.errAsync<GatewayTransaction, AppError>(
              AppErrors.paymentGateway('the payment provider is not available, try again'),
            ),
    );
  }

  private recordCharge(
    transaction: Transaction,
    result: GatewayTransaction,
    installments: number,
  ): ResultAsync<Transaction, AppError> {
    const charged: Transaction = {
      ...transaction,
      gatewayTransactionId: result.id || undefined,
      paymentMethod: {
        type: 'CARD',
        installments,
        brand: result.cardBrand,
        lastFour: result.cardLastFour,
      },
      updatedAt: this.clock.now().toISOString(),
    };
    return attempt(this.transactions.update(charged)).andThen((saved) =>
      this.finalize.execute(saved, result),
    );
  }
}
