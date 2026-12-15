import { AppError, AppErrors } from '../../domain/errors';
import { Fees } from '../../domain/transaction';
import { ResultAsync } from '../../shared/result';
import { AcceptanceTokens, PaymentGateway } from '../ports/payment-gateway';
import { CheckoutSettings } from '../ports/system';

export interface CheckoutConfig {
  readonly fees: Fees;
  readonly acceptance: AcceptanceTokens;
}

/** Fees and the legal acceptance tokens the customer must agree to before paying. */
export class GetCheckoutConfig {
  constructor(
    private readonly gateway: PaymentGateway,
    private readonly settings: CheckoutSettings,
  ) {}

  execute(): ResultAsync<CheckoutConfig, AppError> {
    return ResultAsync.fromPromise(this.gateway.getAcceptanceTokens(), () =>
      AppErrors.paymentGateway('could not load the acceptance terms'),
    ).map((acceptance) => ({
      acceptance,
      fees: {
        baseFeeInCents: this.settings.baseFeeInCents,
        deliveryFeeInCents: this.settings.deliveryFeeInCents,
      },
    }));
  }
}
