import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Button, Input } from '@/components/ui';
import { Textarea } from '@/components/ui/Textarea';
import { userKeys } from '@/hooks/useProfile';
import { ApiClientError } from '@/services/api';
import { profileApi } from '@/services/profileApi';
import { toast } from '@/store/toastStore';
import type { ProfileData, UpdateProfilePayload } from '@/types/profile';
import { describeError, fieldErrorsFrom } from '@/utils/apiErrors';
import { editProfileSchema, type EditProfileValues } from '@/utils/profileValidation';

type FieldName = keyof EditProfileValues;
const FIELDS = ['firstName', 'lastName', 'username', 'bio', 'location', 'website'] as const satisfies readonly FieldName[];
type Errors = Partial<Record<FieldName, string>>;

function initialValues(profile: ProfileData): EditProfileValues {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    username: profile.username,
    bio: profile.bio ?? '',
    location: profile.location ?? '',
    website: profile.website ?? '',
  };
}

/** Only the fields that changed are sent. Empty optional fields become null, which clears them. */
function changesFrom(profile: ProfileData, values: EditProfileValues): UpdateProfilePayload {
  const before = initialValues(profile);
  const patch: UpdateProfilePayload = {};
  if (values.firstName !== before.firstName) patch.firstName = values.firstName;
  if (values.lastName !== before.lastName) patch.lastName = values.lastName;
  if (values.username !== before.username) patch.username = values.username;
  if (values.bio !== before.bio) patch.bio = values.bio === '' ? null : values.bio;
  if (values.location !== before.location) patch.location = values.location === '' ? null : values.location;
  if (values.website !== before.website) patch.website = values.website === '' ? null : values.website;
  return patch;
}

export function EditProfileForm({ profile }: { profile: ProfileData }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<EditProfileValues>(() => initialValues(profile));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (patch: UpdateProfilePayload) => profileApi.update(patch),
    onSuccess: (updated) => {
      setValues(initialValues(updated));
      queryClient.setQueryData(userKeys.me(), updated);
      queryClient.setQueryData(userKeys.profile(updated.username), updated);
      // The old profile address (before a username change) must not keep showing stale data.
      if (updated.username !== profile.username) queryClient.removeQueries({ queryKey: userKeys.profile(profile.username) });
      for (const scope of ['followers', 'following', 'search']) void queryClient.invalidateQueries({ queryKey: ['users', scope] });
      toast.success('Profile saved');
    },
    onError: (error) => {
      if (error instanceof ApiClientError && (error.status === 409 || error.status === 422)) {
        const fieldErrors = fieldErrorsFrom(error, FIELDS);
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
          return;
        }
      }
      setFormError(describeError(error));
    },
  });

  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: undefined }));
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = editProfileSchema.safeParse(values);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as FieldName | undefined;
        if (key && next[key] === undefined) next[key] = issue.message;
      }
      setErrors(next);
      document.getElementById(`profile-${Object.keys(next)[0]}`)?.focus();
      return;
    }

    const patch = changesFrom(profile, parsed.data);
    if (Object.keys(patch).length === 0) {
      toast.info('Nothing to save', { description: 'You have not changed anything yet.' });
      return;
    }
    save.mutate(patch);
  };

  const dirty = Object.keys(changesFrom(profile, editProfileSchema.safeParse(values).data ?? values)).length > 0;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
          {formError}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Input id="profile-firstName" name="firstName" label="First name" autoComplete="given-name" required value={values.firstName} onChange={onChange} error={errors.firstName} />
        <Input id="profile-lastName" name="lastName" label="Last name" autoComplete="family-name" required value={values.lastName} onChange={onChange} error={errors.lastName} />
      </div>
      <Input
        id="profile-username"
        name="username"
        label="Username"
        autoComplete="username"
        required
        spellCheck={false}
        autoCapitalize="none"
        leftIcon={<span aria-hidden="true">@</span>}
        hint="3 to 30 characters: lowercase letters, numbers and single hyphens. Changing it changes your profile address."
        value={values.username}
        onChange={onChange}
        error={errors.username}
      />
      <Textarea id="profile-bio" name="bio" label="Bio" counterMax={500} placeholder="Tell people what you do and what you care about." value={values.bio} onChange={onChange} error={errors.bio} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Input id="profile-location" name="location" label="Location" autoComplete="address-level2" placeholder="City, Country" value={values.location} onChange={onChange} error={errors.location} />
        <Input id="profile-website" name="website" label="Website" type="url" inputMode="url" autoComplete="url" placeholder="https://example.com" value={values.website} onChange={onChange} error={errors.website} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          Save changes
        </Button>
        <Button type="button" variant="ghost" disabled={!dirty || save.isPending} onClick={() => { setValues(initialValues(profile)); setErrors({}); setFormError(null); }}>
          Discard
        </Button>
      </div>
    </form>
  );
}
