import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowDown, ArrowUp, ArrowUpDown, Download, Plus, Tag, Upload, UserPlus, UserRoundSearch, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/common/page';
import { DebouncedInput, NativeSelect } from '@/components/common/form';
import { LeadStatusBadge, TemperatureBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { LEAD_SOURCES, LEAD_STATUSES, TEMPERATURES, labelFor } from '@/lib/constants';
import { formatDate, formatMoney, fullName, relativeTime } from '@/lib/format';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatPhone, phoneSearchFilter } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { Lead, Update } from '@/lib/types';
import { LeadFormDialog } from './lead-form-dialog';
import { ImportLeadsDialog } from './import-leads-dialog';

const PAGE_SIZE = 50;
type SortKey = 'created_at' | 'score' | 'last_name' | 'follow_up_at' | 'estimated_value_cents';

/** Strip characters that have meaning in PostgREST filter syntax. */
function safeTerm(s: string) {
  return s.replace(/[,()*%\\:"']/g, ' ').trim();
}

const EXPORT_COLUMNS: { key: keyof Lead; header: string }[] = [
  { key: 'first_name', header: 'First name' }, { key: 'last_name', header: 'Last name' }, { key: 'email', header: 'Email' },
  { key: 'phone', header: 'Phone' }, { key: 'business_name', header: 'Business' }, { key: 'website', header: 'Website' },
  { key: 'industry', header: 'Industry' }, { key: 'requested_service', header: 'Requested service' }, { key: 'budget_range', header: 'Budget' },
  { key: 'status', header: 'Status' }, { key: 'temperature', header: 'Temperature' }, { key: 'score', header: 'Score' },
  { key: 'source', header: 'Source' }, { key: 'tags', header: 'Tags' }, { key: 'created_at', header: 'Created (UTC)' },
  { key: 'follow_up_at', header: 'Follow-up (UTC)' },
];

function SortHeader({ k, sort, dir, onSort, children, className }: {
  k: SortKey; sort: SortKey; dir: 'asc' | 'desc'; onSort: (k: SortKey) => void; children: string; className?: string;
}) {
  const active = sort === k;
  const Icon = !active ? ArrowUpDown : dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => onSort(k)}>
        {children} <Icon className={cn('size-3', !active && 'opacity-40')} />
      </button>
    </TableHead>
  );
}

