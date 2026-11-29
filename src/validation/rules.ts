/**
 * Reusable field rules. Each returns an error message, or null when valid.
 * Messages are short, friendly and say how to fix the problem.
 */

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateRequired(value: string, label: string): string | null {
  return value.trim() ? null : `Please enter your ${label.toLowerCase()}.`;
}

export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return 'Please enter your email address.';
  if (!EMAIL_PATTERN.test(email)) return 'Enter a valid email address, for example name@example.com.';
  return null;
}

export function validateFullName(value: string): string | null {
  const name = value.trim();
  if (!name) return 'Please enter your full name.';
  if (name.length < 2) return 'Your name must be at least 2 characters.';
  if (name.length > 80) return 'Your name must be 80 characters or fewer.';
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(name)) return 'Use letters, spaces, apostrophes, hyphens or full stops only.';
  return null;
}

/**
 * Accepts local and international formats such as 0300 1234567,
 * +92 300 1234567 or (021) 3456-7890: 10 to 15 digits, with optional
 * leading +, spaces, hyphens and brackets.
 */
export function validatePhone(value: string): string | null {
  const phone = value.trim();
  if (!phone) return 'Please enter your phone number.';
  if (!/^\+?[\d\s()-]+$/.test(phone)) return 'Use digits only, with an optional + at the start.';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return 'Enter a valid phone number, for example 0300 1234567 or +92 300 1234567.';
  }
  return null;
}

/** Password strength rules, shown to the user as a checklist while they type. */
export const PASSWORD_RULES = [
  {
    id: 'length',
    label: 'At least 8 characters',
    test: (p: string) => p.length >= 8,
  },
  {
    id: 'upper',
    label: 'One capital letter (A–Z)',
    test: (p: string) => /[A-Z]/.test(p),
  },
  {
    id: 'lower',
    label: 'One small letter (a–z)',
    test: (p: string) => /[a-z]/.test(p),
  },
  {
    id: 'number',
    label: 'One number (0–9)',
    test: (p: string) => /\d/.test(p),
  },
] as const;

export function validateNewPassword(value: string): string | null {
  if (!value) return 'Please create a password.';
  if (value.length > 128) return 'Your password must be 128 characters or fewer.';
  const unmet = PASSWORD_RULES.filter((rule) => !rule.test(value));
  if (unmet.length > 0) return 'Your password does not meet all the requirements below.';
  return null;
}

export function validateMaxLength(value: string, max: number, label: string): string | null {
  return value.length > max ? `${label} must be ${max} characters or fewer.` : null;
}

/** Drops null entries so the result only contains real errors. */
export function compactErrors<T>(errors: Record<keyof T, string | null>): FieldErrors<T> {
  const result: FieldErrors<T> = {};
  for (const key of Object.keys(errors) as (keyof T)[]) {
    const message = errors[key];
    if (message) result[key] = message;
  }
  return result;
}
