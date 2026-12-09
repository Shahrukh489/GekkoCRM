import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DetailRow } from '@/components/common/page';
import { Timeline } from '@/components/crm/timeline';
import { EntityTasks } from '@/components/crm/task-list';
import { useAuth } from '@/hooks/use-auth';
import { useStages, useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDate, formatDateTime, formatMoney, fullName } from '@/lib/format';
import { weightedValue } from '@/lib/pipeline';
import { DealFormDialog } from './deal-form-dialog';

export function DealSheet({ dealId, onClose }: { dealId: string | null; onClose: () => void }) {
  const { can, timeZone } = useAuth();
  const { data: stages = [] } = useStages();
  const { data: team = [] } = useTeam();

  const { data, isLoading } = useQuery({
    queryKey: ['deals', 'detail', dealId],
    enabled: Boolean(dealId),
    queryFn: async () => {
      const [deal, history] = await Promise.all([
        supabase.from('deals').select('*, lead:leads(id,first_name,last_name,business_name,email), customer:customers(id,name)').eq('id', dealId!).single(),
        supabase.from('deal_stage_history').select('*').eq('deal_id', dealId!).order('changed_at', { ascending: false }),
      ]);
      return { deal: unwrap(deal), history: unwrap(history) };
    },
  });

  const d = data?.deal;
  const stage = stages.find((s) => s.id === d?.stage_id);
  const stageName = (id: string | null) => stages.find((s) => s.id === id)?.name ?? '—';

  return (
    <Sheet open={Boolean(dealId)} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {isLoading || !d ? (
          <div className="space-y-3 p-6"><SheetTitle className="sr-only">Loading deal</SheetTitle><div className="h-6 w-48 animate-pulse rounded bg-muted" /><div className="h-40 animate-pulse rounded bg-muted" /></div>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="pr-8">{d.title}</SheetTitle>
              <SheetDescription>{stage?.name} · {d.probability ?? stage?.probability ?? 0}% probability</SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-8">
              {can('sales') && <DealFormDialog deal={d} trigger={<Button variant="outline" size="sm"><Pencil /> Edit deal</Button>} />}
              <dl>
                <DetailRow label="Linked to">
                  {d.customer ? <Link className="hover:underline" to={`/customers/${d.customer.id}`}>{d.customer.name} (customer)</Link>
                    : d.lead ? <Link className="hover:underline" to={`/leads/${d.lead.id}`}>{fullName(d.lead)} (lead)</Link> : '—'}
                </DetailRow>
                <DetailRow label="One-time value">{formatMoney(d.value_cents)}</DetailRow>
                <DetailRow label="Recurring">{d.mrr_cents ? `${formatMoney(d.mrr_cents)}/mo` : '—'}</DetailRow>
                <DetailRow label="Weighted value">{formatMoney(weightedValue(d, stage?.probability ?? 0))}</DetailRow>
                <DetailRow label="Expected close">{formatDate(d.expected_close_date, timeZone)}</DetailRow>
                <DetailRow label="Salesperson">{team.find((t) => t.id === d.owner_id)?.full_name ?? '—'}</DetailRow>
                <DetailRow label="Next action">{d.next_action}</DetailRow>
                <DetailRow label="Follow-up">{formatDateTime(d.follow_up_at, timeZone)}</DetailRow>
                {d.lost_reason && <DetailRow label="Lost reason">{d.lost_reason}</DetailRow>}
                {d.won_at && <DetailRow label="Won">{formatDateTime(d.won_at, timeZone)}</DetailRow>}
              </dl>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Stage history</h3>
                <ol className="space-y-1.5 text-sm">
                  {data.history.map((h) => (
                    <li key={h.id} className="flex justify-between gap-2">
                      <span>{h.from_stage_id ? `${stageName(h.from_stage_id)} → ` : 'Created in '}{stageName(h.to_stage_id)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(h.changed_at, timeZone)}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div><h3 className="mb-2 text-sm font-semibold">Tasks</h3><EntityTasks entity={{ deal_id: d.id }} /></div>
              <div><h3 className="mb-2 text-sm font-semibold">Activity & notes</h3><Timeline entity={{ deal_id: d.id }} /></div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
