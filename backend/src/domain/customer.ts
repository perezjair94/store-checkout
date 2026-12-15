export interface Customer {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly phoneNumber: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CustomerData {
  readonly email: string;
  readonly fullName: string;
  readonly phoneNumber: string;
}

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();
