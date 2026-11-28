import { useEffect, useReducer, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateStory } from '@/hooks/useStories';
import { contentApi } from '@/services/contentApi';
import { toast } from '@/store/toastStore';
import { contentErrorMessage } from '@/utils/contentErrors';
import { uploadErrorMessage } from '@/utils/imageErrors';
import { preparePostImage } from '@/utils/postImageProcess';
import { draftReducer, validateCaption } from '@/utils/storyLogic';
import { StoryComposerView } from './StoryComposerView';

/**
 * Add a story. The picture goes through the same steps as a post photo (shrunk and re-encoded in the browser, then uploaded with the
 * Phase 5 upload route); sharing then attaches it to a story. A picture that was uploaded but never shared is discarded.
 */
export function StoryComposer() {
  const navigate = useNavigate();
  const [draft, dispatch] = useReducer(draftReducer, { phase: 'empty' });
  const [caption, setCaption] = useState('');
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const create = useCreateStory();
  const choice = useRef(0);
  const uploaded = useRef<string | null>(null);
  const preview = useRef<string | null>(null);

  const dropPreview = () => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = null;
  };
  const discardUploaded = () => {
    const id = uploaded.current;
    uploaded.current = null;
    if (id) void contentApi.discardImage(id).catch(() => undefined);
  };
  useEffect(
    () => () => {
      choice.current += 1;
      dropPreview();
      discardUploaded();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const choose = async (file: File) => {
    const mine = (choice.current += 1);
    discardUploaded();
    dropPreview();
    setSubmitError(null);
    dispatch({ type: 'chosen' });
    try {
      const blob = await preparePostImage(file);
      if (mine !== choice.current) return;
      preview.current = URL.createObjectURL(blob);
      dispatch({ type: 'processed', previewUrl: preview.current });
      const staged = await contentApi.uploadImage(blob);
      if (mine !== choice.current) {
        void contentApi.discardImage(staged.id).catch(() => undefined);
        return;
      }
      uploaded.current = staged.id;
      dispatch({ type: 'uploaded', imageId: staged.id });
    } catch (error) {
      if (mine !== choice.current) return;
      dropPreview();
      dispatch({ type: 'failed', message: uploadErrorMessage(error) });
    }
  };

  const submit = () => {
    if (draft.phase !== 'ready') return;
    const checked = validateCaption(caption);
    if (!checked.ok) return setCaptionError(checked.error);
    setCaptionError(null);
    setSubmitError(null);
    create.mutate(
      { imageId: draft.imageId, caption: checked.caption },
      {
        onSuccess: () => {
          uploaded.current = null; // it is a story now; do not discard it
          toast.success('Story shared', { description: 'It will be visible for 24 hours.' });
          navigate('/home');
        },
        onError: (error) => setSubmitError(contentErrorMessage(error)),
      },
    );
  };

  return (
    <StoryComposerView
      draft={draft}
      caption={caption}
      captionError={captionError}
      submitting={create.isPending}
      submitError={submitError}
      onChoose={(file) => void choose(file)}
      onRemove={() => {
        choice.current += 1;
        discardUploaded();
        dropPreview();
        dispatch({ type: 'cleared' });
      }}
      onCaption={(value) => {
        setCaption(value);
        setCaptionError(null);
      }}
      onSubmit={submit}
      onCancel={() => navigate('/home')}
    />
  );
}
