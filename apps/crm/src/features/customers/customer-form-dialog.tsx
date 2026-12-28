import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect } from '@/components/common/form';
import { PhoneField } from '@/components/common/phone';
import { useAuth } from '@/hooks/use-auth';
import { useSetting, useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { CUSTOMER_STATUSES, PROJECT_STATUSES } from '@/lib/constants';
import { centsToInput, parseMoneyToCents } from '@/lib/format';
import { phoneDraft, phoneFromDraft, phoneView } from '@/lib/phone';
import type { Customer } from '@/lib/types';

export function CustomerFormDialog({ customer, trigger }: { customer?: Customer; trigger: ReactNode }) {
  const { profile } = useAuth();
  const { data: team = [] } = useTeam();
  const { data: checklist } = useSetting<string[]>('onboarding_checklist');
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const init = () => ({
    name: customer?.name ?? '', email: customer?.email ?? '', phone: phoneDraft(customer), website_url: customer?.website_url ?? '',
    status: customer?.status ?? 'active', project_status: customer?.project_status ?? 'awaiting_onboarding',
    subscription_plan: customer?.subscription_plan ?? '', monthly: centsToInput(customer?.monthly_price_cents ?? null),
    setup: centsToInput(customer?.setup_fee_cents ?? null), next_billing_date: customer?.next_billing_date ?? '',
    owner_id: customer?.owner_id ?? profile?.id ?? '', tags: (customer?.tags ?? []).join(', '),
  });
  const [f, setF] = useState(init);
  const [phoneError, setPhoneError] = useState<string>();
  // Reset the form each time the dialog opens (intentionally keyed on open only).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setF(init()); setPhoneError(undefined); } }, [open]); // reset on open

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        name: f.name.trim(), email: f.email.trim().toLowerCase() || null, ...phoneFromDraft(f.phone, customer).fields, website_url: f.website_url.trim() || null,
        status: f.status, project_status: f.project_status, subscription_plan: f.subscription_plan.trim() || null,
        monthly_price_cents: parseMoneyToCents(f.monthly) ?? 0, setup_fee_cents: parseMoneyToCents(f.setup) ?? 0,
        next_billing_date: f.next_billing_date || null, owner_id: f.owner_id || null,
        tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
        churned_at: f.status === 'churned' ? customer?.churned_at ?? new Date().toISOString() : null,
      };
      if (customer) { unwrap(await supabase.from('customers').update(row).eq('id', customer.id)); return customer.id; }
      return unwrap(await supabase.from('customers').insert({
        ...row, customer_since: new Date().toISOString().slice(0, 10),
        onboarding_checklist: (checklist ?? []).map((label) => ({ label, done: false })),
      }).select('id').single()).id;
    },
    onSuccess: (id) => {
      toast.success(customer ? 'Customer updated' : 'Customer created');
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customer', id] });
      setOpen(false);
      if (!customer) navigate(`/customers/${id}`);
    },
    onError: (e) => toast.error(e.message.includes('customers_email_live_uniq') ? 'A customer with this email already exists.' : e.message),
  });

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { error } = phoneFromDraft(f.phone, customer);
    setPhoneError(error);
    if (f.name.trim() && !error) save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{customer ? 'Edit customer' : 'New customer'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Business / customer name" htmlFor="c-name"><Input id="c-name" required autoFocus value={f.name} onChange={set('name')} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" htmlFor="c-email"><Input id="c-email" type="email" value={f.email} onChange={set('email')} /></Field>
            <PhoneField id="c-phone" value={f.phone} onChange={(phone) => setF((s) => ({ ...s, phone }))} error={phoneError} flagged={customer && phoneView(customer)?.flagged} />
            <Field label="Website URL" htmlFor="c-web"><Input id="c-web" value={f.website_url} onChange={set('website_url')} /></Field>
            <Field label="Account owner" htmlFor="c-owner">
              <NativeSelect id="c-owner" placeholder="Unassigned" options={team.filter((t) => t.is_active).map((t) => ({ value: t.id, label: t.full_name || t.email }))} value={f.owner_id} onChange={set('owner_id')} />
            </Field>
            <Field label="Customer status" htmlFor="c-status"><NativeSelect id="c-status" options={CUSTOMER_STATUSES} value={f.status} onChange={set('status')} /></Field>
            <Field label="Project status" htmlFor="c-proj"><NativeSelect id="c-proj" options={PROJECT_STATUSES} value={f.project_status} onChange={set('project_status')} /></Field>
            <Field label="Subscription plan" htmlFor="c-plan"><Input id="c-plan" value={f.subscription_plan} onChange={set('subscription_plan')} placeholder="e.g. Website Care Plan" /></Field>
            <Field label="Monthly price ($)" htmlFor="c-mo" hint="Contracted, not collected"><Input id="c-mo" inputMode="decimal" value={f.monthly} onChange={set('monthly')} /></Field>
            <Field label="One-time setup fee ($)" htmlFor="c-setup"><Input id="c-setup" inputMode="decimal" value={f.setup} onChange={set('setup')} /></Field>
            <Field label="Next billing date" htmlFor="c-bill"><Input id="c-bill" type="date" value={f.next_billing_date} onChange={set('next_billing_date')} /></Field>
          </div>
          <Field label="Tags" htmlFor="c-tags" hint="Comma separated"><Input id="c-tags" value={f.tags} onChange={set('tags')} /></Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !f.name.trim()}>{customer ? 'Save' : 'Create customer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
