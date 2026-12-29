import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare, KanbanSquare, Search, UserRoundSearch, Users } from 'lucide-react';
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { Phone } from '@/components/common/phone';
import { phoneSearchDigits } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';
import { NAV } from './nav';

const KIND = {
  lead: { icon: UserRoundSearch, label: 'Leads', href: (id: string) => `/leads/${id}` },
  customer: { icon: Users, label: 'Customers', href: (id: string) => `/customers/${id}` },
  deal: { icon: KanbanSquare, label: 'Deals', href: (id: string) => `/pipeline?deal=${id}` },
  task: { icon: CheckSquare, label: 'Tasks', href: (id: string) => `/tasks?task=${id}` },
} as const;

function useDebounced<T>(value: T, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data = [], isFetching } = useQuery({
    queryKey: ['global_search', term],
    queryFn: async () => unwrap(await supabase.rpc('global_search', { q: term, max_results: 6 })),
    enabled: term.length >= 2,
  });

  const go = (href: string) => {
    setOpen(false);
    setQ('');
    navigate(href);
  };

  const groups = (Object.keys(KIND) as (keyof typeof KIND)[])
    .map((k) => ({ kind: k, rows: data.filter((r) => r.kind === k) }))
    .filter((g) => g.rows.length);

  return (
    <>
      <Button variant="outline" className="h-9 w-full justify-start gap-2 text-muted-foreground sm:w-72" onClick={() => setOpen(true)}>
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left text-sm font-normal">Search leads, customers, deals…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} shouldFilter={false} title="Search" description="Search the CRM">
        <CommandInput placeholder="Search by name, email, business or title…" value={q} onValueChange={setQ} />
        <CommandList>
          {term.length >= 2 && !isFetching && <CommandEmpty>No results for “{term}”.</CommandEmpty>}
          {term.length < 2 && (
            <CommandGroup heading="Go to">
              {NAV.flatMap((g) => g.items).map((i) => (
                <CommandItem key={i.to} value={i.label} onSelect={() => go(i.to)}>
                  <i.icon className="size-4" /> {i.label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {groups.map((g) => {
            const K = KIND[g.kind];
            return (
              <CommandGroup key={g.kind} heading={K.label}>
                {g.rows.map((r) => (
                  <CommandItem key={r.id} value={`${r.kind}-${r.id}`} onSelect={() => go(K.href(r.id))}>
                    <K.icon className="size-4" />
                    <span className="truncate">{r.phone && r.title === r.phone ? <Phone record={r} link={false} /> : r.title}</span>
                    <span className="ml-auto truncate text-xs text-muted-foreground">
                      {r.phone && r.title !== r.phone && phoneSearchDigits(term) && <><Phone record={r} link={false} /> · </>}{r.subtitle}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
        </CommandList>
      </CommandDialog>
    </>
  );
}
