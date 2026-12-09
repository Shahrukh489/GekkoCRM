import { Flame, Snowflake, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CUSTOMER_STATUSES, LEAD_STATUSES, PROJECT_STATUSES, TASK_PRIORITIES, labelFor } from '@/lib/constants';
import { cn } from '@/lib/utils';

const TEMP = {
  hot: { icon: Flame, cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20', label: 'Hot' },
  warm: { icon: Sun, cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20', label: 'Warm' },
  cold: { icon: Snowflake, cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20', label: 'Cold' },
} as const;

export function TemperatureBadge({ value, score }: { value: string; score?: number }) {
  const t = TEMP[value as keyof typeof TEMP] ?? TEMP.cold;
  return (
    <Badge variant="outline" className={cn('gap-1 font-medium', t.cls)}>
      <t.icon className="size-3" aria-hidden />
      {t.label}
      {score !== undefined && <span className="tabular opacity-70">{score}</span>}
    </Badge>
  );
}

const LEAD_STATUS_CLS: Record<string, string> = {
  new: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  attempted_contact: 'bg-zinc-500/10 text-zinc-700 dark:text-zinc-300',
  contacted: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  qualified: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  unqualified: 'bg-zinc-500/10 text-zinc-500',
  converted: 'bg-emerald-600/15 text-emerald-800 dark:text-emerald-200',
};

export function LeadStatusBadge({ value }: { value: string }) {
  return <Badge variant="secondary" className={cn('font-medium', LEAD_STATUS_CLS[value])}>{labelFor(LEAD_STATUSES, value)}</Badge>;
}

const CUSTOMER_CLS: Record<string, string> = {
  active: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  pending_payment: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  paused: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
  churned: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
};

export function CustomerStatusBadge({ value }: { value: string }) {
  return <Badge variant="secondary" className={cn('font-medium', CUSTOMER_CLS[value])}>{labelFor(CUSTOMER_STATUSES, value)}</Badge>;
}

export function ProjectStatusBadge({ value }: { value: string }) {
  return <Badge variant="outline" className="font-normal">{labelFor(PROJECT_STATUSES, value)}</Badge>;
}

const PRIORITY_CLS: Record<string, string> = {
  urgent: 'text-rose-600 dark:text-rose-400',
  high: 'text-amber-600 dark:text-amber-400',
  medium: 'text-muted-foreground',
  low: 'text-muted-foreground/70',
};

export function PriorityLabel({ value }: { value: string }) {
  return <span className={cn('text-xs font-medium', PRIORITY_CLS[value])}>{labelFor(TASK_PRIORITIES, value)}</span>;
}
