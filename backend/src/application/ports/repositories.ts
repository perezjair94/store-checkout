import { Customer, CustomerData } from '../../domain/customer';
import { Delivery, DeliveryStatus } from '../../domain/delivery';
import { Product } from '../../domain/product';
import { Transaction } from '../../domain/transaction';

/**
 * Persistence ports. Adapters throw on infrastructure failures; use cases move
 * those exceptions onto the failure track with ResultAsync.fromPromise.
 */
export interface ProductRepository {
  findAll(): Promise<Product[]>;
  findById(id: string): Promise<Product | null>;
  /** Atomically takes units from stock. Resolves false when not enough are left. */
  decrementStock(id: string, quantity: number): Promise<boolean>;
}

export interface CustomerRepository {
  findById(id: string): Promise<Customer | null>;
  /** Creates the customer, or refreshes name and phone if the email already exists. */
  upsertByEmail(data: CustomerData): Promise<Customer>;
}

export interface TransactionRepository {
  create(transaction: Transaction): Promise<Transaction>;
  findById(id: string): Promise<Transaction | null>;
  findByReference(reference: string): Promise<Transaction | null>;
  update(transaction: Transaction): Promise<Transaction>;
  /**
   * Writes a final status only if the stored transaction is still PENDING.
   * Resolves false when another request finalized it first, which keeps the
   * stock and delivery side effects exactly-once.
   */
  finalizeIfPending(transaction: Transaction): Promise<boolean>;
}

export interface DeliveryRepository {
  create(delivery: Delivery): Promise<Delivery>;
  findById(id: string): Promise<Delivery | null>;
  updateStatus(id: string, status: DeliveryStatus, updatedAt: string): Promise<void>;
}

export const PRODUCT_REPOSITORY = Symbol('ProductRepository');
export const CUSTOMER_REPOSITORY = Symbol('CustomerRepository');
export const TRANSACTION_REPOSITORY = Symbol('TransactionRepository');
export const DELIVERY_REPOSITORY = Symbol('DeliveryRepository');
