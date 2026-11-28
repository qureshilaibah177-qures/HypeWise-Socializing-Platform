import { useState, type ReactNode } from 'react';
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dropdown,
  EmptyState,
  Icon,
  Input,
  Logo,
  Modal,
  PasswordInput,
  PostSkeleton,
  Skeleton,
  Spinner,
  ThemeToggle,
} from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { toast } from '@/store/toastStore';
import { BRAND_COLORS } from '@/utils/brand';

const swatches: { name: string; value: string }[] = [
  { name: 'Deep Navy', value: BRAND_COLORS.deepNavy },
  { name: 'Navy Blue', value: BRAND_COLORS.navyBlue },
  { name: 'Electric Blue', value: BRAND_COLORS.electricBlue },
  { name: 'Ice Blue', value: BRAND_COLORS.iceBlue },
];

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} />
      {children}
    </Card>
  );
}

/** Internal reference for every reusable component in both themes. Not linked from the public navigation. */
export default function StyleguidePage() {
  useDocumentTitle('Styleguide');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Logo size="lg" />
          <p className="mt-2 text-ink-muted">Component reference</p>
        </div>
        <ThemeToggle />
      </header>

      <Block title="Brand palette">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {swatches.map((swatch) => (
            <div key={swatch.name} className="overflow-hidden rounded-xl border border-line">
              <div className="h-16" style={{ backgroundColor: swatch.value }} />
              <div className="p-3">
                <p className="text-sm font-semibold text-ink">{swatch.name}</p>
                <p className="text-xs text-ink-muted">{swatch.value}</p>
              </div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm" rightIcon={<Icon name="arrowRight" size={16} />}>
            Small
          </Button>
          <Button size="lg">Large</Button>
        </div>
      </Block>

      <Block title="Form controls">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Default" placeholder="Type here" />
          <Input label="With icon" placeholder="you@company.com" leftIcon={<Icon name="mail" size={18} />} />
          <Input label="With error" defaultValue="not-an-email" error="Enter a valid email address" />
          <Input label="Disabled" defaultValue="Read only" disabled />
          <PasswordInput label="Password" defaultValue="Secret123" />
          <Checkbox label="Keep me signed in" defaultChecked />
        </div>
      </Block>

      <Block title="Avatars">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name="Ada Lovelace" size="xs" />
          <Avatar name="Grace Hopper" size="sm" />
          <Avatar name="Alan Turing" size="md" />
          <Avatar name="Katherine Johnson" size="lg" />
          <Avatar name="Margaret Hamilton" size="xl" />
        </div>
      </Block>

      <Block title="Overlays and feedback">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => setModalOpen(true)}>
            Open modal
          </Button>
          <Dropdown
            label="Example menu"
            triggerClassName="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:border-accent"
            trigger={
              <>
                Menu <Icon name="chevronDown" size={16} />
              </>
            }
            items={[
              { key: 'one', label: 'First action', icon: <Icon name="check" size={18} />, onSelect: () => toast.success('First action selected') },
              { key: 'two', label: 'Second action', icon: <Icon name="info" size={18} />, onSelect: () => toast.info('Second action selected') },
              { key: 'three', label: 'Destructive', icon: <Icon name="x" size={18} />, danger: true, onSelect: () => toast.error('Destructive action selected') },
            ]}
          />
          <Button variant="secondary" onClick={() => toast.success('Saved', { description: 'Your changes were saved.' })}>
            Success toast
          </Button>
          <Button variant="secondary" onClick={() => toast.error('Something went wrong', { description: 'Please try again.' })}>
            Error toast
          </Button>
          <Button variant="secondary" onClick={() => toast.warning('Check your input')}>
            Warning toast
          </Button>
        </div>
      </Block>

      <Block title="Loading states">
        <div className="flex flex-wrap items-center gap-6 text-accent">
          <Spinner size={20} />
          <Spinner size={32} />
        </div>
        <div className="mt-5 space-y-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-full" />
        </div>
        <div className="mt-5">
          <PostSkeleton />
        </div>
      </Block>

      <Card padded={false}>
        <EmptyState icon="users" title="Empty state" description="Shown when a view has no data to display." />
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Example dialog"
        description="Focus is trapped here. Press Escape or click outside to close."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setModalOpen(false)}>Confirm</Button>
          </>
        }
      >
        <Input label="Name" placeholder="Autofocus lands on the first field" data-autofocus />
      </Modal>
    </div>
  );
}
