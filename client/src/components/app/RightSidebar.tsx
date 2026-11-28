import { Card, CardHeader, Icon } from '@/components/ui';
import type { IconName } from '@/types/ui';

interface PanelProps {
  title: string;
  icon: IconName;
  message: string;
}

/**
 * Placeholder panel. Suggestions and trending topics are computed from real connections and posts,
 * which are built in later phases, so nothing is invented here.
 */
function Panel({ title, icon, message }: PanelProps) {
  return (
    <Card padded={false} className="p-5">
      <CardHeader title={title} className="mb-3" />
      <div className="flex items-start gap-3 rounded-xl bg-surface-muted p-4">
        <Icon name={icon} size={20} className="mt-0.5 shrink-0 text-accent" />
        <p className="text-sm leading-relaxed text-ink-muted">{message}</p>
      </div>
    </Card>
  );
}

export function RightSidebar() {
  return (
    <aside aria-label="Suggestions and trending" className="space-y-5">
      <Panel
        title="People you may know"
        icon="userPlus"
        message="Connection suggestions will appear here once networking is available."
      />
      <Panel
        title="Trending topics"
        icon="hash"
        message="Topics gaining momentum across HypeWise will appear here once the feed is live."
      />
    </aside>
  );
}
