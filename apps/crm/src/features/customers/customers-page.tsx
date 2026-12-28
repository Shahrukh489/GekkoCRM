import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Lightbulb, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/common/page';
import { DebouncedInput, NativeSelect } from '@/components/common/form';
import { CustomerStatusBadge, ProjectStatusBadge } from '@/components/common/badges';
import { useAuth } from '@/hooks/use-auth';
import { formatPhone, phoneSearchFilter } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';
import { CUSTOMER_STATUSES, PROJECT_STATUSES } from '@/lib/constants';
import { formatDate, formatMoney } from '@/lib/format';
import { downloadCsv, toCsv } from '@/lib/csv';
import { upsellReasons } from '@/lib/upsell';
import type { Customer } from '@/lib/types';
import { CustomerFormDialog } from './customer-form-dialog';

type Row = Customer & { services: { billing: string; status: string }[] };

export function CustomersPage() {
  const { can, timeZone } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const project = params.get('project') ?? '';
  const upsell = params.get('upsell') === '1';
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };

  const customers = useQuery({
    queryKey: ['customers', q, status, project],
    queryFn: async () => {
      let query = supabase.from('customers').select('*, services:customer_services(billing,status)').is('deleted_at', null).order('created_at', { ascending: false });
      const t = q.replace(/[,()*%\\:"']/g, ' ').trim();
      if (t) query = query.or(`name.ilike.*${t}*,email.ilike.*${t}*,website_url.ilike.*${t}*,phone.ilike.*${t}*${phoneSearchFilter(q)}`);
      if (status) query = query.eq('status', status);
      if (project) query = query.eq('project_status', project);
      return unwrap(await query.limit(1000)) as unknown as Row[];
    },
  });

  const rows = (customers.data ?? []).filter((c) => !upsell || upsellReasons(c).length > 0);
  const activeMrr = (customers.data ?? []).filter((c) => c.status === 'active').reduce((s, c) => s + c.monthly_price_cents, 0);

  return (
    <>
      <PageHeader
        title="Customers"
        description={customers.data ? `${rows.length} customers · ${formatMoney(activeMrr)}/mo contracted from active subscriptions (est.)` : undefined}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => {
              downloadCsv(`customers-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows.map((c) => ({ ...c, phone: formatPhone(c) })) as unknown as Record<string, unknown>[], [
                { key: 'name', header: 'Name' }, { key: 'email', header: 'Email' }, { key: 'phone', header: 'Phone' }, { key: 'website_url', header: 'Website' },
                { key: 'status', header: 'Status' }, { key: 'project_status', header: 'Project status' }, { key: 'subscription_plan', header: 'Plan' },
                { key: 'monthly_price_cents', header: 'Monthly price (cents)' }, { key: 'setup_fee_cents', header: 'Setup fee (cents)' },
                { key: 'next_billing_date', header: 'Next billing' }, { key: 'customer_since', header: 'Customer since' },
              ]));
              toast.success(`Exported ${rows.length} customers`);
            }}><Download /> Export</Button>
            {can('sales') && <CustomerFormDialog trigger={<Button size="sm"><Plus /> New customer</Button>} />}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <DebouncedInput placeholder="Search name, email, phone, website…" aria-label="Search customers" className="w-full sm:w-72" value={q} onDebouncedChange={(v) => set('q', v)} />
        <NativeSelect aria-label="Status" placeholder="All statuses" options={CUSTOMER_STATUSES} value={status} onChange={(e) => set('status', e.target.value)} className="w-44" />
        <NativeSelect aria-label="Project status" placeholder="All project stages" options={PROJECT_STATUSES} value={project} onChange={(e) => set('project', e.target.value)} className="w-52" />
        <Button variant={upsell ? 'secondary' : 'ghost'} size="sm" onClick={() => set('upsell', upsell ? '' : '1')}><Lightbulb /> Upsell opportunities</Button>
      </div>
      {customers.error ? <ErrorState error={customers.error} onRetry={() => customers.refetch()} /> : customers.isLoading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={Users} title={upsell ? 'No upsell opportunities found' : 'No customers yet'}
          description={upsell ? 'Every customer already has a recurring plan and a live website.' : 'Customers are created automatically when a deal is marked Closed Won.'} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Project</TableHead>
                <TableHead className="hidden lg:table-cell">Plan</TableHead>
                <TableHead className="text-right">Monthly</TableHead>
                <TableHead className="hidden md:table-cell">Next billing</TableHead>
                {upsell && <TableHead>Opportunity</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link to={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                    <p className="text-xs text-muted-foreground">{c.email ?? c.website_url ?? ''}</p>
                  </TableCell>
                  <TableCell><CustomerStatusBadge value={c.status} /></TableCell>
                  <TableCell className="hidden md:table-cell"><ProjectStatusBadge value={c.project_status} /></TableCell>
                  <TableCell className="hidden lg:table-cell">{c.subscription_plan ?? '—'}</TableCell>
                  <TableCell className="tabular text-right">{c.monthly_price_cents ? formatMoney(c.monthly_price_cents) : '—'}</TableCell>
                  <TableCell className="hidden md:table-cell">{formatDate(c.next_billing_date, timeZone)}</TableCell>
                  {upsell && <TableCell className="text-xs text-muted-foreground">{upsellReasons(c).join(' · ')}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
