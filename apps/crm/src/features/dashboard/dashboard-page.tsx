import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CalendarClock, Flame, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorState, PageHeader, Section } from '@/components/common/page';
import { StatCard } from '@/components/common/stat-card';
import { NativeSelect } from '@/components/common/form';
import { TemperatureBadge } from '@/components/common/badges';
import { useAuth } from '@/hooks/use-auth';
import { supabase, unwrap } from '@/lib/supabase';
import { RANGE_LABELS, resolveRange, type RangePreset } from '@/lib/date-ranges';
import { formatDateTime, formatMoney, formatNumber, formatPercent, fullName } from '@/lib/format';
import { LEAD_SOURCES, labelFor } from '@/lib/constants';
import type { DashboardMetrics } from '@/lib/types';

const PRESETS = Object.entries(RANGE_LABELS).map(([value, label]) => ({ value, label }));

function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: { value: number }[]; label?: string; unit: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md">
      <p className="text-muted-foreground">{label}</p>
      <p className="tabular font-semibold">{formatNumber(payload[0].value)} {unit}</p>
    </div>
  );
}

export function DashboardPage() {
  const { timeZone, profile } = useAuth();
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [showTable, setShowTable] = useState(false);

  const range = useMemo(() => resolveRange(preset, timeZone, new Date(), custom), [preset, timeZone, custom]);

  const metrics = useQuery({
    queryKey: ['dashboard', range.from.toISOString(), range.to.toISOString(), timeZone],
    queryFn: async () => unwrap(await supabase.rpc('dashboard_metrics', {
      p_from: range.from.toISOString(), p_to: range.to.toISOString(), p_tz: timeZone,
    })) as unknown as DashboardMetrics,
  });

  const attention = useQuery({
    queryKey: ['dashboard', 'attention'],
    queryFn: async () => {
      const [tasks, hot] = await Promise.all([
        supabase.from('tasks').select('id,title,due_at,priority,lead_id,customer_id')
          .in('status', ['open', 'in_progress']).lt('due_at', new Date(Date.now() + 864e5).toISOString())
          .order('due_at').limit(8),
        supabase.from('leads').select('id,first_name,last_name,business_name,email,score,temperature,requested_service,last_contacted_at')
          .is('deleted_at', null).is('merged_into_id', null).eq('temperature', 'hot')
          .not('status', 'in', '(converted,unqualified)').order('score', { ascending: false }).limit(6),
      ]);
      return { tasks: unwrap(tasks), hot: unwrap(hot) };
    },
  });

  const m = metrics.data;
  const loading = metrics.isLoading;
  const byDay = (m?.leads.by_day ?? []).map((d) => ({
    ...d,
    label: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d.day}T00:00:00Z`)),
  }));
  const bySource = (m?.leads.by_source ?? []).map((s) => ({ ...s, label: labelFor(LEAD_SOURCES, s.source) }));

  return (
    <>
      <PageHeader
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`}
        description="Live figures from your CRM. Comparisons are against the previous period of equal length."
        actions={
          <>
            <NativeSelect aria-label="Date range" options={PRESETS} value={preset} onChange={(e) => setPreset(e.target.value as RangePreset)} className="w-40" />
            {preset === 'custom' && (
              <>
                <Input type="date" aria-label="From" className="w-36" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
                <Input type="date" aria-label="To" className="w-36" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
              </>
            )}
          </>
        }
      />

      {metrics.error ? (
        <ErrorState error={metrics.error} onRetry={() => metrics.refetch()} />
      ) : (
        <div className="space-y-6">
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Leads</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
              <StatCard loading={loading} label="Leads in period" value={formatNumber(m?.leads.in_period)} current={m?.leads.in_period} previous={m?.leads.previous} />
              <StatCard loading={loading} label="New today" value={formatNumber(m?.leads.today)} />
              <StatCard loading={loading} label="This week / month" value={`${formatNumber(m?.leads.this_week)} / ${formatNumber(m?.leads.this_month)}`} />
              <StatCard loading={loading} label="Total leads" value={formatNumber(m?.leads.total)} />
              <StatCard loading={loading} label="Qualified" value={formatNumber(m?.leads.qualified)} current={m?.leads.qualified} previous={m?.leads.qualified_previous} />
              <StatCard loading={loading} label="Conversion rate" value={formatPercent(m?.leads.conversion_rate)}
                current={m?.leads.conversion_rate} previous={m?.leads.conversion_rate_previous} />
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sales & customers</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
              <StatCard loading={loading} label="Pipeline value" value={formatMoney(m?.pipeline.value_cents, 'USD', { compact: true })}
                hint={`${formatNumber(m?.pipeline.open_deals)} open deals · one-time + 12× MRR`} />
              <StatCard loading={loading} label="Weighted pipeline" value={formatMoney(m?.pipeline.weighted_value_cents, 'USD', { compact: true })}
                estimated hint="Pipeline value × closing probability per stage" />
              <StatCard loading={loading} label="Deals won" value={formatNumber(m?.pipeline.won)} current={m?.pipeline.won} previous={m?.pipeline.won_previous} />
              <StatCard loading={loading} label="Active customers" value={formatNumber(m?.customers.active)} />
              <StatCard loading={loading} label="Contracted MRR" value={formatMoney(m?.customers.contracted_mrr_cents)}
                estimated hint="Sum of monthly prices on active customers. Collected MRR arrives with Stripe (Phase 2)." />
              <StatCard loading={loading} label="Churned customers" value={formatNumber(m?.customers.churned)} current={m?.customers.churned}
                previous={m?.customers.churned_previous} invert />
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Revenue & marketing</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
              {['Collected revenue', 'Outstanding invoices', 'Collected MRR / ARR'].map((l) => (
                <StatCard key={l} label={l} value={null} unavailable={m?.revenue.reason ?? 'Stripe not connected'} loading={loading} />
              ))}
              {['Ad spend', 'Cost per lead / CAC', 'ROAS & profit'].map((l) => (
                <StatCard key={l} label={l} value={null} unavailable={m?.marketing.reason ?? 'No ad spend recorded'} loading={loading} />
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Section className="lg:col-span-2" title="New leads per day"
              actions={<Button variant="ghost" size="xs" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable}><Table2 /> {showTable ? 'Chart' : 'Table'}</Button>}>
              {loading ? <div className="h-64 animate-pulse rounded bg-muted" /> : showTable ? (
                <div className="max-h-64 overflow-auto text-sm">
                  <table className="w-full"><thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">Leads</th></tr></thead>
                    <tbody>{byDay.map((d) => <tr key={d.day} className="border-t"><td className="py-1">{d.label}</td><td className="tabular py-1 text-right">{d.count}</td></tr>)}</tbody></table>
                </div>
              ) : byDay.every((d) => d.count === 0) ? (
                <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No leads in this period yet.</p>
              ) : (
                <div className="h-64" role="img" aria-label={`Bar chart of new leads per day, ${m?.leads.in_period ?? 0} total`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byDay} margin={{ top: 8, right: 4, left: -20, bottom: 0 }} barCategoryGap={2}>
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} minTickGap={24} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
                      <Tooltip cursor={{ fill: 'var(--accent)' }} content={<ChartTooltip unit="leads" />} />
                      <Bar dataKey="count" fill="var(--chart-series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Section>

            <Section title="Lead sources">
              {loading ? <div className="h-64 animate-pulse rounded bg-muted" /> : bySource.length === 0 ? (
                <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No leads in this period.</p>
              ) : (
                <ul className="space-y-3" aria-label="Leads by source">
                  {bySource.map((s) => {
                    const max = Math.max(...bySource.map((x) => x.count));
                    return (
                      <li key={s.source} title={`${s.label}: ${s.count}`}>
                        <div className="mb-1 flex justify-between text-sm"><span>{s.label}</span><span className="tabular text-muted-foreground">{s.count}</span></div>
                        <div className="h-2 rounded-full bg-muted">
                          <div className="h-2 rounded-full" style={{ width: `${(s.count / max) * 100}%`, background: 'var(--chart-series-1)' }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Needs attention" actions={<Link to="/tasks" className="text-xs text-muted-foreground hover:text-foreground">All tasks →</Link>}>
              <div className="mb-3 flex flex-wrap gap-4 text-sm">
                <span className="inline-flex items-center gap-1.5"><AlertCircle className="size-4 text-destructive" /> <b className="tabular">{m?.tasks.overdue ?? '—'}</b> overdue follow-ups</span>
                <span className="inline-flex items-center gap-1.5"><CalendarClock className="size-4 text-muted-foreground" /> <b className="tabular">{m?.tasks.upcoming_meetings ?? '—'}</b> appointments in 7 days</span>
              </div>
              {attention.data?.tasks.length ? (
                <ul className="divide-y text-sm">
                  {attention.data.tasks.map((t) => {
                    const overdue = t.due_at && new Date(t.due_at) < new Date();
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                        <Link to={t.lead_id ? `/leads/${t.lead_id}` : t.customer_id ? `/customers/${t.customer_id}` : `/tasks?task=${t.id}`} className="truncate hover:underline">{t.title}</Link>
                        <span className={overdue ? 'shrink-0 text-xs font-medium text-destructive' : 'shrink-0 text-xs text-muted-foreground'}>
                          {overdue ? 'Overdue · ' : ''}{formatDateTime(t.due_at, timeZone, { year: undefined })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Nothing due in the next 24 hours.</p>}
            </Section>

            <Section title="Hottest open leads" actions={<Flame className="size-4 text-rose-500" />}>
              {attention.data?.hot.length ? (
                <ul className="divide-y text-sm">
                  {attention.data.hot.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <Link to={`/leads/${l.id}`} className="font-medium hover:underline">{fullName(l)}</Link>
                        <p className="truncate text-xs text-muted-foreground">{[l.business_name, l.requested_service].filter(Boolean).join(' · ')}</p>
                      </div>
                      <TemperatureBadge value={l.temperature} score={l.score} />
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">No hot leads right now.</p>}
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
