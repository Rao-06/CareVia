import type { PaymentMethod } from '../types';

/** Same rule as the server (backend/src/routes/plan.ts). */
const TRANSACTION_ID = /^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/;

export interface PaymentFormValues {
  method: PaymentMethod | null;
  transactionId: string;
  screenshotUri: string | null;
}

export type PaymentFormErrors = Partial<Record<'method' | 'transactionId' | 'screenshot', string>>;

export function validatePaymentForm(values: PaymentFormValues): PaymentFormErrors {
  const errors: PaymentFormErrors = {};
  const id = values.transactionId.trim();
  if (!values.method) errors.method = 'Choose the account you paid into.';
  if (!id) errors.transactionId = 'Enter the transaction ID from your receipt or SMS.';
  else if (id.length < 4) errors.transactionId = 'The transaction ID looks too short. Please check your receipt.';
  else if (id.length > 80) errors.transactionId = 'The transaction ID is too long.';
  else if (!TRANSACTION_ID.test(id)) errors.transactionId = 'Use only the letters, numbers and - / . shown on your receipt.';
  if (!values.screenshotUri) errors.screenshot = 'Add a screenshot of your payment receipt.';
  return errors;
}
