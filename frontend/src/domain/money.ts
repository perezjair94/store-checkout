const formatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/** Amounts travel in cents; COP is shown without decimals. */
export const formatCop = (amountInCents: number): string => formatter.format(amountInCents / 100);
