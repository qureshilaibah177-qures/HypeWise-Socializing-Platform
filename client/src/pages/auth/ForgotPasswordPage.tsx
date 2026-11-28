import { Link } from 'react-router-dom';
import { Button, Icon, Input } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useZodForm } from '@/hooks/useZodForm';
import { toast } from '@/store/toastStore';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/utils/validation';

const initialValues: ForgotPasswordValues = { email: '' };

export default function ForgotPasswordPage() {
  useDocumentTitle('Reset password');
  const { values, errors, isSubmitting, handleChange, handleBlur, handleSubmit } = useZodForm(forgotPasswordSchema, initialValues);

  const onValid = () => {
    // Password reset is deferred (it needs email delivery). This form stays an honest placeholder: nothing is sent.
    toast.info('Password reset is not available yet', {
      description: 'No email was sent. Password recovery will be enabled once the authentication service is connected.',
      duration: 7000,
    });
  };

  return (
    <div>
      <h1 className="text-3xl font-extrabold text-ink">Reset your password</h1>
      <p className="mt-2 text-ink-muted">Enter the email address for your account and we&rsquo;ll send you a link to choose a new password.</p>

      <form onSubmit={handleSubmit(onValid)} noValidate className="mt-8 space-y-5">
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
        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Send reset link
        </Button>
      </form>

      <p className="mt-8 text-center text-sm">
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
          <Icon name="arrowRight" size={16} className="rotate-180" />
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
