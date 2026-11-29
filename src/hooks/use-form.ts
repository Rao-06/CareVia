import { useCallback, useMemo, useState } from 'react';

import type { FieldErrors } from '@/validation/rules';

export interface UseFormOptions<T> {
  initialValues: T;
  validate: (values: T) => FieldErrors<T>;
}

export interface UseFormResult<T> {
  values: T;
  /** Errors to display: only for fields the user has left, or all fields after a submit attempt. */
  errors: FieldErrors<T>;
  setValue: <K extends keyof T>(field: K, value: T[K]) => void;
  /** Call from a field's onBlur so its error appears once the user moves on. */
  touch: (field: keyof T) => void;
  /** Validates every field, shows all errors, and returns true when the form is valid. */
  validateAll: () => boolean;
  /** Replaces the values and clears errors (e.g. after loading or saving). */
  reset: (values: T) => void;
  /** True when values differ from the last initial/reset values. */
  isDirty: boolean;
}

/**
 * Minimal form state for Carevia's forms. Errors are not shown while the
 * user is still typing in a field for the first time — only after they leave
 * it or press the submit button — so people are not scolded mid-word.
 */
export function useForm<T extends object>({ initialValues, validate }: UseFormOptions<T>): UseFormResult<T> {
  const [values, setValues] = useState<T>(initialValues);
  const [baseline, setBaseline] = useState<T>(initialValues);
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  // `validate` should be a stable, module-level function (see src/validation).
  const allErrors = useMemo(() => validate(values), [validate, values]);

  const errors = useMemo(() => {
    if (submitted) return allErrors;
    const visible: FieldErrors<T> = {};
    for (const key of Object.keys(allErrors) as (keyof T)[]) {
      if (touched[key]) visible[key] = allErrors[key];
    }
    return visible;
  }, [allErrors, submitted, touched]);

  const setValue = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  }, []);

  const touch = useCallback((field: keyof T) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  }, []);

  const validateAll = useCallback(() => {
    setSubmitted(true);
    return Object.keys(allErrors).length === 0;
  }, [allErrors]);

  const reset = useCallback((next: T) => {
    setValues(next);
    setBaseline(next);
    setTouched({});
    setSubmitted(false);
  }, []);

  const isDirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(baseline), [values, baseline]);

  return { values, errors, setValue, touch, validateAll, reset, isDirty };
}
