import { ResultAsync, combine, err, ok } from '../../../src/shared/result';

describe('Result', () => {
  it('builds both tracks', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('boom')).toEqual({ ok: false, error: 'boom' });
  });

  it('combine returns every value or the first error', () => {
    expect(combine([ok(1), ok(2)])).toEqual(ok([1, 2]));
    expect(combine([ok(1), err('a'), err('b')])).toEqual(err('a'));
  });
});

describe('ResultAsync', () => {
  it('chains steps on the success track', async () => {
    const result = await ResultAsync.okAsync<number, string>(2)
      .andThen((n) => ok(n * 3))
      .andThen((n) => Promise.resolve(ok(n + 1)))
      .andThen((n) => ResultAsync.okAsync(n * 10))
      .map((n) => `${n}`);
    expect(result).toEqual(ok('70'));
  });

  it('skips the remaining steps once on the failure track', async () => {
    const skipped = jest.fn();
    const result = await ResultAsync.okAsync<number, string>(1)
      .andThen(() => err('stop'))
      .andThen(skipped)
      .map(skipped);
    expect(result).toEqual(err('stop'));
    expect(skipped).not.toHaveBeenCalled();
  });

  it('moves rejected promises to the failure track', async () => {
    const result = await ResultAsync.fromPromise(Promise.reject(new Error('io')), (cause) =>
      cause instanceof Error ? cause.message : 'unknown',
    );
    expect(result).toEqual(err('io'));
    expect(await ResultAsync.fromPromise(Promise.resolve(5), () => 'x')).toEqual(ok(5));
  });

  it('maps errors and leaves successes alone', async () => {
    expect(await ResultAsync.errAsync<number, string>('a').mapErr((e) => e.toUpperCase())).toEqual(err('A'));
    expect(await ResultAsync.okAsync<number, string>(1).mapErr((e) => e.length)).toEqual(ok(1));
  });

  it('recovers with orElse only on failure', async () => {
    expect(await ResultAsync.errAsync<number, string>('a').orElse(() => ok(9))).toEqual(ok(9));
    expect(await ResultAsync.okAsync<number, string>(1).orElse(() => ok(9))).toEqual(ok(1));
  });

  it('collapses both tracks with match', async () => {
    const describe = (r: ResultAsync<number, string>) => r.match((v) => `ok:${v}`, (e) => `err:${e}`);
    await expect(describe(ResultAsync.okAsync(1))).resolves.toBe('ok:1');
    await expect(describe(ResultAsync.errAsync('x'))).resolves.toBe('err:x');
  });

  it('accepts a plain or promised Result in of()', async () => {
    expect(await ResultAsync.of(ok(1))).toEqual(ok(1));
    expect(await ResultAsync.of(Promise.resolve(err('e')))).toEqual(err('e'));
  });
});
