import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DebouncedInput, Field, NativeSelect } from '@/components/common/form';
import { useAuth } from '@/hooks/use-auth';
import { useSetting, useStages, useTeam } from '@/hooks/use-data';
import { phoneSearchFilter } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { centsToInput, fullName, isoToLocalInput, localInputToIso, parseMoneyToCents } from '@/lib/format';
import type { Deal } from '@/lib/types';

type Link = { kind: 'lead' | 'customer'; id: string; label: string } | null;

function EntityPicker({ value, onChange }: { value: Link; onChange: (v: Link) => void }) {
  const [term, setTerm] = useState('');
  const t = term.replace(/[,()*%\\:"']/g, ' ').trim();
  const { data = [] } = useQuery({
    queryKey: ['entity-picker', t],
    enabled: t.length >= 2,
    queryFn: async () => {
      const [leads, customers] = await Promise.all([
        supabase.from('leads').select('id,first_name,last_name,business_name,email').is('merged_into_id', null).is('deleted_at', null)
          .or(`first_name.ilike.*${t}*,last_name.ilike.*${t}*,email.ilike.*${t}*,business_name.ilike.*${t}*${phoneSearchFilter(term)}`).limit(5),
        supabase.from('customers').select('id,name,email').is('deleted_at', null).or(`name.ilike.*${t}*,email.ilike.*${t}*${phoneSearchFilter(term)}`).limit(5),
      ]);
      return [
        ...unwrap(customers).map((c) => ({ kind: 'customer' as const, id: c.id, label: c.name, sub: c.email })),
        ...unwrap(leads).map((l) => ({ kind: 'lead' as const, id: l.id, label: fullName(l), sub: [l.business_name, l.email].filter(Boolean).join(' · ') })),
      ];
    },
  });
  if (value) {
    return (
      <div className="flex h-9 items-center justify-between rounded-md border px-3 text-sm">
        <span className="truncate"><span className="text-muted-foreground">{value.kind === 'lead' ? 'Lead' : 'Customer'}:</span> {value.label}</span>
        <Button type="button" variant="ghost" size="icon-xs" aria-label="Change" onClick={() => onChange(null)}><X /></Button>
      </div>
    );
  }
  return (
    <div className="relative">
      <DebouncedInput value={term} onDebouncedChange={setTerm} placeholder="Search leads or customers…" aria-label="Link to lead or customer" />
      {data.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-md">
          {data.map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => onChange({ kind: r.kind, id: r.id, label: r.label })}>
                {r.label} <span className="text-xs text-muted-foreground">· {r.kind}{r.sub ? ` · ${r.sub}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface DealDefaults { lead_id?: string; customer_id?: string; title?: string; value_cents?: number; stage_id?: string }

export function DealFormDialog({ deal, defaults, trigger, open, onOpenChange }: {
  deal?: Deal; defaults?: DealDefaults; trigger?: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void;
}) {
  const { profile, timeZone } = useAuth();
  const { data: stages = [] } = useStages();
  const { data: team = [] } = useTeam();
  const { data: lostReasons } = useSetting<string[]>('lost_reasons');
  const qc = useQueryClient();
  const [internal, setInternal] = useState(false);
  const isOpen = open ?? internal;
  const setOpen = onOpenChange ?? setInternal;

  const init = () => ({
    title: deal?.title ?? defaults?.title ?? '',
    stage_id: deal?.stage_id ?? defaults?.stage_id ?? '',
    value: centsToInput(deal?.value_cents ?? defaults?.value_cents ?? null),
    mrr: centsToInput(deal?.mrr_cents ?? null),
    probability: deal?.probability?.toString() ?? '',
    expected_close_date: deal?.expected_close_date ?? '',
    owner_id: deal?.owner_id ?? profile?.id ?? '',
    next_action: deal?.next_action ?? '',
    follow_up_at: isoToLocalInput(deal?.follow_up_at, timeZone),
    lost_reason: deal?.lost_reason ?? '',
  });
  const [f, setF] = useState(init);
  const [link, setLink] = useState<Link>(null);

  // Reset the form each time the dialog opens (intentionally keyed on open only).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { if (isOpen) { setF(init()); setLink(null); } }, [isOpen]); // reset on open

  const fixedLink = deal?.lead_id || deal?.customer_id || defaults?.lead_id || defaults?.customer_id;
  const stageId = f.stage_id || stages[0]?.id || '';
  const stage = stages.find((s) => s.id === stageId);

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        title: f.title.trim(),
        stage_id: stageId,
        value_cents: parseMoneyToCents(f.value) ?? 0,
        mrr_cents: parseMoneyToCents(f.mrr) ?? 0,
        probability: f.probability === '' ? null : Math.max(0, Math.min(100, Number(f.probability))),
        expected_close_date: f.expected_close_date || null,
        owner_id: f.owner_id || null,
        next_action: f.next_action.trim() || null,
        follow_up_at: localInputToIso(f.follow_up_at, timeZone),
        lost_reason: stage?.kind === 'lost' ? f.lost_reason || null : null,
      };
      if (deal) return unwrap(await supabase.from('deals').update(row).eq('id', deal.id).select('*').single());
      const linkCols = defaults?.lead_id || defaults?.customer_id
        ? { lead_id: defaults.lead_id ?? null, customer_id: defaults.customer_id ?? null }
        : { lead_id: link?.kind === 'lead' ? link.id : null, customer_id: link?.kind === 'customer' ? link.id : null };
      return unwrap(await supabase.from('deals').insert({ ...row, ...linkCols, position: Date.now() / 1000 }).select('*').single());
    },
    onSuccess: (saved) => {
      toast.success(deal ? 'Deal updated' : 'Deal created');
      if (saved.won_at && !deal?.won_at) toast.success('Closed won — customer record linked');
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['lead'] });
      qc.invalidateQueries({ queryKey: ['customer'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!fixedLink && !link) return toast.error('Link the deal to a lead or customer');
    if (stage?.kind === 'lost' && !f.lost_reason) return toast.error('Choose a lost reason');
    save.mutate();
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{deal ? 'Edit deal' : 'New deal'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Deal name" htmlFor="d-title"><Input id="d-title" required value={f.title} onChange={set('title')} /></Field>
          {!fixedLink && <Field label="Lead or customer"><EntityPicker value={link} onChange={setLink} /></Field>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Stage" htmlFor="d-stage"><NativeSelect id="d-stage" options={stages.map((s) => ({ value: s.id, label: s.name }))} value={stageId} onChange={set('stage_id')} /></Field>
            <Field label="Close probability (%)" htmlFor="d-prob" hint={`Blank = stage default (${stage?.probability ?? 0}%)`}>
              <Input id="d-prob" type="number" min={0} max={100} value={f.probability} onChange={set('probability')} />
            </Field>
            <Field label="One-time value ($)" htmlFor="d-val"><Input id="d-val" inputMode="decimal" value={f.value} onChange={set('value')} /></Field>
            <Field label="Monthly recurring ($/mo)" htmlFor="d-mrr"><Input id="d-mrr" inputMode="decimal" value={f.mrr} onChange={set('mrr')} /></Field>
            <Field label="Expected close" htmlFor="d-close"><Input id="d-close" type="date" value={f.expected_close_date} onChange={set('expected_close_date')} /></Field>
            <Field label="Salesperson" htmlFor="d-owner">
              <NativeSelect id="d-owner" placeholder="Unassigned" options={team.filter((t) => t.is_active).map((t) => ({ value: t.id, label: t.full_name || t.email }))} value={f.owner_id} onChange={set('owner_id')} />
            </Field>
            <Field label="Next action" htmlFor="d-next"><Input id="d-next" value={f.next_action} onChange={set('next_action')} /></Field>
            <Field label={`Follow-up (${zoneName(timeZone)})`} htmlFor="d-fu"><Input id="d-fu" type="datetime-local" value={f.follow_up_at} onChange={set('follow_up_at')} /></Field>
          </div>
          {stage?.kind === 'lost' && (
            <Field label="Lost reason" htmlFor="d-lost">
              <NativeSelect id="d-lost" placeholder="Choose…" options={(lostReasons ?? []).map((r) => ({ value: r, label: r }))} value={f.lost_reason} onChange={set('lost_reason')} />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !f.title.trim()}>{deal ? 'Save' : 'Create deal'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
