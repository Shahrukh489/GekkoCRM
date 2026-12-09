import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, KanbanSquare, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/page';
import { NativeSelect } from '@/components/common/form';
import { useAuth } from '@/hooks/use-auth';
import { useSetting, useStages, useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDate, formatMoney, initials } from '@/lib/format';
import { STAGE_COLORS } from '@/lib/constants';
import { dealContractValue, positionBetween, weightedValue } from '@/lib/pipeline';
import { cn } from '@/lib/utils';
import type { Deal, Stage } from '@/lib/types';
import { DealFormDialog } from './deal-form-dialog';
import { DealSheet } from './deal-sheet';

export type BoardDeal = Deal & {
  lead: { first_name: string | null; last_name: string | null; business_name: string | null } | null;
  customer: { name: string } | null;
};

function DealCard({ deal, overlay, onOpen }: { deal: BoardDeal; overlay?: boolean; onOpen?: () => void }) {
  const { timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id, data: { type: 'deal', stageId: deal.stage_id } });
  const owner = team.find((t) => t.id === deal.owner_id);
  const who = deal.customer?.name ?? deal.lead?.business_name ?? [deal.lead?.first_name, deal.lead?.last_name].filter(Boolean).join(' ');
  const overdue = deal.follow_up_at && new Date(deal.follow_up_at) < new Date();
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => { listeners?.onKeyDown?.(e); if (e.key === 'Enter') onOpen?.(); }}
      className={cn('cursor-grab rounded-lg border bg-card p-3 text-left shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing',
        isDragging && !overlay && 'opacity-30', overlay && 'rotate-1 shadow-lg')}
      aria-label={`${deal.title}. Press space to move.`}
    >
      <p className="text-sm font-medium leading-snug">{deal.title}</p>
      {who && <p className="mt-0.5 truncate text-xs text-muted-foreground">{who}</p>}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="tabular text-sm font-semibold">
          {formatMoney(deal.value_cents)}{deal.mrr_cents > 0 && <span className="text-xs font-normal text-muted-foreground"> +{formatMoney(deal.mrr_cents)}/mo</span>}
        </span>
        {owner && <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium" title={owner.full_name || owner.email}>{initials(owner.full_name || owner.email)}</span>}
      </div>
      {(deal.next_action || deal.follow_up_at) && (
        <p className={cn('mt-2 flex items-center gap-1 text-xs text-muted-foreground', overdue && 'text-destructive')}>
          <CalendarDays className="size-3" />{deal.next_action ?? 'Follow up'}{deal.follow_up_at && ` · ${formatDate(deal.follow_up_at, timeZone)}`}
        </p>
      )}
    </div>
  );
}

function Column({ stage, deals, onOpen }: { stage: Stage; deals: BoardDeal[]; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `stage:${stage.id}`, data: { type: 'stage', stageId: stage.id } });
  const total = deals.reduce((s, d) => s + dealContractValue(d), 0);
  const weighted = deals.reduce((s, d) => s + weightedValue(d, stage.probability), 0);
  return (
    <section className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/50" aria-label={`${stage.name}, ${deals.length} deal${deals.length === 1 ? '' : 's'}`}>
      <header className="px-3 pb-2 pt-3">
        <div className="flex items-center gap-2">
          <span className={cn('size-2 rounded-full', STAGE_COLORS[stage.color] ?? 'bg-zinc-400')} />
          <h2 className="text-sm font-semibold">{stage.name}</h2>
          <span className="rounded-full bg-background px-1.5 text-xs text-muted-foreground">{deals.length}</span>
          <span className="ml-auto text-xs text-muted-foreground">{stage.probability}%</span>
        </div>
        <p className="tabular mt-1 text-xs text-muted-foreground">
          {formatMoney(total, 'USD', { compact: true })}{stage.kind === 'open' && ` · weighted ${formatMoney(weighted, 'USD', { compact: true })}`}
        </p>
      </header>
      <div ref={setNodeRef} className={cn('flex min-h-24 flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors', isOver && 'bg-primary/5')}>
        <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
          {deals.map((d) => <DealCard key={d.id} deal={d} onOpen={() => onOpen(d.id)} />)}
        </SortableContext>
      </div>
    </section>
  );
}

