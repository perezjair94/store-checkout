import { randomUUID } from 'node:crypto';
import {
  CustomerRepository,
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../../../application/ports/repositories';
import { Customer, CustomerData, normalizeEmail } from '../../../domain/customer';
import { Delivery, DeliveryStatus } from '../../../domain/delivery';
import { Product } from '../../../domain/product';
import { Transaction } from '../../../domain/transaction';

/**
 * In-memory adapters. They back the unit tests and let the API run locally
 * without a database (PERSISTENCE=memory). Values are copied on the way in and
 * out so callers can never mutate the stored state by reference.
 */
const copy = <T>(value: T): T => structuredClone(value);

export class InMemoryProductRepository implements ProductRepository {
  private readonly items = new Map<string, Product>();

  constructor(seed: Product[] = []) {
    seed.forEach((product) => this.items.set(product.id, copy(product)));
  }

  async findAll(): Promise<Product[]> {
    return [...this.items.values()].map(copy);
  }

  async findById(id: string): Promise<Product | null> {
    const product = this.items.get(id);
    return product ? copy(product) : null;
  }

  async decrementStock(id: string, quantity: number): Promise<boolean> {
    const product = this.items.get(id);
    if (!product || product.stock < quantity) return false;
    this.items.set(id, { ...product, stock: product.stock - quantity });
    return true;
  }
}

export class InMemoryCustomerRepository implements CustomerRepository {
  private readonly items = new Map<string, Customer>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  async findById(id: string): Promise<Customer | null> {
    const customer = this.items.get(id);
    return customer ? copy(customer) : null;
  }

  async upsertByEmail(data: CustomerData): Promise<Customer> {
    const email = normalizeEmail(data.email);
    const timestamp = this.now().toISOString();
    const existing = [...this.items.values()].find((customer) => customer.email === email);
    const customer: Customer = existing
      ? { ...existing, fullName: data.fullName, phoneNumber: data.phoneNumber, updatedAt: timestamp }
      : {
          id: randomUUID(),
          email,
          fullName: data.fullName,
          phoneNumber: data.phoneNumber,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
    this.items.set(customer.id, customer);
    return copy(customer);
  }
}

export class InMemoryTransactionRepository implements TransactionRepository {
  private readonly items = new Map<string, Transaction>();

  async create(transaction: Transaction): Promise<Transaction> {
    this.items.set(transaction.id, copy(transaction));
    return copy(transaction);
  }

  async findById(id: string): Promise<Transaction | null> {
    const transaction = this.items.get(id);
    return transaction ? copy(transaction) : null;
  }

  async findByReference(reference: string): Promise<Transaction | null> {
    const found = [...this.items.values()].find((item) => item.reference === reference);
    return found ? copy(found) : null;
  }

  async update(transaction: Transaction): Promise<Transaction> {
    if (!this.items.has(transaction.id)) throw new Error(`transaction ${transaction.id} does not exist`);
    this.items.set(transaction.id, copy(transaction));
    return copy(transaction);
  }

  async finalizeIfPending(transaction: Transaction): Promise<boolean> {
    if (this.items.get(transaction.id)?.status !== 'PENDING') return false;
    this.items.set(transaction.id, copy(transaction));
    return true;
  }
}

export class InMemoryDeliveryRepository implements DeliveryRepository {
  private readonly items = new Map<string, Delivery>();

  async create(delivery: Delivery): Promise<Delivery> {
    this.items.set(delivery.id, copy(delivery));
    return copy(delivery);
  }

  async findById(id: string): Promise<Delivery | null> {
    const delivery = this.items.get(id);
    return delivery ? copy(delivery) : null;
  }

  async updateStatus(id: string, status: DeliveryStatus, updatedAt: string): Promise<void> {
    const delivery = this.items.get(id);
    if (!delivery) throw new Error(`delivery ${id} does not exist`);
    this.items.set(id, { ...delivery, status, updatedAt });
  }
}
