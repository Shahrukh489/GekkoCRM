import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { percentChange } from '@/lib/format';
import { cn } from '@/lib/utils';

export function StatCard({ label, value, current, previous, hint, estimated, unavailable, invert, loading }: {
  label: string;
  value: ReactNode;
  current?: number | null;
  previous?: number | null;
  hint?: string;
  estimated?: boolean;
  unavailable?: string;
  /** Lower is better (e.g. churn) */
  invert?: boolean;
  loading?: boolean;
}) {
  const change = percentChange(current, previous);
  const good = change === null || change === 0 ? null : invert ? change < 0 : change > 0;
  const Icon = change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        {estimated && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="rounded bg-muted px-1 py-px text-[10px] uppercase tracking-wide">Est.</span>
            </TooltipTrigger>
            <TooltipContent>{hint ?? 'Estimated from CRM data, not confirmed payments'}</TooltipContent>
          </Tooltip>
        )}
      </div>
      {loading ? (
        <div className="mt-2 h-7 w-24 animate-pulse rounded bg-muted" />
      ) : unavailable ? (
        <div className="mt-2">
          <div className="text-2xl font-semibold text-muted-foreground/60">—</div>
          <p className="mt-1 text-xs text-muted-foreground">{unavailable}</p>
        </div>
      ) : (
        <>
          <div className="tabular mt-1.5 text-2xl font-semibold tracking-tight">{value}</div>
          {previous !== undefined && (
            <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <span className={cn('inline-flex items-center gap-0.5 font-medium',
                good === true && 'text-success', good === false && 'text-destructive')}>
                <Icon className="size-3.5" aria-hidden />
                {change === null ? 'n/a' : `${Math.abs(change * 100).toFixed(0)}%`}
              </span>
              <span>vs previous period</span>
            </div>
          )}
          {hint && !estimated && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </>
      )}
    </div>
  );
}
