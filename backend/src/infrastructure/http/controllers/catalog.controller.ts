import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetCheckoutConfig } from '../../../application/use-cases/get-checkout-config';
import { GetProduct, ListProducts } from '../../../application/use-cases/products.use-cases';
import { unwrap } from '../result-to-http';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly listProducts: ListProducts, private readonly getProduct: GetProduct) {}

  @Get()
  @ApiOperation({ summary: 'Products with price and units in stock' })
  list() {
    return unwrap(this.listProducts.execute());
  }

  @Get(':id')
  @ApiOperation({ summary: 'One product, used to refresh its stock' })
  @ApiOkResponse({ description: 'The product' })
  get(@Param('id') id: string) {
    return unwrap(this.getProduct.execute(id));
  }
}

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly getConfig: GetCheckoutConfig) {}

  @Get('config')
  @ApiOperation({ summary: 'Base fee, delivery fee and the terms the customer must accept' })
  config() {
    return unwrap(this.getConfig.execute());
  }
}
