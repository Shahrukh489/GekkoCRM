import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Section } from '@/components/common/page';
import { useSetting } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import type { Json } from '@/lib/database.types';

type Weights = Record<string, Record<string, number | string[]>>;

const SECTION_LABELS: Record<string, string> = {
  intent: 'Buying intent', budget: 'Budget', engagement: 'Engagement', recency: 'Recency', thresholds: 'Temperature thresholds',
};

export function ScoringSettings() {
  const { data } = useSetting<Weights>('lead_scoring');
  const qc = useQueryClient();
  const [w, setW] = useState<Weights | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (data) setW(structuredClone(data)); }, [data]);
  const [kw, setKw] = useState('');

  const save = useMutation({
    mutationFn: async () => {
      unwrap(await supabase.from('app_settings').update({ value: w as unknown as NonNullable<Json> }).eq('key', 'lead_scoring'));
      return unwrap(await supabase.rpc('rescore_leads'));
    },
    onSuccess: (n) => { toast.success(`Scoring saved. ${n} leads re-scored.`); qc.invalidateQueries({ queryKey: ['app_settings'] }); qc.invalidateQueries({ queryKey: ['leads'] }); },
    onError: (e) => toast.error(e.message),
  });

  if (!w) return <div className="h-64 animate-pulse rounded-xl bg-muted" />;
  const setVal = (sec: string, key: string, v: number | string[]) => setW((s) => ({ ...s!, [sec]: { ...s![sec], [key]: v } }));
  const keywords = (w.service_keywords ?? {}) as Record<string, number>;

  return (
    <div className="max-w-3xl space-y-6">
      <Section title="Service interest (keyword → points)">
        <p className="mb-3 text-sm text-muted-foreground">If the requested service contains a keyword, the lead earns the highest matching points.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(keywords).map(([k, v]) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-32 truncate text-sm">{k}</span>
              <Input type="number" className="h-8 w-20" value={v} aria-label={`${k} points`} onChange={(e) => setVal('service_keywords', k, Number(e.target.value) as never)} />
              <Button variant="ghost" size="icon-xs" aria-label={`Remove ${k}`} onClick={() => setW((s) => { const n = { ...s!.service_keywords } as Record<string, number>; delete n[k]; return { ...s!, service_keywords: n }; })}><X /></Button>
            </div>
          ))}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const k = kw.trim().toLowerCase(); if (k) { setVal('service_keywords', k, 10 as never); setKw(''); } }}>
          <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="Add keyword" aria-label="New keyword" className="h-8 w-48" />
          <Button type="submit" variant="outline" size="sm"><Plus /> Add</Button>
        </form>
      </Section>
      {Object.entries(SECTION_LABELS).map(([sec, label]) => (
        <Section key={sec} title={label}>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(w[sec] ?? {}).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3">
                <Label htmlFor={`${sec}-${k}`} className="font-normal">{k.replace(/_/g, ' ')}</Label>
                {Array.isArray(v) ? (
                  <Input id={`${sec}-${k}`} className="h-8 w-56" value={v.join(', ')} onChange={(e) => setVal(sec, k, e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} />
                ) : (
                  <Input id={`${sec}-${k}`} type="number" className="h-8 w-28" value={v} onChange={(e) => setVal(sec, k, Number(e.target.value))} />
                )}
              </div>
            ))}
          </div>
        </Section>
      ))}
      <Button onClick={() => save.mutate()} disabled={save.isPending}>Save & re-score all leads</Button>
    </div>
  );
}
