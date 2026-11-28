import { PageHeader } from '@/components/app/PageHeader';
import { EditProfileForm } from '@/components/profile/EditProfileForm';
import { PhotoSettings } from '@/components/profile/PhotoSettings';
import { Button, Card, CardHeader, EmptyState, Icon, PageSpinner } from '@/components/ui';
import { useMyProfile } from '@/hooks/useProfile';
import { describeError } from '@/utils/apiErrors';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useTheme } from '@/hooks/useTheme';
import type { Theme } from '@/context/ThemeContext';
import type { IconName } from '@/types/ui';
import { cn } from '@/utils/cn';

const options: { value: Theme; label: string; icon: IconName }[] = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

export default function SettingsPage() {
  useDocumentTitle('Settings');
  const { theme, setTheme } = useTheme();
  const me = useMyProfile();

  return (
    <>
      <PageHeader title="Settings" description="Edit your profile and personalise how HypeWise looks." />
      <Card>
        <CardHeader title="Appearance" />
        <div role="radiogroup" aria-label="Theme" className="grid max-w-md grid-cols-2 gap-3">
          {options.map((option) => {
            const selected = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(option.value)}
                className={cn(
                  'flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left font-semibold transition-colors',
                  selected ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-ink hover:border-accent',
                )}
              >
                <Icon name={option.icon} size={20} />
                {option.label}
                {selected && <Icon name="check" size={18} className="ml-auto" />}
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-ink-muted">Your choice is saved on this device and restored when you return.</p>
      </Card>
      {me.isPending && (
        <Card>
          <PageSpinner label="Loading your profile" />
        </Card>
      )}
      {me.isError && (
        <Card padded={false}>
          <EmptyState
            icon="alert"
            title="Could not load your profile"
            description={describeError(me.error)}
            action={
              <Button variant="outline" onClick={() => void me.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      )}
      {me.data && (
        <>
          <Card>
            <CardHeader title="Photos" />
            <PhotoSettings profile={me.data} />
          </Card>
          <Card>
            <CardHeader title="Profile details" />
            <EditProfileForm profile={me.data} />
          </Card>
        </>
      )}
    </>
  );
}
