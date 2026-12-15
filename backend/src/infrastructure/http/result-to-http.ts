import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AppError } from '../../domain/errors';
import { Result } from '../../shared/result';

const logger = new Logger('HttpErrors');

/** Maps each failure kind to the HTTP status that describes it. */
export const toHttpException = (error: AppError): HttpException => {
  switch (error.kind) {
    case 'VALIDATION':
      return new BadRequestException({ code: error.kind, message: error.message, details: error.details });
    case 'NOT_FOUND':
      return new NotFoundException({ code: error.kind, message: `${error.entity} ${error.id} was not found` });
    case 'OUT_OF_STOCK':
      return new ConflictException({
        code: error.kind,
        message: `only ${error.available} units left`,
        available: error.available,
      });
    case 'INVALID_STATE':
      return new ConflictException({ code: error.kind, message: error.message });
    case 'UNAUTHORIZED':
      return new UnauthorizedException({ code: error.kind, message: error.message });
    case 'PAYMENT_GATEWAY':
      return new BadGatewayException({ code: error.kind, message: error.message });
    case 'INFRASTRUCTURE':
      // Internal details go to the logs, never to the client.
      logger.error(error.message);
      return new InternalServerErrorException({ code: error.kind, message: 'unexpected error, try again' });
  }
};

/** End of the railway at the HTTP edge: the value, or the mapped exception. */
export const unwrap = async <T>(result: PromiseLike<Result<T, AppError>>): Promise<T> => {
  const settled = await result;
  if (settled.ok) return settled.value;
  throw toHttpException(settled.error);
};
