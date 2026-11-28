import { useQuery } from '@tanstack/react-query';
import { Button, Card, CardHeader, Icon, Skeleton } from '@/components/ui';
import { getHealth } from '@/services/health';
import { cn } from '@/utils/cn';

/** Live connection check against GET /health: demonstrates the API client with loading, success and error states. */
export function ApiStatusCard() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
    retry: false,
  });

  // ApiClientError already carries a user-safe message (network failures, server error envelopes).
  const message = error instanceof Error ? error.message : error ? 'Something went wrong.' : null;

  return (
    <Card>
      <CardHeader
        title="Service status"
        action={
          <Button size="sm" variant="outline" onClick={() => void refetch()} loading={isFetching && !isPending}>
            Check again
          </Button>
        }
      />
      {isPending ? (
        <div className="space-y-2.5" role="status" aria-label="Checking service status">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3.5 w-64" />
        </div>
      ) : data ? (
        <div className="flex items-start gap-3">
          <Icon name="checkCircle" size={22} className="mt-0.5 shrink-0 text-success" />
          <div>
            <p className="font-semibold text-ink">API is online</p>
            <p className="mt-0.5 text-sm text-ink-muted">
              {data.service} v{data.version} · {data.environment} · up {Math.floor(data.uptimeSeconds)}s
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <Icon name="xCircle" size={22} className={cn('mt-0.5 shrink-0 text-danger')} />
          <div>
            <p className="font-semibold text-ink">API is not reachable</p>
            <p className="mt-0.5 text-sm text-ink-muted">{message} Start the server with `npm run dev:server` and check again.</p>
          </div>
        </div>
      )}
    </Card>
  );
}
