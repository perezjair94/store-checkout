export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  uuid(): string;
  /** Short random token used in human readable references. */
  shortCode(): string;
}

export interface CheckoutSettings {
  readonly baseFeeInCents: number;
  readonly deliveryFeeInCents: number;
}

export const CLOCK = Symbol('Clock');
export const ID_GENERATOR = Symbol('IdGenerator');
export const CHECKOUT_SETTINGS = Symbol('CheckoutSettings');
