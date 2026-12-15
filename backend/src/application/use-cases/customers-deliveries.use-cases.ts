import { Customer } from '../../domain/customer';
import { Delivery } from '../../domain/delivery';
import { AppError } from '../../domain/errors';
import { ResultAsync } from '../../shared/result';
import { CustomerRepository, DeliveryRepository } from '../ports/repositories';
import { attempt, required } from './helpers';

export class GetCustomer {
  constructor(private readonly customers: CustomerRepository) {}

  execute(id: string): ResultAsync<Customer, AppError> {
    return attempt(this.customers.findById(id)).andThen(required('Customer', id));
  }
}

export class GetDelivery {
  constructor(private readonly deliveries: DeliveryRepository) {}

  execute(id: string): ResultAsync<Delivery, AppError> {
    return attempt(this.deliveries.findById(id)).andThen(required('Delivery', id));
  }
}
