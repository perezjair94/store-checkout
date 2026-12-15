export type AppError =
  | { readonly kind: 'VALIDATION'; readonly message: string; readonly details?: string[] }
  | { readonly kind: 'NOT_FOUND'; readonly entity: string; readonly id: string }
  | {
      readonly kind: 'OUT_OF_STOCK';
      readonly productId: string;
      readonly available: number;
      readonly requested: number;
    }
  | { readonly kind: 'INVALID_STATE'; readonly message: string }
  | { readonly kind: 'PAYMENT_GATEWAY'; readonly message: string }
  | { readonly kind: 'UNAUTHORIZED'; readonly message: string }
  | { readonly kind: 'INFRASTRUCTURE'; readonly message: string };

export const AppErrors = {
  validation: (message: string, details?: string[]): AppError => ({
    kind: 'VALIDATION',
    message,
    details,
  }),
  notFound: (entity: string, id: string): AppError => ({ kind: 'NOT_FOUND', entity, id }),
  outOfStock: (productId: string, available: number, requested: number): AppError => ({
    kind: 'OUT_OF_STOCK',
    productId,
    available,
    requested,
  }),
  invalidState: (message: string): AppError => ({ kind: 'INVALID_STATE', message }),
  paymentGateway: (message: string): AppError => ({ kind: 'PAYMENT_GATEWAY', message }),
  unauthorized: (message: string): AppError => ({ kind: 'UNAUTHORIZED', message }),
  infrastructure: (cause: unknown): AppError => ({
    kind: 'INFRASTRUCTURE',
    message: cause instanceof Error ? cause.message : String(cause),
  }),
};
