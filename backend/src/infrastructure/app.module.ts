import { DynamicModule, Module, Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CreateTransaction } from '../application/use-cases/create-transaction';
import { GetCustomer, GetDelivery } from '../application/use-cases/customers-deliveries.use-cases';
import { FinalizeTransaction } from '../application/use-cases/finalize-transaction';
import { GetCheckoutConfig } from '../application/use-cases/get-checkout-config';
import { HandlePaymentEvent } from '../application/use-cases/handle-payment-event';
import { PayTransaction } from '../application/use-cases/pay-transaction';
import { GetProduct, ListProducts } from '../application/use-cases/products.use-cases';
import { SyncTransaction } from '../application/use-cases/sync-transaction';
import { Adapters } from './adapters';
import { AppConfig } from './config/app-config';
import { CheckoutController, ProductsController } from './http/controllers/catalog.controller';
import {
  CustomersController,
  DeliveriesController,
} from './http/controllers/customers-deliveries.controller';
import { SystemController } from './http/controllers/system.controller';
import { TransactionsController } from './http/controllers/transactions.controller';

const ADAPTERS = Symbol('Adapters');

/** Builds a use case from the adapters; keeps the application layer free of Nest. */
const useCase = <T>(token: new (...args: never[]) => T, build: (a: Adapters, config: AppConfig) => T): Provider => ({
  provide: token,
  useFactory: (adapters: Adapters, config: AppConfig) => build(adapters, config),
  inject: [ADAPTERS, 'APP_CONFIG'],
});

@Module({})
export class AppModule {
  static register(config: AppConfig, adapters: Adapters): DynamicModule {
    const finalize = (a: Adapters) => new FinalizeTransaction(a.transactions, a.products, a.deliveries, a.clock);
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }])],
      controllers: [
        ProductsController,
        CheckoutController,
        TransactionsController,
        CustomersController,
        DeliveriesController,
        SystemController,
      ],
      providers: [
        { provide: ADAPTERS, useValue: adapters },
        { provide: 'APP_CONFIG', useValue: config },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        useCase(ListProducts, (a) => new ListProducts(a.products)),
        useCase(GetProduct, (a) => new GetProduct(a.products)),
        useCase(GetCustomer, (a) => new GetCustomer(a.customers)),
        useCase(GetDelivery, (a) => new GetDelivery(a.deliveries)),
        useCase(GetCheckoutConfig, (a, c) => new GetCheckoutConfig(a.gateway, c.fees)),
        useCase(
          CreateTransaction,
          (a, c) => new CreateTransaction(a.products, a.customers, a.transactions, a.deliveries, c.fees, a.ids, a.clock),
        ),
        useCase(PayTransaction, (a) => new PayTransaction(a.transactions, a.customers, a.gateway, finalize(a), a.clock)),
        useCase(SyncTransaction, (a) => new SyncTransaction(a.transactions, a.gateway, finalize(a))),
        useCase(HandlePaymentEvent, (a) => new HandlePaymentEvent(a.transactions, a.gateway, finalize(a))),
      ],
    };
  }
}
