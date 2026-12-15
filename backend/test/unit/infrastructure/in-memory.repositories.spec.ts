import {
  InMemoryDeliveryRepository,
  InMemoryProductRepository,
  InMemoryTransactionRepository,
} from '../../../src/infrastructure/persistence/memory/in-memory.repositories';
import { aProduct } from '../../support/fakes';

describe('in-memory repositories', () => {
  it('never decrements below zero', async () => {
    const repo = new InMemoryProductRepository([aProduct({ stock: 1 })]);
    expect(await repo.decrementStock('prd-1', 2)).toBe(false);
    expect(await repo.decrementStock('missing', 1)).toBe(false);
    expect(await repo.decrementStock('prd-1', 1)).toBe(true);
    expect((await repo.findById('prd-1'))?.stock).toBe(0);
  });

  it('returns copies, not references', async () => {
    const repo = new InMemoryProductRepository([aProduct()]);
    const product = (await repo.findById('prd-1')) as { stock: number };
    product.stock = 999;
    expect((await repo.findById('prd-1'))?.stock).toBe(5);
  });

  it('refuses to update records that do not exist', async () => {
    await expect(new InMemoryTransactionRepository().update({ id: 'x' } as never)).rejects.toThrow();
    await expect(new InMemoryDeliveryRepository().updateStatus('x', 'ASSIGNED', '')).rejects.toThrow();
    expect(await new InMemoryTransactionRepository().findByReference('x')).toBeNull();
    expect(await new InMemoryTransactionRepository().finalizeIfPending({ id: 'x' } as never)).toBe(false);
  });
});
