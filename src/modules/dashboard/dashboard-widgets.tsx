import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Shared chart styling so every widget reads as one system. */
export const CHART_TOOLTIP_STYLE = {
  background: 'oklch(0.2 0.02 265)',
  border: 'none',
  borderRadius: 10,
  color: 'white',
  fontSize: 12,
  padding: '4px 10px',
  boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.4)',
} as const;

export const CHART_COLORS = {
  blue: 'var(--primary)',
  orange: 'var(--orange)',
  amber: 'oklch(0.84 0.15 88)',
  slate: 'oklch(0.72 0.02 265)',
  cyan: 'oklch(0.72 0.12 205)',
  grid: 'var(--border)',
  axis: 'var(--muted-foreground)',
} as const;

/** White rounded card with a quiet title row, like the reference dashboard. */
export function Panel({
  title,
  subtitle,
  to,
  action,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Optional page this widget drills into. */
  to?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col rounded-3xl p-5 sm:p-6', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="text-[15px] font-semibold leading-relaxed">{title}</h3>
          {subtitle ? (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {action}
          {to ? (
            <Link
              to={to}
              aria-label={typeof title === 'string' ? title : undefined}
              className="flex size-8 items-center justify-center rounded-full border border-border/80 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ArrowUpRight className="size-4" />
            </Link>
          ) : null}
        </div>
      </div>
      {children}
    </Card>
  );
}

/** Small rounded chip, optionally acting as a toggle (range pickers). */
export function Pill({
  children,
  active,
  onClick,
  className,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const classes = cn(
    'inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-medium transition-colors',
    active
      ? 'border-transparent bg-muted text-foreground'
      : 'border-border/80 bg-card text-muted-foreground hover:bg-muted/60',
    className,
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} className={classes}>
      {children}
    </button>
  ) : (
    <span className={classes}>{children}</span>
  );
}

/** Progress bar whose unused remainder is hatched (the "Limits" card). */
export function LimitBar({
  label,
  percent,
  value,
  tone,
}: {
  label: string;
  percent: number;
  value: string;
  tone: 'orange' | 'blue';
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const fill =
    tone === 'orange' ? 'bg-orange text-orange-foreground' : 'bg-primary text-primary-foreground';
  return (
    <div className="min-w-0 flex-1">
      <div
        className="flex h-10 items-stretch gap-1"
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn(
            'flex items-center justify-end rounded-xl px-2.5 text-[11px] font-semibold transition-[width] duration-500',
            fill,
          )}
          style={{ width: `${Math.max(clamped, 8)}%` }}
        >
          <span className="rounded-md bg-white/25 px-1.5 py-0.5">{Math.round(clamped)}%</span>
        </div>
        <div className="bg-hatch min-w-0 flex-1 rounded-xl" />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[13px]">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 font-medium tabular-nums">{value}</span>
      </div>
    </div>
  );
}

/** Row used under charts: label on the left, values on the right. */
export function StatRow({ label, values }: { label: ReactNode; values: ReactNode[] }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/70 py-2.5 text-[13px] first:border-t-0">
      <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      <span className="flex shrink-0 items-center gap-6 font-medium tabular-nums">
        {values.map((value, index) => (
          <span key={index}>{value}</span>
        ))}
      </span>
    </div>
  );
}

/** Grid of squares, one per class: filled + check when attendance was submitted. */
export function SubmissionGrid({
  tiles,
}: {
  tiles: { id: string; label: string; done: boolean }[];
}) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {tiles.map((tile) => (
        <div
          key={tile.id}
          title={tile.label}
          className={cn(
            'flex aspect-square items-center justify-center rounded-lg transition-colors',
            tile.done ? 'bg-primary text-primary-foreground' : 'bg-muted text-transparent',
          )}
        >
          {tile.done ? (
            <Check className="size-3.5" strokeWidth={3} />
          ) : (
            <span className="size-3.5" />
          )}
        </div>
      ))}
    </div>
  );
}

export interface FlowNode {
  id: string;
  label: string;
  value: number;
  color: string;
}

export interface FlowLink {
  from: string;
  to: string;
  value: number;
}

/**
 * Two-column flow diagram (Sankey-style) drawn as plain SVG so it scales with
 * its container and needs no extra dependency.
 */
