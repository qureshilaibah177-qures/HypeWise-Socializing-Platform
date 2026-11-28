import { useId } from 'react';

interface Node {
  x: number;
  y: number;
  r: number;
  tone: 'primary' | 'secondary' | 'soft';
}

const nodes: Node[] = [
  { x: 260, y: 230, r: 34, tone: 'primary' },
  { x: 120, y: 120, r: 22, tone: 'secondary' },
  { x: 410, y: 110, r: 26, tone: 'secondary' },
  { x: 440, y: 300, r: 20, tone: 'soft' },
  { x: 290, y: 400, r: 24, tone: 'secondary' },
  { x: 110, y: 330, r: 19, tone: 'soft' },
  { x: 60, y: 220, r: 12, tone: 'soft' },
  { x: 350, y: 30, r: 11, tone: 'soft' },
  { x: 500, y: 200, r: 12, tone: 'soft' },
];

/** [from, to] indexes into `nodes`. */
const edges: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [0, 5],
  [1, 6],
  [1, 5],
  [2, 7],
  [2, 8],
  [3, 8],
  [3, 4],
  [4, 5],
];

/**
 * Decorative network graph for the hero. Purely illustrative: it carries no data and is hidden from assistive tech.
 * Colours come from CSS variables so it adapts to the active theme.
 */
export function NetworkIllustration({ className }: { className?: string }) {
  const glowId = useId();
  const lineId = useId();

  return (
    <svg viewBox="0 0 560 440" className={className} fill="none" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2878E8" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#2878E8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#174B87" />
          <stop offset="100%" stopColor="#2878E8" />
        </linearGradient>
      </defs>

      <circle cx="260" cy="230" r="210" fill={`url(#${glowId})`} />
      <circle cx="260" cy="230" r="150" stroke="var(--line-strong)" strokeDasharray="3 9" strokeLinecap="round" />
      <circle cx="260" cy="230" r="205" stroke="var(--line)" strokeDasharray="2 10" strokeLinecap="round" />

      {edges.map(([from, to], index) => {
        const a = nodes[from]!;
        const b = nodes[to]!;
        return (
          <line
            key={index}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={`url(#${lineId})`}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="6 8"
            opacity="0.7"
            className="animate-dash"
          />
        );
      })}

      {nodes.map((node, index) => (
        <g key={index}>
          <circle cx={node.x} cy={node.y} r={node.r + 8} fill="var(--accent-soft)" opacity="0.9" />
          <circle
            cx={node.x}
            cy={node.y}
            r={node.r}
            fill={node.tone === 'soft' ? 'var(--surface)' : node.tone === 'primary' ? '#2878E8' : '#174B87'}
            stroke={node.tone === 'soft' ? 'var(--accent)' : '#EAF2FF'}
            strokeWidth={node.tone === 'soft' ? 2.5 : 3}
          />
          {node.tone !== 'soft' && (
            <>
              <circle cx={node.x} cy={node.y - node.r * 0.22} r={node.r * 0.3} fill="#EAF2FF" />
              <path
                d={`M${node.x - node.r * 0.56} ${node.y + node.r * 0.52}a${node.r * 0.56} ${node.r * 0.42} 0 0 1 ${node.r * 1.12} 0`}
                fill="#EAF2FF"
              />
            </>
          )}
        </g>
      ))}
    </svg>
  );
}
