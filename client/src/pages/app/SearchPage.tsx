import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/app/PageHeader';
import { UserList } from '@/components/profile/UserList';
import { Card, EmptyState, Icon, Input } from '@/components/ui';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { userKeys } from '@/hooks/useProfile';
import { profileApi } from '@/services/profileApi';

const MIN_LENGTH = 2;

/** People search by name or username, backed by the database. The address (?q=) is the source of truth. */
export default function SearchPage() {
  useDocumentTitle('Search');
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q')?.trim() ?? '';
  const [input, setInput] = useState(urlQuery);
  const debounced = useDebouncedValue(input.trim(), 350);

  // The top bar can change ?q= from anywhere: follow it.
  useEffect(() => setInput(urlQuery), [urlQuery]);

  // Typing updates the address after a short pause, so results are shareable and survive a reload.
  useEffect(() => {
    if (debounced === urlQuery) return;
    setParams(debounced ? { q: debounced } : {}, { replace: true });
  }, [debounced, urlQuery, setParams]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    setParams(trimmed ? { q: trimmed } : {}, { replace: true });
  };

  const searchable = urlQuery.length >= MIN_LENGTH;

  return (
    <>
      <PageHeader title="Search" description="Find people by name or username." />
      <form onSubmit={onSubmit} role="search">
        <Input
          label="Search people"
          hideLabel
          type="search"
          name="q"
          maxLength={50}
          autoComplete="off"
          placeholder="Search by name or username"
          leftIcon={<Icon name="search" size={18} />}
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
      </form>

      {searchable ? (
        <UserList
          // A new query is a new list: the key restarts paging and loading states.
          key={urlQuery}
          queryKey={userKeys.search(urlQuery)}
          fetchPage={(page, signal) => profileApi.search(urlQuery, page, signal)}
          emptyIcon="search"
          emptyTitle={`No people found for “${urlQuery}”`}
          emptyDescription="Check the spelling, or try a first name, last name or username."
          noun="result"
        />
      ) : (
        <Card padded={false}>
          <EmptyState
            icon="search"
            title="Search for people"
            description={urlQuery ? 'Type at least 2 characters.' : 'Type a name or username to find people, then open their profile or follow them.'}
          />
        </Card>
      )}
    </>
  );
}