export function LeadsPage() {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tagInput, setTagInput] = useState('');

  const filters = {
    q: params.get('q') ?? '',
    status: params.get('status') ?? '',
    temperature: params.get('temperature') ?? '',
    source: params.get('source') ?? '',
    owner: params.get('owner') ?? '',
    tag: params.get('tag') ?? '',
    archived: params.get('archived') === '1',
    duplicates: params.get('duplicates') === '1',
    sort: (params.get('sort') as SortKey) ?? 'created_at',
    dir: (params.get('dir') ?? 'desc') as 'asc' | 'desc',
    page: Number(params.get('page') ?? 0),
  };

  const setFilter = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
    setSelected(new Set());
  };

  const buildQuery = (select = '*', count = true) => {
    let q = supabase.from('leads').select(select, count ? { count: 'exact' } : undefined).is('merged_into_id', null);
    q = filters.archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
    const term = safeTerm(filters.q);
    if (term) q = q.or(`first_name.ilike.*${term}*,last_name.ilike.*${term}*,email.ilike.*${term}*,business_name.ilike.*${term}*,phone.ilike.*${term}*${phoneSearchFilter(filters.q)}`);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.temperature) q = q.eq('temperature', filters.temperature);
    if (filters.source) q = q.eq('source', filters.source);
    if (filters.owner === 'none') q = q.is('owner_id', null);
    else if (filters.owner) q = q.eq('owner_id', filters.owner);
    if (filters.tag) q = q.contains('tags', [filters.tag]);
    if (filters.duplicates) q = q.not('possible_duplicate_of', 'is', null);
    return q.order(filters.sort, { ascending: filters.dir === 'asc', nullsFirst: false }).order('id');
  };

  const queryKey = ['leads', filters];
  const leads = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await buildQuery().range(filters.page * PAGE_SIZE, filters.page * PAGE_SIZE + PAGE_SIZE - 1);
      if (res.error) throw new Error(res.error.message);
      return { rows: (res.data ?? []) as unknown as Lead[], count: res.count ?? 0 };
    },
    placeholderData: keepPreviousData,
  });

  const rows = leads.data?.rows ?? [];
  const total = leads.data?.count ?? 0;
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const bulk = useMutation({
    mutationFn: async (patch: Update<'leads'> | { addTag: string }) => {
      const ids = [...selected];
      if ('addTag' in patch) {
        const current = rows.filter((r) => selected.has(r.id));
        await Promise.all(current.map(async (r) => unwrap(await supabase.from('leads')
          .update({ tags: Array.from(new Set([...r.tags, patch.addTag])) }).eq('id', r.id))));
      } else {
        unwrap(await supabase.from('leads').update(patch).in('id', ids));
      }
      return ids.length;
    },
    onSuccess: (n) => {
      toast.success(`Updated ${n} lead${n === 1 ? '' : 's'}`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ['leads'] });
    },
    onError: (e) => toast.error(e.message),
  });

  async function exportCsv(onlySelected: boolean) {
    let data: Lead[];
    if (onlySelected) data = rows.filter((r) => selected.has(r.id));
    else {
      const res = await buildQuery('*', false).limit(10000);
      if (res.error) return toast.error(res.error.message);
      data = (res.data ?? []) as unknown as Lead[];
    }
    downloadCsv(`leads-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(data.map((l) => ({ ...l, phone: formatPhone(l) })) as unknown as Record<string, unknown>[], EXPORT_COLUMNS as { key: string; header: string }[]));
    toast.success(`Exported ${data.length} leads`);
  }

  const teamOptions = useMemo(() => [{ value: 'none', label: 'Unassigned' }, ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))], [team]);


  const onSort = (k: SortKey) => {
    const next = new URLSearchParams(params);
    next.set('sort', k);
    next.set('dir', filters.sort === k && filters.dir === 'desc' ? 'asc' : 'desc');
    setParams(next, { replace: true });
  };

  const hasFilters = filters.q || filters.status || filters.temperature || filters.source || filters.owner || filters.tag || filters.archived || filters.duplicates;

  return (
    <>
      <PageHeader
        title="Leads"
        description={leads.data ? `${total.toLocaleString()} ${filters.archived ? 'archived ' : ''}lead${total === 1 ? '' : 's'}` : undefined}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Download /> Export</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => exportCsv(false)}>All matching leads (CSV)</DropdownMenuItem>
                <DropdownMenuItem disabled={!selected.size} onClick={() => exportCsv(true)}>Selected leads (CSV)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {can('sales') && <ImportLeadsDialog trigger={<Button variant="outline" size="sm"><Upload /> Import</Button>} />}
            {can('sales') && <LeadFormDialog trigger={<Button size="sm"><Plus /> New lead</Button>} />}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <DebouncedInput placeholder="Search name, email, business, phone…" aria-label="Search leads" className="w-full sm:w-72"
          value={filters.q} onDebouncedChange={(v) => setFilter('q', v)} />
        <NativeSelect aria-label="Status" placeholder="All statuses" options={LEAD_STATUSES} value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className="w-40" />
        <NativeSelect aria-label="Temperature" placeholder="Any temperature" options={TEMPERATURES} value={filters.temperature} onChange={(e) => setFilter('temperature', e.target.value)} className="w-40" />
        <NativeSelect aria-label="Source" placeholder="All sources" options={LEAD_SOURCES} value={filters.source} onChange={(e) => setFilter('source', e.target.value)} className="w-40" />
        <NativeSelect aria-label="Owner" placeholder="Any owner" options={teamOptions} value={filters.owner} onChange={(e) => setFilter('owner', e.target.value)} className="w-40" />
        <Input placeholder="Tag" aria-label="Filter by tag" className="w-28" defaultValue={filters.tag} onBlur={(e) => setFilter('tag', e.target.value.trim())}
          onKeyDown={(e) => { if (e.key === 'Enter') setFilter('tag', (e.target as HTMLInputElement).value.trim()); }} />
        <Button variant={filters.duplicates ? 'secondary' : 'ghost'} size="sm" onClick={() => setFilter('duplicates', filters.duplicates ? '' : '1')}>Possible duplicates</Button>
        <Button variant={filters.archived ? 'secondary' : 'ghost'} size="sm" onClick={() => setFilter('archived', filters.archived ? '' : '1')}>Archived</Button>
        {hasFilters && <Button variant="ghost" size="sm" onClick={() => { setParams({}, { replace: true }); setSelected(new Set()); }}><X /> Clear</Button>}
      </div>

      {selected.size > 0 && can('sales') && (
        <div className="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 shadow-sm">
          <span className="px-2 text-sm font-medium">{selected.size} selected</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="outline"><UserPlus /> Assign</Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              {team.filter((t) => t.is_active).map((t) => (
                <DropdownMenuItem key={t.id} onClick={() => bulk.mutate({ owner_id: t.id })}>{t.full_name || t.email}</DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => bulk.mutate({ owner_id: null })}>Unassign</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="outline">Set status</Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              {LEAD_STATUSES.filter((s) => s.value !== 'converted').map((s) => (
                <DropdownMenuItem key={s.value} onClick={() => bulk.mutate({ status: s.value })}>{s.label}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="outline"><Tag /> Add tag</Button></DropdownMenuTrigger>
            <DropdownMenuContent className="p-2">
              <DropdownMenuLabel className="px-0">Tag to add</DropdownMenuLabel>
              <form onSubmit={(e) => { e.preventDefault(); if (tagInput.trim()) { bulk.mutate({ addTag: tagInput.trim() }); setTagInput(''); } }}>
                <Input autoFocus value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Tag" />
              </form>
            </DropdownMenuContent>
          </DropdownMenu>
          {filters.archived ? (
            <Button size="sm" variant="outline" onClick={() => bulk.mutate({ deleted_at: null })}>Restore</Button>
          ) : (
            <ConfirmDialog
              title={`Archive ${selected.size} lead${selected.size === 1 ? '' : 's'}?`}
              description="Archived leads are hidden from lists and reports but can be restored at any time. Nothing is permanently deleted."
              actionLabel="Archive"
              onConfirm={() => bulk.mutate({ deleted_at: new Date().toISOString() })}
              trigger={<Button size="sm" variant="outline"><Archive /> Archive</Button>}
            />
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Cancel</Button>
        </div>
      )}

      {leads.error ? <ErrorState error={leads.error} onRetry={() => leads.refetch()} /> : leads.isLoading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={UserRoundSearch} title={hasFilters ? 'No leads match these filters' : 'No leads yet'}
          description={hasFilters ? 'Try clearing a filter.' : 'Leads from your website forms will appear here automatically. You can also add or import leads.'}
          action={!hasFilters && can('sales') ? <LeadFormDialog trigger={<Button size="sm"><Plus /> New lead</Button>} /> : undefined} />
      ) : (
        <div className={cn('rounded-xl border bg-card', leads.isPlaceholderData && 'opacity-60')}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox checked={allSelected} aria-label="Select all on page"
                    onCheckedChange={(c) => setSelected(c ? new Set(rows.map((r) => r.id)) : new Set())} />
                </TableHead>
                <SortHeader sort={filters.sort} dir={filters.dir} onSort={onSort} k="last_name">Name</SortHeader>
                <TableHead className="hidden md:table-cell">Service</TableHead>
                <SortHeader sort={filters.sort} dir={filters.dir} onSort={onSort} k="score">Score</SortHeader>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Source</TableHead>
                <SortHeader sort={filters.sort} dir={filters.dir} onSort={onSort} k="estimated_value_cents" className="hidden lg:table-cell">Value</SortHeader>
                <TableHead className="hidden xl:table-cell">Owner</TableHead>
                <SortHeader sort={filters.sort} dir={filters.dir} onSort={onSort} k="follow_up_at" className="hidden md:table-cell">Follow-up</SortHeader>
                <SortHeader sort={filters.sort} dir={filters.dir} onSort={onSort} k="created_at">Created</SortHeader>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((l) => {
                const owner = team.find((t) => t.id === l.owner_id);
                const overdue = l.follow_up_at && new Date(l.follow_up_at) < new Date();
                return (
                  <TableRow key={l.id} data-state={selected.has(l.id) ? 'selected' : undefined}>
                    <TableCell>
                      <Checkbox checked={selected.has(l.id)} aria-label={`Select ${fullName(l)}`}
                        onCheckedChange={(c) => setSelected((s) => { const n = new Set(s); if (c) n.add(l.id); else n.delete(l.id); return n; })} />
                    </TableCell>
                    <TableCell className="max-w-64">
                      <Link to={`/leads/${l.id}`} className="font-medium hover:underline">{fullName(l)}</Link>
                      <p className="truncate text-xs text-muted-foreground">{[l.business_name, l.email].filter(Boolean).join(' · ')}</p>
                      {l.tags.length > 0 && <p className="mt-0.5 flex gap-1">{l.tags.slice(0, 3).map((t) => <span key={t} className="rounded bg-muted px-1 text-[10px]">{t}</span>)}</p>}
                    </TableCell>
                    <TableCell className="hidden max-w-48 truncate md:table-cell">{l.requested_service ?? '—'}</TableCell>
                    <TableCell><TemperatureBadge value={l.temperature} score={l.score} /></TableCell>
                    <TableCell><LeadStatusBadge value={l.status} /></TableCell>
                    <TableCell className="hidden lg:table-cell">{labelFor(LEAD_SOURCES, l.source)}</TableCell>
                    <TableCell className="tabular hidden lg:table-cell">{formatMoney(l.estimated_value_cents)}</TableCell>
                    <TableCell className="hidden xl:table-cell">{owner?.full_name || owner?.email || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className={cn('hidden md:table-cell', overdue && 'font-medium text-destructive')}>{l.follow_up_at ? formatDate(l.follow_up_at, timeZone) : '—'}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDate(l.created_at, timeZone)}>{relativeTime(l.created_at)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-4 py-2 text-sm text-muted-foreground">
            <span>{filters.page * PAGE_SIZE + 1}–{Math.min(total, (filters.page + 1) * PAGE_SIZE)} of {total.toLocaleString()}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={filters.page === 0} onClick={() => setFilter('page', String(filters.page - 1))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={(filters.page + 1) * PAGE_SIZE >= total} onClick={() => setFilter('page', String(filters.page + 1))}>Next</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