export function FlowDiagram({
  left,
  right,
  links,
  formatValue,
}: {
  left: FlowNode[];
  right: FlowNode[];
  links: FlowLink[];
  formatValue: (value: number) => string;
}) {
  const W = 640;
  const H = 250;
  const GAP = 12;
  const BAR = 30;
  const total = left.reduce((sum, node) => sum + node.value, 0);
  if (total <= 0) return null;

  const maxNodes = Math.max(left.length, right.length);
  const scale = (H - GAP * (maxNodes - 1)) / total;

  const layout = (nodes: FlowNode[]) => {
    const used =
      nodes.reduce((sum, node) => sum + Math.max(node.value * scale, 3), 0) +
      GAP * (nodes.length - 1);
    let y = (H - used) / 2;
    return nodes.map((node) => {
      const height = Math.max(node.value * scale, 3);
      const placed = { node, y, height };
      y += height + GAP;
      return placed;
    });
  };

  const leftNodes = layout(left);
  const rightNodes = layout(right);
  const leftX = 0;
  const rightX = W - BAR;
  const leftCursor = new Map(leftNodes.map((item) => [item.node.id, item.y]));
  const rightCursor = new Map(rightNodes.map((item) => [item.node.id, item.y]));
  const leftById = new Map(leftNodes.map((item) => [item.node.id, item]));
  const rightById = new Map(rightNodes.map((item) => [item.node.id, item]));

  const paths = links
    .filter((link) => link.value > 0 && leftById.has(link.from) && rightById.has(link.to))
    .map((link, index) => {
      const thickness = link.value * scale;
      const y0 = leftCursor.get(link.from) ?? 0;
      const y1 = rightCursor.get(link.to) ?? 0;
      leftCursor.set(link.from, y0 + thickness);
      rightCursor.set(link.to, y1 + thickness);
      const x0 = leftX + BAR;
      const x1 = rightX;
      const mid = (x0 + x1) / 2;
      const d = `M${x0},${y0} C${mid},${y0} ${mid},${y1} ${x1},${y1} L${x1},${y1 + thickness} C${mid},${y1 + thickness} ${mid},${y0 + thickness} ${x0},${y0 + thickness} Z`;
      return {
        key: `${link.from}-${link.to}-${index}`,
        d,
        from: leftById.get(link.from)!.node.color,
        to: rightById.get(link.to)!.node.color,
      };
    });

  const bar = (item: { node: FlowNode; y: number; height: number }, x: number) => {
    const percent = Math.round((item.node.value / total) * 100);
    return (
      <g key={item.node.id}>
        <rect x={x} y={item.y} width={BAR} height={item.height} rx={8} fill={item.node.color} />
        {item.height >= 18 ? (
          <text
            x={x + BAR / 2}
            y={item.y + item.height / 2 + 3.5}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill="white"
          >
            {percent}%
          </text>
        ) : null}
      </g>
    );
  };

  const tag = (item: { node: FlowNode; y: number; height: number }, side: 'left' | 'right') => {
    const boxW = 138;
    const boxH = 38;
    const x = side === 'left' ? leftX + BAR + 10 : rightX - 10 - boxW;
    const y = Math.min(Math.max(item.y + item.height / 2 - boxH / 2, 0), H - boxH);
    return (
      <g key={`tag-${item.node.id}`} transform={`translate(${x} ${y})`}>
        <rect width={boxW} height={boxH} rx={9} fill="var(--card)" stroke="var(--border)" />
        <text x={10} y={15} fontSize={10} fill="var(--muted-foreground)">
          {item.node.label.length > 22 ? `${item.node.label.slice(0, 21)}…` : item.node.label}
        </text>
        <text x={10} y={30} fontSize={12} fontWeight={600} fill="var(--foreground)">
          {formatValue(item.node.value)}
        </text>
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Flow diagram">
      <defs>
        {paths.map((path) => (
          <linearGradient key={`g-${path.key}`} id={`flow-${path.key}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={path.from} stopOpacity={0.4} />
            <stop offset="100%" stopColor={path.to} stopOpacity={0.4} />
          </linearGradient>
        ))}
      </defs>
      {paths.map((path) => (
        <path key={path.key} d={path.d} fill={`url(#flow-${path.key})`} />
      ))}
      {leftNodes.map((item) => bar(item, leftX))}
      {rightNodes.map((item) => bar(item, rightX))}
      {leftNodes.map((item) => tag(item, 'left'))}
      {rightNodes.map((item) => tag(item, 'right'))}
    </svg>
  );
}
