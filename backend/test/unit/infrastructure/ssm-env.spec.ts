import { loadSsmIntoEnv } from '../../../src/infrastructure/config/ssm-env';

describe('loadSsmIntoEnv', () => {
  it('does nothing without a path', async () => {
    const client = { send: jest.fn() };
    expect(await loadSsmIntoEnv(undefined, {}, client)).toBe(0);
    expect(client.send).not.toHaveBeenCalled();
  });

  it('copies every decrypted parameter of every page into the environment', async () => {
    const client = {
      send: jest
        .fn()
        .mockResolvedValueOnce({
          Parameters: [{ Name: '/store-checkout/PAYMENT_PRIVATE_KEY', Value: 'prv' }, { Name: '/store-checkout/EMPTY' }],
          NextToken: 'next',
        })
        .mockResolvedValueOnce({ Parameters: [{ Name: '/store-checkout/PAYMENT_PUBLIC_KEY', Value: 'pub' }] })
        .mockResolvedValueOnce({}),
    };
    const env: Record<string, string | undefined> = {};

    expect(await loadSsmIntoEnv('/store-checkout', env, client)).toBe(2);
    expect(env).toEqual({ PAYMENT_PRIVATE_KEY: 'prv', PAYMENT_PUBLIC_KEY: 'pub' });
    expect(client.send.mock.calls[0][0].input).toMatchObject({ Path: '/store-checkout', WithDecryption: true });
    expect(client.send.mock.calls[1][0].input.NextToken).toBe('next');
    expect(await loadSsmIntoEnv('/empty', env, client)).toBe(0);
  });
});
