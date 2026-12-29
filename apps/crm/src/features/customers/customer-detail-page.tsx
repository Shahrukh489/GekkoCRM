import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, CreditCard, ExternalLink, Lightbulb, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DetailRow, ErrorState, Section } from '@/components/common/page';
import { Field, NativeSelect } from '@/components/common/form';
import { CustomerStatusBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Timeline } from '@/components/crm/timeline';
import { EntityAppointments } from '@/components/crm/appointments';
import { EntityTasks } from '@/components/crm/task-list';
import { Phone } from '@/components/common/phone';
import { useAuth } from '@/hooks/use-auth';
import { useProducts, useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { PROJECT_STATUSES } from '@/lib/constants';
import { centsToInput, formatDate, formatDateTime, formatMoney, parseMoneyToCents } from '@/lib/format';
import { upsellReasons } from '@/lib/upsell';
import type { ChecklistItem, Update } from '@/lib/types';
import { CustomerFormDialog } from './customer-form-dialog';
import { DealFormDialog } from '@/features/pipeline/deal-form-dialog';

function AddServiceDialog({ customerId }: { customerId: string }) {
  const { data: products = [] } = useProducts(true);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [billing, setBilling] = useState('month');

  const pick = (id: string) => {
    setProductId(id);
    const p = products.find((x) => x.id === id);
    if (p) {
      setName(p.name);
      setPrice(centsToInput(p.unit_amount_cents));
      setBilling(p.kind === 'subscription' ? p.billing_interval ?? 'month' : 'one_time');
    }
  };

  const add = useMutation({
    mutationFn: async () => unwrap(await supabase.from('customer_services').insert({
      customer_id: customerId, product_id: productId || null, name: name.trim(), unit_amount_cents: parseMoneyToCents(price) ?? 0, billing,
    })),
    onSuccess: () => { toast.success('Service added'); qc.invalidateQueries({ queryKey: ['customer', customerId] }); setOpen(false); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setProductId(''); setName(''); setPrice(''); setBilling('month'); } }}>
      <DialogTrigger asChild><Button variant="outline" size="xs"><Plus /> Add</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add purchased service</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <Field label="From catalog" htmlFor="s-prod" hint="Manage products in Settings → Products">
            <NativeSelect id="s-prod" placeholder="Custom service" value={productId} onChange={(e) => pick(e.target.value)}
              options={products.map((p) => ({ value: p.id, label: `${p.name} · ${formatMoney(p.unit_amount_cents)}${p.billing_interval ? `/${p.billing_interval}` : ''}` }))} />
          </Field>
          <Field label="Name" htmlFor="s-name"><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Price ($)" htmlFor="s-price"><Input id="s-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
            <Field label="Billing" htmlFor="s-bill">
              <NativeSelect id="s-bill" value={billing} onChange={(e) => setBilling(e.target.value)}
                options={[{ value: 'one_time', label: 'One-time' }, { value: 'month', label: 'Monthly' }, { value: 'year', label: 'Yearly' }]} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!name.trim() || parseMoneyToCents(price) === null || add.isPending} onClick={() => add.mutate()}>Add service</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [newItem, setNewItem] = useState('');

  const customer = useQuery({
    queryKey: ['customer', id],
    queryFn: async () => {
      const [c, services, deals] = await Promise.all([
        supabase.from('customers').select('*').eq('id', id).maybeSingle(),
        supabase.from('customer_services').select('*').eq('customer_id', id).order('started_on', { ascending: false }),
        supabase.from('deals').select('id,title,value_cents,mrr_cents,won_at,stage:pipeline_stages(name)').eq('customer_id', id).is('deleted_at', null),
      ]);
      return { c: unwrap(c), services: unwrap(services), deals: unwrap(deals) };
    },
  });

  const update = useMutation({
    mutationFn: async (patch: Update<'customers'>) => unwrap(await supabase.from('customers').update(patch).eq('id', id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['customer', id] }); qc.invalidateQueries({ queryKey: ['customers'] }); },
    onError: (e) => toast.error(e.message),
  });

  const cancelService = useMutation({
    mutationFn: async (sid: string) => unwrap(await supabase.from('customer_services').update({ status: 'canceled', ended_on: new Date().toISOString().slice(0, 10) }).eq('id', sid)),
    onSuccess: () => { toast.success('Service canceled'); qc.invalidateQueries({ queryKey: ['customer', id] }); },
    onError: (e) => toast.error(e.message),
  });

  if (customer.error) return <ErrorState error={customer.error} onRetry={() => customer.refetch()} />;
  if (customer.isLoading) return <div className="h-96 animate-pulse rounded-xl bg-muted" />;
  const c = customer.data?.c;
  if (!c) return <ErrorState error={new Error('This customer does not exist or you do not have access.')} />;
  const services = customer.data!.services;
  const checklist = (c.onboarding_checklist as unknown as ChecklistItem[]) ?? [];
  const done = checklist.filter((i) => i.done).length;
  const ideas = upsellReasons({ ...c, services });

  const saveChecklist = (items: ChecklistItem[]) => update.mutate({ onboarding_checklist: items as unknown as Update<'customers'>['onboarding_checklist'] });

  return (
    <>
      <Link to="/customers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Customers</Link>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-xl font-semibold tracking-tight">{c.name}</h1><CustomerStatusBadge value={c.status} /></div>
          <p className="mt-1 text-sm text-muted-foreground">Customer since {formatDate(c.customer_since, timeZone)}{c.lead_id && <> · <Link className="hover:underline" to={`/leads/${c.lead_id}`}>original lead</Link></>}</p>
        </div>
        {can('sales') && (
          <div className="flex flex-wrap gap-2">
            <NativeSelect aria-label="Project status" options={PROJECT_STATUSES} value={c.project_status} className="w-52"
              onChange={(e) => update.mutate({ project_status: e.target.value }, { onSuccess: () => toast.success('Project status updated') })} />
            <CustomerFormDialog customer={c} trigger={<Button variant="outline" size="sm"><Pencil /> Edit</Button>} />
            <DealFormDialog defaults={{ customer_id: c.id, title: `${c.name} — upsell` }} trigger={<Button variant="outline" size="sm"><Plus /> Deal</Button>} />
            {can('admin') && (
              <ConfirmDialog title="Archive this customer?" actionLabel="Archive"
                description="The customer is hidden from lists but all history is kept. Ask an owner to restore it if needed."
                onConfirm={() => update.mutate({ deleted_at: new Date().toISOString() }, { onSuccess: () => { toast.success('Customer archived'); navigate('/customers'); } })}
                trigger={<Button variant="outline" size="sm"><Archive /> Archive</Button>} />
            )}
          </div>
        )}
      </div>

      {ideas.length > 0 && (
        <div className="mb-6 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <Lightbulb className="mt-0.5 size-4 text-primary" />
          <div><p className="font-medium">Upsell opportunity</p><ul className="text-muted-foreground">{ideas.map((i) => <li key={i}>{i}</li>)}</ul></div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="space-y-6">
          <Section title="Contact & business">
            <dl>
              <DetailRow label="Email">{c.email ? <a className="hover:underline" href={`mailto:${c.email}`}>{c.email}</a> : '—'}</DetailRow>
              <DetailRow label="Phone">{c.phone ? <Phone record={c} /> : '—'}</DetailRow>
              <DetailRow label="Website">{c.website_url ? <a className="inline-flex items-center gap-1 hover:underline" href={c.website_url} target="_blank" rel="noopener noreferrer nofollow">{c.website_url.replace(/^https?:\/\//, '')}<ExternalLink className="size-3" /></a> : '—'}</DetailRow>
              <DetailRow label="Account owner">{team.find((t) => t.id === c.owner_id)?.full_name ?? '—'}</DetailRow>
            </dl>
          </Section>

          <Section title="Subscription">
            <dl>
              <DetailRow label="Plan">{c.subscription_plan}</DetailRow>
              <DetailRow label="Monthly price">{c.monthly_price_cents ? `${formatMoney(c.monthly_price_cents)}/mo` : '—'}</DetailRow>
              <DetailRow label="Setup fee">{c.setup_fee_cents ? formatMoney(c.setup_fee_cents) : '—'}</DetailRow>
              <DetailRow label="Next billing">{formatDate(c.next_billing_date, timeZone)}</DetailRow>
            </dl>
            <p className="mt-3 flex items-center gap-1.5 rounded-md bg-muted/60 p-2 text-xs text-muted-foreground">
              <CreditCard className="size-3.5" /> Prices here are contracted amounts. Payment history and live subscription status sync from Stripe in Phase 2.
            </p>
          </Section>

          <Section title="Purchased services" actions={can('sales') ? <AddServiceDialog customerId={c.id} /> : undefined}>
            {services.length === 0 ? <p className="text-sm text-muted-foreground">No services recorded.</p> : (
              <ul className="divide-y text-sm">
                {services.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <p className={s.status === 'canceled' ? 'text-muted-foreground line-through' : 'font-medium'}>{s.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatMoney(s.unit_amount_cents)}{s.billing === 'one_time' ? ' one-time' : `/${s.billing}`} · since {formatDate(s.started_on, timeZone)}
                        {s.ended_on && ` · ended ${formatDate(s.ended_on, timeZone)}`}
                      </p>
                    </div>
                    {s.status === 'active' && can('sales') && (
                      <ConfirmDialog title={`Cancel ${s.name}?`} description="The service is marked canceled and kept in history." actionLabel="Cancel service"
                        onConfirm={() => cancelService.mutate(s.id)} trigger={<Button variant="ghost" size="icon-xs" aria-label={`Cancel ${s.name}`}><Trash2 /></Button>} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Onboarding checklist · ${done}/${checklist.length}`}>
            <div className="mb-3 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${checklist.length ? (done / checklist.length) * 100 : 0}%` }} /></div>
            <ul className="space-y-2">
              {checklist.map((item, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <Checkbox id={`chk-${i}`} checked={item.done} disabled={!can('sales')}
                    onCheckedChange={(v) => saveChecklist(checklist.map((x, j) => (j === i ? { ...x, done: v === true, done_at: v ? new Date().toISOString() : null } : x)))} />
                  <label htmlFor={`chk-${i}`} className={item.done ? 'text-muted-foreground line-through' : ''}>{item.label}</label>
                  {item.done_at && <span className="ml-auto text-[11px] text-muted-foreground">{formatDateTime(item.done_at, timeZone, { year: undefined, hour: undefined, minute: undefined })}</span>}
                </li>
              ))}
            </ul>
            {can('sales') && (
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newItem.trim()) { saveChecklist([...checklist, { label: newItem.trim(), done: false }]); setNewItem(''); } }}>
                <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add checklist item" aria-label="New checklist item" className="h-8" />
                <Button size="sm" variant="outline" type="submit">Add</Button>
              </form>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Appointments"><EntityAppointments link={{ kind: 'customer', id: c.id, label: c.name }} /></Section>
          <Section title="Tasks"><EntityTasks entity={{ customer_id: c.id }} /></Section>
          <Section title="Deals & proposals">
            {customer.data!.deals.length === 0 ? <p className="text-sm text-muted-foreground">No deals. Proposals arrive in Phase 2.</p> : (
              <ul className="divide-y text-sm">
                {customer.data!.deals.map((d) => (
                  <li key={d.id} className="flex justify-between py-2">
                    <Link to={`/pipeline?deal=${d.id}`} className="font-medium hover:underline">{d.title}</Link>
                    <span className="text-xs text-muted-foreground">{(d.stage as { name: string } | null)?.name} · {formatMoney(d.value_cents)}{d.mrr_cents ? ` + ${formatMoney(d.mrr_cents)}/mo` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Activity & notes"><Timeline entity={{ customer_id: c.id }} /></Section>
        </div>
      </div>
    </>
  );
}
