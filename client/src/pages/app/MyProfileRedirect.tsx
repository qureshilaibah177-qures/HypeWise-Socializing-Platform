import { Navigate } from 'react-router-dom';
import { Button, Card, EmptyState, PageSpinner } from '@/components/ui';
import { useMyProfile } from '@/hooks/useProfile';
import { describeError } from '@/utils/apiErrors';

/** /profile: sends the signed-in user to their own profile address, /in/<username>. */
export default function MyProfileRedirect() {
  const query = useMyProfile();

  if (query.isPending) return <PageSpinner label="Opening your profile" />;
  if (query.isError) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Could not open your profile"
          description={describeError(query.error)}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }
  return <Navigate to={`/in/${query.data.username}`} replace />;
}
