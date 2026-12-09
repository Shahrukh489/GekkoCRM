import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { NativeSelect } from '@/components/common/form';
import { Section } from '@/components/common/page';
import { supabase, unwrap } from '@/lib/supabase';
import { STAGE_COLORS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { Stage } from '@/lib/types';

const COLOR_OPTIONS = Object.keys(STAGE_COLORS).map((c) => ({ value: c, label: c }));

export function PipelineSettings() {
  const qc = useQueryClient();
  const [newName, setNewName] = useState('');
  const stages = useQuery({
    queryKey: ['pipeline_stages', 'all'],
    queryFn: async () => unwrap(await supabase.from('pipeline_stages').select('*').order('position')),
  });
  const counts = useQuery({
    queryKey: ['pipeline_stages', 'counts'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('deals').select('stage_id').is('deleted_at', null));
      return rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.stage_id]: (m[r.stage_id] ?? 0) + 1 }), {});
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['pipeline_stages'] }); qc.invalidateQueries({ queryKey: ['deals'] }); };

  const save = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Stage> }) => unwrap(await supabase.from('pipeline_stages').update(patch).eq('id', id)),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const add = useMutation({
    mutationFn: async () => {
      const list = stages.data ?? [];
      const firstClosed = list.find((s) => s.kind !== 'open');
      // Insert before the closed stages and shift them down.
      const position = firstClosed ? firstClosed.position : list.length + 1;
      for (const s of list.filter((x) => x.position >= position).sort((a, b) => b.position - a.position)) {
        unwrap(await supabase.from('pipeline_stages').update({ position: s.position + 1 }).eq('id', s.id));
      }
      unwrap(await supabase.from('pipeline_stages').insert({ name: newName.trim(), position, probability: 50, kind: 'open', color: 'blue' }));
    },
    onSuccess: () => { setNewName(''); toast.success('Stage added'); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  async function swap(a: Stage, b: Stage) {
    await save.mutateAsync({ id: a.id, patch: { position: b.position } });
    await save.mutateAsync({ id: b.id, patch: { position: a.position } });
  }

  const list = stages.data ?? [];
  return (
    <Section title="Pipeline stages" className="max-w-3xl">
      <p className="mb-4 text-sm text-muted-foreground">
        Probabilities drive the weighted pipeline value. Won and Lost stages are fixed. A stage can only be hidden when no deals are in it.
      </p>
      <ul className="space-y-2">
        {list.map((s, i) => (
          <li key={s.id} className={cn('flex flex-wrap items-center gap-2 rounded-lg border p-2', !s.is_active && 'opacity-50')}>
            <div className="flex flex-col">
              <Button variant="ghost" size="icon-xs" aria-label={`Move ${s.name} up`} disabled={i === 0 || s.kind !== 'open' || list[i - 1]?.kind !== 'open'} onClick={() => swap(s, list[i - 1])}><ArrowUp /></Button>
              <Button variant="ghost" size="icon-xs" aria-label={`Move ${s.name} down`} disabled={s.kind !== 'open' || list[i + 1]?.kind !== 'open'} onClick={() => swap(s, list[i + 1])}><ArrowDown /></Button>
            </div>
            <span className={cn('size-2.5 rounded-full', STAGE_COLORS[s.color])} />
            <Input defaultValue={s.name} aria-label="Stage name" className="h-8 w-48" onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && save.mutate({ id: s.id, patch: { name: e.target.value.trim() } })} />
            <div className="flex items-center gap-1">
              <Input type="number" min={0} max={100} defaultValue={s.probability} aria-label="Probability" className="h-8 w-20" disabled={s.kind !== 'open'}
                onBlur={(e) => { const v = Math.max(0, Math.min(100, Number(e.target.value))); if (v !== s.probability) save.mutate({ id: s.id, patch: { probability: v } }); }} />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
            <NativeSelect aria-label="Color" className="w-28" options={COLOR_OPTIONS} value={s.color} onChange={(e) => save.mutate({ id: s.id, patch: { color: e.target.value } })} />
            {s.kind !== 'open' && <Badge variant="secondary">{s.kind}</Badge>}
            <span className="ml-auto text-xs text-muted-foreground">{counts.data?.[s.id] ?? 0} deals</span>
            {s.kind === 'open' && (
              <Button variant="ghost" size="xs" disabled={s.is_active && (counts.data?.[s.id] ?? 0) > 0}
                onClick={() => save.mutate({ id: s.id, patch: { is_active: !s.is_active } })}>{s.is_active ? 'Hide' : 'Show'}</Button>
            )}
          </li>
        ))}
      </ul>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) add.mutate(); }}>
        <Input placeholder="New stage name" aria-label="New stage name" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-64" />
        <Button type="submit" variant="outline" disabled={!newName.trim() || add.isPending}><Plus /> Add stage</Button>
      </form>
    </Section>
  );
}
