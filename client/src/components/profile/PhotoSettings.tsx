import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { Avatar, Button, Icon } from '@/components/ui';
import { userKeys } from '@/hooks/useProfile';
import { profileApi } from '@/services/profileApi';
import { toast } from '@/store/toastStore';
import type { ImageKind, ProfileData } from '@/types/profile';
import { describeError } from '@/utils/apiErrors';
import { ACCEPTED_IMAGE_TYPES, prepareImage, validateImageFile } from '@/utils/image';
import { resolveImageUrl } from '@/utils/imageUrl';

interface PhotoRowProps {
  kind: ImageKind;
  profile: ProfileData;
  onUpdated: (profile: ProfileData) => void;
}

function PhotoRow({ kind, profile, onUpdated }: PhotoRowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const label = kind === 'avatar' ? 'Profile picture' : 'Cover image';
  const current = resolveImageUrl(kind === 'avatar' ? profile.avatarUrl : profile.coverUrl);
  const name = `${profile.firstName} ${profile.lastName}`.trim();

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const problem = validateImageFile(file);
      if (problem) throw new Error(problem);
      return profileApi.uploadImage(kind, await prepareImage(file, kind));
    },
    onSuccess: (updated) => {
      onUpdated(updated);
      toast.success(`${label} updated`);
    },
    onError: (error) => toast.error(`Could not update your ${label.toLowerCase()}`, { description: describeError(error) }),
  });

  const remove = useMutation({
    mutationFn: () => profileApi.removeImage(kind),
    onSuccess: (updated) => {
      onUpdated(updated);
      toast.success(`${label} removed`);
    },
    onError: (error) => toast.error(`Could not remove your ${label.toLowerCase()}`, { description: describeError(error) }),
  });

  const busy = upload.isPending || remove.isPending;

  return (
    <div className="flex flex-wrap items-center gap-4">
      {kind === 'avatar' ? (
        <Avatar name={name} src={current} size="xl" />
      ) : (
        <div className="h-20 w-40 shrink-0 overflow-hidden rounded-xl border border-line bg-gradient-to-br from-[#101f3c] via-[#174b87] to-[#2878e8]">
          {current && <img src={current} alt="" className="size-full object-cover" />}
        </div>
      )}
      <div className="min-w-0 space-y-2">
        <p className="font-semibold text-ink">{label}</p>
        <p className="text-sm text-ink-muted">
          {kind === 'avatar' ? 'Square works best. ' : 'Wide images work best (3:1). '}JPEG, PNG or WebP up to 10 MB; it is resized for you.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-label={`Choose ${label.toLowerCase()} file`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Clear the input so choosing the same file again still fires onChange.
              event.target.value = '';
              if (file) upload.mutate(file);
            }}
          />
          <Button size="sm" variant="secondary" loading={upload.isPending} disabled={busy} leftIcon={<Icon name="plus" size={16} />} onClick={() => inputRef.current?.click()}>
            {current ? 'Change' : 'Upload'}
          </Button>
          {current && (
            <Button size="sm" variant="ghost" loading={remove.isPending} disabled={busy} onClick={() => remove.mutate()}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Upload, change and remove the profile picture and cover image. Each action saves immediately. */
export function PhotoSettings({ profile }: { profile: ProfileData }) {
  const queryClient = useQueryClient();
  const onUpdated = (updated: ProfileData) => {
    queryClient.setQueryData(userKeys.me(), updated);
    queryClient.setQueryData(userKeys.profile(updated.username), updated);
    // Lists elsewhere show this person's avatar.
    for (const scope of ['followers', 'following', 'search']) void queryClient.invalidateQueries({ queryKey: ['users', scope] });
  };

  return (
    <div className="space-y-8">
      <PhotoRow kind="avatar" profile={profile} onUpdated={onUpdated} />
      <PhotoRow kind="cover" profile={profile} onUpdated={onUpdated} />
    </div>
  );
}
