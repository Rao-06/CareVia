import {
  compactErrors,
  validateEmail,
  validateFullName,
  validateNewPassword,
  validatePhone,
  type FieldErrors,
} from './rules';

export interface LoginFormValues {
  email: string;
  password: string;
}

export interface RegisterFormValues {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export interface ForgotPasswordFormValues {
  email: string;
}

/** Sign-in only checks that a password was entered; strength rules apply when it is created. */
export function validateLoginForm(values: LoginFormValues): FieldErrors<LoginFormValues> {
  return compactErrors<LoginFormValues>({
    email: validateEmail(values.email),
    password: values.password ? null : 'Please enter your password.',
  });
}

export function validateRegisterForm(values: RegisterFormValues): FieldErrors<RegisterFormValues> {
  let confirmPassword: string | null = null;
  if (!values.confirmPassword) confirmPassword = 'Please type your password again.';
  else if (values.confirmPassword !== values.password) confirmPassword = 'The two passwords do not match.';

  return compactErrors<RegisterFormValues>({
    fullName: validateFullName(values.fullName),
    email: validateEmail(values.email),
    phone: validatePhone(values.phone),
    password: validateNewPassword(values.password),
    confirmPassword,
  });
}

export interface ResetPasswordFormValues {
  code: string;
  password: string;
  confirmPassword: string;
}

/** Step 2 of a password reset: the 6-digit code from the email and the new password, twice. */
export function validateResetPasswordForm(values: ResetPasswordFormValues): FieldErrors<ResetPasswordFormValues> {
  const code = values.code.trim();
  let confirmPassword: string | null = null;
  if (!values.confirmPassword) confirmPassword = 'Please type your new password again.';
  else if (values.confirmPassword !== values.password) confirmPassword = 'The two passwords do not match.';
  return compactErrors<ResetPasswordFormValues>({
    code: !code ? 'Please enter the code from the email.' : /^\d{6}$/.test(code) ? null : 'The code has 6 digits.',
    password: validateNewPassword(values.password),
    confirmPassword,
  });
}

export function validateForgotPasswordForm(values: ForgotPasswordFormValues): FieldErrors<ForgotPasswordFormValues> {
  return compactErrors<ForgotPasswordFormValues>({
    email: validateEmail(values.email),
  });
}
