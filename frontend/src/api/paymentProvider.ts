import { config } from '../runtime-config';
import { detectBrand, digitsOnly, parseExpiry } from '../domain/card';
import { CardBrand } from '../domain/types';
import { requestJson } from './http';

export interface CardInput {
  number: string;
  cvc: string;
  expiry: string;
  holder: string;
}

export interface CardToken {
  token: string;
  brand: CardBrand;
  lastFour: string;
}

interface TokenResponse {
  data: { id: string; brand?: string; last_four?: string };
}

/**
 * Sends the card straight from the browser to the payment provider with the
 * PUBLIC key and keeps only the returned token. The card number and CVC never
 * reach our backend, our Redux store or localStorage.
 */
export const tokenizeCard = async (card: CardInput): Promise<CardToken> => {
  const expiry = parseExpiry(card.expiry);
  const number = digitsOnly(card.number);
  const { data } = await requestJson<TokenResponse>(`${config.paymentApiUrl}/tokens/cards`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.paymentPublicKey}` },
    body: JSON.stringify({
      number,
      cvc: card.cvc,
      exp_month: expiry?.month,
      exp_year: expiry?.year,
      card_holder: card.holder.trim(),
    }),
  });
  const brand = (data.brand ?? '').toUpperCase();
  return {
    token: data.id,
    brand: brand === 'VISA' || brand === 'MASTERCARD' ? brand : detectBrand(number),
    lastFour: data.last_four ?? number.slice(-4),
  };
};
