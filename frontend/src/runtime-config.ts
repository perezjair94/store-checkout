const read = (name: string, value: string | undefined): string => {
  if (!value) throw new Error(`missing ${name} at build time`);
  return value.replace(/\/+$/, '');
};

export const config = {
  apiUrl: read('VITE_API_URL', import.meta.env.VITE_API_URL),
  paymentApiUrl: read('VITE_PAYMENT_API_URL', import.meta.env.VITE_PAYMENT_API_URL),
  paymentPublicKey: read('VITE_PAYMENT_PUBLIC_KEY', import.meta.env.VITE_PAYMENT_PUBLIC_KEY),
};
