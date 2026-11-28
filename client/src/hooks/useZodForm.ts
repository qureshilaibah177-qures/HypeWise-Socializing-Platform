import { useCallback, useState, type ChangeEvent, type FocusEvent, type FormEvent } from 'react';
import type { ZodType, ZodTypeDef } from 'zod';

type FormValues = Record<string, string | boolean>;

export type FormErrors<T> = Partial<Record<keyof T, string>>;

interface Issue {
  path: (string | number)[];
  message: string;
}

/** Keeps the first message per top-level field. */
function collectErrors<T extends FormValues>(issues: Issue[]): FormErrors<T> {
  const errors: FormErrors<T> = {};
  for (const issue of issues) {
    const key = issue.path[0] as keyof T | undefined;
    if (key !== undefined && errors[key] === undefined) errors[key] = issue.message;
  }
  return errors;
}

export interface UseZodFormResult<T extends FormValues> {
  values: T;
  errors: FormErrors<T>;
  isSubmitting: boolean;
  handleChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handleBlur: (event: FocusEvent<HTMLInputElement>) => void;
  handleSubmit: (onValid: (values: T) => void | Promise<void>) => (event: FormEvent<HTMLFormElement>) => void;
  /** Shows errors that only the server can detect (e.g. an email that is already registered). */
  setFieldErrors: (errors: FormErrors<T>) => void;
  reset: () => void;
}

/**
 * Small form helper built on Zod: controlled values, per-field validation on blur,
 * full validation on submit, and focus moved to the first invalid field.
 */
export function useZodForm<T extends FormValues>(schema: ZodType<T, ZodTypeDef, T>, initialValues: T): UseZodFormResult<T> {
  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<FormErrors<T>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { name, type, value, checked } = event.target;
    const next = type === 'checkbox' ? checked : value;
    setValues((previous) => ({ ...previous, [name]: next }) as T);
    // Clear a field's error as soon as the user edits it.
    setErrors((previous) => (previous[name as keyof T] ? ({ ...previous, [name]: undefined } as FormErrors<T>) : previous));
  }, []);

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLInputElement>) => {
      const field = event.target.name as keyof T;
      const result = schema.safeParse(values);
      const message = result.success ? undefined : collectErrors<T>(result.error.issues)[field];
      setErrors((previous) => ({ ...previous, [field]: message }));
    },
    [schema, values],
  );

  const handleSubmit = useCallback(
    (onValid: (validValues: T) => void | Promise<void>) => (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const result = schema.safeParse(values);

      if (!result.success) {
        const found = collectErrors<T>(result.error.issues);
        setErrors(found);
        const firstInvalid = Object.keys(found)[0];
        if (firstInvalid) form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`)?.focus();
        return;
      }

      setErrors({});
      setIsSubmitting(true);
      void (async () => {
        try {
          await onValid(result.data);
        } finally {
          setIsSubmitting(false);
        }
      })();
    },
    [schema, values],
  );

  const reset = useCallback(() => {
    setValues(initialValues);
    setErrors({});
  }, [initialValues]);

  const setFieldErrors = useCallback((next: FormErrors<T>) => setErrors(next), []);

  return { values, errors, isSubmitting, handleChange, handleBlur, handleSubmit, setFieldErrors, reset };
}
