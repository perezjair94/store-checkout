import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { HandlePaymentEvent } from '../../../application/use-cases/handle-payment-event';
import { unwrap } from '../result-to-http';

@ApiTags('system')
@Controller()
export class SystemController {
  constructor(private readonly handlePaymentEvent: HandlePaymentEvent) {}

  @Get('health')
  @SkipThrottle()
  health() {
    return { status: 'ok' };
  }

  /** Provider webhook; the checksum in the body is the authentication. */
  @Post('webhooks/payments')
  @HttpCode(200)
  @SkipThrottle()
  @ApiExcludeEndpoint()
  async paymentEvent(@Body() body: unknown) {
    const transaction = await unwrap(this.handlePaymentEvent.execute(body));
    return { received: true, status: transaction.status };
  }
}