export function PipelinePage() {
  const { can } = useAuth();
  const { data: team = [] } = useTeam();
  const stages = useStages();
  const { data: lostReasons } = useSetting<string[]>('lost_reasons');
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [owner, setOwner] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingLost, setPendingLost] = useState<{ id: string; stageId: string; position: number } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const openDeal = params.get('deal');

  const deals = useQuery({
    queryKey: ['deals', 'board'],
    queryFn: async () => unwrap(await supabase.from('deals')
      .select('*, lead:leads(first_name,last_name,business_name), customer:customers(name)')
      .is('deleted_at', null).order('position')) as unknown as BoardDeal[],
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const visible = useMemo(() => (deals.data ?? []).filter((d) => !owner || d.owner_id === owner), [deals.data, owner]);
  const byStage = useMemo(() => {
    const m = new Map<string, BoardDeal[]>();
    for (const s of stages.data ?? []) m.set(s.id, []);
    for (const d of visible) m.get(d.stage_id)?.push(d);
    return m;
  }, [visible, stages.data]);

  const move = useMutation({
    mutationFn: async (v: { id: string; stageId: string; position: number; lost_reason?: string; fromStageId?: string }) =>
      unwrap(await supabase.from('deals').update({ stage_id: v.stageId, position: v.position, ...(v.lost_reason ? { lost_reason: v.lost_reason } : {}) })
        .eq('id', v.id).select('won_at').single()),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ['deals', 'board'] });
      const prev = qc.getQueryData<BoardDeal[]>(['deals', 'board']);
      qc.setQueryData<BoardDeal[]>(['deals', 'board'], (old) =>
        (old ?? []).map((d) => (d.id === v.id ? { ...d, stage_id: v.stageId, position: v.position } : d)).sort((a, b) => a.position - b.position));
      return { prev };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(['deals', 'board'], ctx.prev); toast.error(e.message); },
    onSuccess: (res, v) => {
      const stage = stages.data?.find((s) => s.id === v.stageId);
      if (stage?.kind === 'won' && res.won_at) toast.success('Closed won! Customer record created or linked. Revenue counts once payment is confirmed.');
      else if (stage && v.fromStageId !== v.stageId) toast(`Moved to ${stage.name}`);
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['deals'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); },
  });

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over || !can('sales')) return;
    const deal = deals.data?.find((d) => d.id === active.id);
    if (!deal) return;
    const overData = over.data.current as { type: string; stageId: string } | undefined;
    const targetStage = overData?.stageId ?? deal.stage_id;
    const column = (byStage.get(targetStage) ?? []).filter((d) => d.id !== deal.id);
    const index = overData?.type === 'deal' ? Math.max(0, column.findIndex((d) => d.id === over.id)) : column.length;
    const position = positionBetween(column.map((d) => d.position), index);
    if (targetStage === deal.stage_id && Math.abs(position - deal.position) < 1e-9) return;
    const stage = stages.data?.find((s) => s.id === targetStage);
    if (stage?.kind === 'lost' && targetStage !== deal.stage_id) {
      setLostReason('');
      setPendingLost({ id: deal.id, stageId: targetStage, position });
      return;
    }
    move.mutate({ id: deal.id, stageId: targetStage, position, fromStageId: deal.stage_id });
  }

  const openStages = (stages.data ?? []).filter((s) => s.kind === 'open');
  const totals = visible.filter((d) => openStages.some((s) => s.id === d.stage_id));
  const pipelineTotal = totals.reduce((s, d) => s + dealContractValue(d), 0);
  const weightedTotal = totals.reduce((s, d) => s + weightedValue(d, openStages.find((x) => x.id === d.stage_id)?.probability ?? 0), 0);
  const active = deals.data?.find((d) => d.id === activeId);

  return (
    <>
      <PageHeader
        title="Sales Pipeline"
        description={deals.data ? `${totals.length} open deal${totals.length === 1 ? '' : 's'} · ${formatMoney(pipelineTotal, 'USD', { compact: true })} pipeline · ${formatMoney(weightedTotal, 'USD', { compact: true })} weighted` : undefined}
        actions={
          <>
            <NativeSelect aria-label="Salesperson" placeholder="All salespeople" className="w-44" value={owner} onChange={(e) => setOwner(e.target.value)}
              options={team.map((t) => ({ value: t.id, label: t.full_name || t.email }))} />
            {can('sales') && <DealFormDialog trigger={<Button size="sm"><Plus /> New deal</Button>} />}
          </>
        }
      />
      {deals.error || stages.error ? <ErrorState error={deals.error ?? stages.error} onRetry={() => deals.refetch()} /> :
        deals.isLoading || stages.isLoading ? (
          <div className="flex gap-3 overflow-hidden">{[0, 1, 2, 3].map((i) => <div key={i} className="h-96 w-72 shrink-0 animate-pulse rounded-xl bg-muted" />)}</div>
        ) : !deals.data?.length ? (
          <EmptyState icon={KanbanSquare} title="No deals yet" description="Create a deal from a lead, or add one here."
            action={can('sales') ? <DealFormDialog trigger={<Button size="sm"><Plus /> New deal</Button>} /> : undefined} />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCorners}
            onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
            <div className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6">
              {(stages.data ?? []).map((s) => <Column key={s.id} stage={s} deals={byStage.get(s.id) ?? []} onOpen={(id) => setParams({ deal: id })} />)}
            </div>
            <DragOverlay>{active ? <DealCard deal={active} overlay /> : null}</DragOverlay>
          </DndContext>
        )}

      <Dialog open={Boolean(pendingLost)} onOpenChange={(o) => { if (!o) setPendingLost(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Why was this deal lost?</DialogTitle>
            <DialogDescription>Lost reasons feed your win/loss reporting.</DialogDescription>
          </DialogHeader>
          <NativeSelect aria-label="Lost reason" placeholder="Choose a reason…" value={lostReason} onChange={(e) => setLostReason(e.target.value)}
            options={(lostReasons ?? []).map((r) => ({ value: r, label: r }))} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingLost(null)}>Cancel</Button>
            <Button disabled={!lostReason} onClick={() => { move.mutate({ ...pendingLost!, lost_reason: lostReason }); setPendingLost(null); }}>Mark as lost</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DealSheet dealId={openDeal} onClose={() => setParams({})} />
    </>
  );
}
