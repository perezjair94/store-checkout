/**
 * Railway Oriented Programming primitives.
 *
 * A use case is a pipeline of steps. Each step returns a Result: the success
 * track carries a value to the next step, the failure track carries an error
 * that skips every remaining step and reaches the caller untouched.
 */
export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

type Awaitable<T> = T | PromiseLike<T>;

/** Async railway: a thenable wrapper so steps can be chained before awaiting. */
export class ResultAsync<T, E> implements PromiseLike<Result<T, E>> {
  private constructor(private readonly promise: Promise<Result<T, E>>) {}

  static of<T, E = never>(result: Awaitable<Result<T, E>>): ResultAsync<T, E> {
    return new ResultAsync(Promise.resolve(result));
  }

  static okAsync<T, E = never>(value: T): ResultAsync<T, E> {
    return ResultAsync.of<T, E>(ok(value));
  }

  static errAsync<T = never, E = unknown>(error: E): ResultAsync<T, E> {
    return ResultAsync.of<T, E>(err(error));
  }

  /** Moves a throwing promise (I/O, third-party code) onto the failure track. */
  static fromPromise<T, E>(
    promise: PromiseLike<T>,
    toError: (cause: unknown) => E,
  ): ResultAsync<T, E> {
    return new ResultAsync(
      Promise.resolve(promise).then(
        (value) => ok(value),
        (cause: unknown) => err(toError(cause)),
      ),
    );
  }

  /** Runs the next step only on the success track. */
  andThen<U, F>(
    step: (value: T) => Awaitable<Result<U, F>> | ResultAsync<U, F>,
  ): ResultAsync<U, E | F> {
    return new ResultAsync<U, E | F>(
      this.promise.then(
        (result): Promise<Result<U, E | F>> =>
          result.ok ? Promise.resolve(step(result.value)) : Promise.resolve(result),
      ),
    );
  }

  /** Transforms the success value; cannot fail. */
  map<U>(transform: (value: T) => Awaitable<U>): ResultAsync<U, E> {
    return new ResultAsync<U, E>(
      this.promise.then(async (result) =>
        result.ok ? ok(await transform(result.value)) : result,
      ),
    );
  }

  /** Transforms the error; the success track passes through. */
  mapErr<F>(transform: (error: E) => F): ResultAsync<T, F> {
    return new ResultAsync<T, F>(
      this.promise.then((result) =>
        result.ok ? result : err(transform(result.error)),
      ),
    );
  }

  /** Recovers from a failure by switching back to the success track. */
  orElse<F>(
    recover: (error: E) => Awaitable<Result<T, F>> | ResultAsync<T, F>,
  ): ResultAsync<T, F> {
    return new ResultAsync<T, F>(
      this.promise.then((result) =>
        result.ok ? result : Promise.resolve(recover(result.error)),
      ),
    );
  }

  /** Collapses both tracks into one value. */
  match<U>(onOk: (value: T) => U, onErr: (error: E) => U): Promise<U> {
    return this.promise.then((result) =>
      result.ok ? onOk(result.value) : onErr(result.error),
    );
  }

  then<A = Result<T, E>, B = never>(
    onFulfilled?: ((value: Result<T, E>) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.promise.then(onFulfilled, onRejected);
  }
}

/** Collects a list of results; the first error wins. */
export const combine = <T, E>(results: Result<T, E>[]): Result<T[], E> => {
  const values: T[] = [];
  for (const result of results) {
    if (!result.ok) return result;
    values.push(result.value);
  }
  return ok(values);
};
