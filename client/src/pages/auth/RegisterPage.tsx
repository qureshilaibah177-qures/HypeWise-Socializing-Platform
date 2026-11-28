import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon, Input, PasswordInput } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useZodForm } from '@/hooks/useZodForm';
import { ApiClientError } from '@/services/api';
import { describeError, fieldErrorsFrom } from '@/utils/apiErrors';
import { cn } from '@/utils/cn';
import { getPasswordStrength } from '@/utils/passwordStrength';
import { registerSchema, type RegisterValues } from '@/utils/validation';

const initialValues: RegisterValues = { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' };

const meterColors = ['bg-line', 'bg-danger', 'bg-warning', 'bg-accent', 'bg-success'] as const;

export default function RegisterPage() {
  useDocumentTitle('Create account');
  const { values, errors, isSubmitting, handleChange, handleBlur, handleSubmit, setFieldErrors } = useZodForm(registerSchema, initialValues);
  const { register } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const strength = getPasswordStrength(values.password);

  const onValid = async (valid: RegisterValues) => {
    setFormError(null);
    try {
      // confirmPassword is a client-side check only and is deliberately not sent. On success the guest route enters the app.
      await register({ firstName: valid.firstName, lastName: valid.lastName, email: valid.email, password: valid.password });
    } catch (error) {
      const fields = error instanceof ApiClientError && (error.status === 409 || error.status === 422)
        ? fieldErrorsFrom(error, ['firstName', 'lastName', 'email', 'password'] as const)
        : {};
      if (Object.keys(fields).length > 0) setFieldErrors(fields);
      else setFormError(describeError(error));
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-extrabold text-ink">Create your account</h1>
      <p className="mt-2 text-ink-muted">Join HypeWise and start building your professional network.</p>

      <form onSubmit={handleSubmit(onValid)} noValidate className="mt-8 space-y-5">
        {formError && (
          <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            label="First name"
            name="firstName"
            autoComplete="given-name"
            value={values.firstName}
            onChange={handleChange}
            onBlur={handleBlur}
            error={errors.firstName}
            required
          />
          <Input
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            value={values.lastName}
            onChange={handleChange}
            onBlur={handleBlur}
            error={errors.lastName}
            required
          />
        </div>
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
        <div>
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="new-password"
            placeholder="Create a password"
            leftIcon={<Icon name="lock" size={18} />}
            hint="At least 8 characters with upper and lower case letters and a number."
            value={values.password}
            onChange={handleChange}
            onBlur={handleBlur}
            error={errors.password}
            required
          />
          {values.password.length > 0 && (
            <div className="mt-3" aria-live="polite">
              <div className="flex gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((segment) => (
                  <span
                    key={segment}
                    className={cn('h-1.5 flex-1 rounded-full transition-colors', segment <= strength.score ? meterColors[strength.score] : 'bg-line')}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-sm text-ink-muted">
                Password strength: <span className="font-semibold text-ink">{strength.label}</span>
              </p>
            </div>
          )}
        </div>
        <PasswordInput
          label="Confirm password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat your password"
          leftIcon={<Icon name="lock" size={18} />}
          value={values.confirmPassword}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors.confirmPassword}
          required
        />
        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Create account
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-ink-muted">
        Already a member?{' '}
        <Link to="/login" className="font-semibold text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
