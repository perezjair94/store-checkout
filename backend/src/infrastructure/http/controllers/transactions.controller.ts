import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CreateTransaction } from '../../../application/use-cases/create-transaction';
import { PayTransaction } from '../../../application/use-cases/pay-transaction';
import { SyncTransaction } from '../../../application/use-cases/sync-transaction';
import { CreateTransactionDto, PayTransactionDto } from '../dto/transaction.dto';
import { presentTransaction } from '../presenters';
import { unwrap } from '../result-to-http';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly createTransaction: CreateTransaction,
    private readonly payTransaction: PayTransaction,
    private readonly syncTransaction: SyncTransaction,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Registers a PENDING transaction and returns its number (reference)' })
  async create(@Body() body: CreateTransactionDto) {
    return presentTransaction(await unwrap(this.createTransaction.execute(body)));
  }

  @Post(':id/payments')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Charges the card token for a PENDING transaction' })
  async pay(@Param('id', ParseUUIDPipe) id: string, @Body() body: PayTransactionDto) {
    return presentTransaction(await unwrap(this.payTransaction.execute({ ...body, transactionId: id })));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Current status; refreshes it with the provider while PENDING' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return presentTransaction(await unwrap(this.syncTransaction.execute(id)));
  }
}
