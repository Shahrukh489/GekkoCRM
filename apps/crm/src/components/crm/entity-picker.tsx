import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DebouncedInput } from '@/components/common/form';
import { fullName } from '@/lib/format';
import { phoneSearchFilter } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';

export type EntityLink = { kind: 'lead' | 'customer'; id: string; label: string } | null;

/** Searchable lead or customer picker. */
export function EntityPicker({ value, onChange }: { value: EntityLink; onChange: (v: EntityLink) => void }) {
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
