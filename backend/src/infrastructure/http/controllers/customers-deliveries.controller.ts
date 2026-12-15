import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetCustomer, GetDelivery } from '../../../application/use-cases/customers-deliveries.use-cases';
import { presentCustomer, presentDelivery } from '../presenters';
import { unwrap } from '../result-to-http';

@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly getCustomer: GetCustomer) {}

  @Get(':id')
  @ApiOperation({ summary: 'Customer with masked contact data' })
  async get(@Param('id') id: string) {
    return presentCustomer(await unwrap(this.getCustomer.execute(id)));
  }
}

@ApiTags('deliveries')
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly getDelivery: GetDelivery) {}

  @Get(':id')
  @ApiOperation({ summary: 'Delivery status: PENDING, ASSIGNED, BACKORDER or CANCELLED' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return presentDelivery(await unwrap(this.getDelivery.execute(id)));
  }
}
