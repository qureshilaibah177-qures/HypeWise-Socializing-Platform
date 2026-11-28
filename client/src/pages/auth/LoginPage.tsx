import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Checkbox, Icon, Input, PasswordInput } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useZodForm } from '@/hooks/useZodForm';
import { ApiClientError } from '@/services/api';
import { describeError, fieldErrorsFrom } from '@/utils/apiErrors';
import { loginSchema, type LoginValues } from '@/utils/validation';

const initialValues: LoginValues = { email: '', password: '', remember: false };

export default function LoginPage() {
  useDocumentTitle('Sign in');
  const { values, errors, isSubmitting, handleChange, handleBlur, handleSubmit, setFieldErrors } = useZodForm(loginSchema, initialValues);
  const { login } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const onValid = async (valid: LoginValues) => {
    setFormError(null);
    try {
      // On success the guest route sends the user into the app.
      await login({ email: valid.email, password: valid.password, remember: valid.remember });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 422) setFieldErrors(fieldErrorsFrom(error, ['email', 'password'] as const));
      else setFormError(describeError(error));
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-extrabold text-ink">Welcome back</h1>
      <p className="mt-2 text-ink-muted">Sign in to continue to your HypeWise network.</p>

      <form onSubmit={handleSubmit(onValid)} noValidate className="mt-8 space-y-5">
        {formError && (
          <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <Input
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@company.com"
          leftIcon={<Icon name="mail" size={18} />}
          value={values.email}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors.email}
          required
        />
        <PasswordInput
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          leftIcon={<Icon name="lock" size={18} />}
          value={values.password}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors.password}
          required
        />
        <div className="flex items-center justify-between gap-4">
          <Checkbox label="Keep me signed in" name="remember" checked={values.remember} onChange={handleChange} />
          <Link to="/forgot-password" className="text-sm font-semibold text-accent hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Sign in
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-ink-muted">
        New to HypeWise?{' '}
        <Link to="/register" className="font-semibold text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
