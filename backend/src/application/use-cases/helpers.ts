import { AppError, AppErrors } from '../../domain/errors';
import { Result, ResultAsync, err, ok } from '../../shared/result';

/** Runs an adapter call and puts any thrown exception on the failure track. */
export const attempt = <T>(promise: Promise<T>): ResultAsync<T, AppError> =>
  ResultAsync.fromPromise(promise, AppErrors.infrastructure);

/** Turns a nullable lookup into a Result with a NOT_FOUND error. */
export const required =
  (entity: string, id: string) =>
  <T>(value: T | null): Result<T, AppError> =>
    value === null ? err(AppErrors.notFound(entity, id)) : ok(value);
