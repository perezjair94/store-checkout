import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MAX_UNITS_PER_ORDER } from '../../../domain/transaction';

/** Surrounding whitespace is noise from forms; strip it before validating. */
const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** An optional field sent empty means "not provided". */
const EmptyAsMissing = () =>
  Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : value));

const PHONE = /^\+?[0-9]{7,15}$/;
const NAME = /^[\p{L}][\p{L} .'-]*$/u;

export class CustomerDto {
  @ApiProperty({ example: 'ana@example.com' })
  @Trim()
  @IsEmail()
  @MaxLength(120)
  email!: string;

  @ApiProperty({ example: 'Ana Gomez' })
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @Matches(NAME, { message: 'fullName may only contain letters, spaces and . \' -' })
  fullName!: string;

  @ApiProperty({ example: '3001234567' })
  @Trim()
  @Matches(PHONE, { message: 'phoneNumber must have 7 to 15 digits' })
  phoneNumber!: string;
}

export class DeliveryAddressDto {
  @ApiProperty({ example: 'Ana Gomez' })
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @Matches(NAME, { message: 'recipientName may only contain letters, spaces and . \' -' })
  recipientName!: string;

  @ApiProperty({ example: '3001234567' })
  @Trim()
  @Matches(PHONE, { message: 'phoneNumber must have 7 to 15 digits' })
  phoneNumber!: string;

  @ApiProperty({ example: 'Calle 10 # 43-12, Apto 501' })
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(120)
  addressLine!: string;

  @ApiProperty({ example: 'Medellin' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  city!: string;

  @ApiProperty({ example: 'Antioquia' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  region!: string;

  @ApiPropertyOptional({ example: '050021' })
  @EmptyAsMissing()
  @Trim()
  @IsOptional()
  @Matches(/^[0-9]{4,10}$/, { message: 'postalCode must have 4 to 10 digits' })
  postalCode?: string;

  @ApiPropertyOptional({ example: 'Leave it with the doorman' })
  @EmptyAsMissing()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class CreateTransactionDto {
  @ApiProperty({ example: 'prd-aurora-headphones' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: MAX_UNITS_PER_ORDER })
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_ORDER)
  quantity!: number;

  @ApiProperty({ type: CustomerDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => CustomerDto)
  customer!: CustomerDto;

  @ApiProperty({ type: DeliveryAddressDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => DeliveryAddressDto)
  delivery!: DeliveryAddressDto;
}

export class PayTransactionDto {
  @ApiProperty({ description: 'Card token created in the browser with the public key', example: 'tok_test_123' })
  @IsString()
  @Matches(/^tok_[A-Za-z0-9_]+$/, { message: 'cardToken is not a valid card token' })
  @MaxLength(120)
  cardToken!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 36 })
  @IsInt()
  @Min(1)
  @Max(36)
  installments!: number;

  @ApiProperty({ description: 'Token of the accepted terms, from GET /checkout/config' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  acceptanceToken!: string;

  @ApiProperty({ description: 'Token of the accepted personal data policy, from GET /checkout/config' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  personalDataAuthToken!: string;
}
