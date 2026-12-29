import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Field, NativeSelect } from '@/components/common/form';
import { PhoneField } from '@/components/common/phone';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { notifyLeadsAdded } from '@/lib/notify';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { LEAD_SOURCES, LEAD_STATUSES, TEMPERATURES } from '@/lib/constants';
import { centsToInput, isoToLocalInput, localInputToIso, parseMoneyToCents } from '@/lib/format';
import { phoneDraft, phoneFromDraft, phoneView } from '@/lib/phone';
import type { Lead } from '@/lib/types';

type CustomField = { key: string; value: string };

function initial(lead: Lead | undefined, tz: string, ownerId: string | undefined) {
  return {
    first_name: lead?.first_name ?? '',
    last_name: lead?.last_name ?? '',
    email: lead?.email ?? '',
    phone: phoneDraft(lead),
    business_name: lead?.business_name ?? '',
    website: lead?.website ?? '',
    industry: lead?.industry ?? '',
    requested_service: lead?.requested_service ?? '',
    budget_range: lead?.budget_range ?? '',
    estimated_value: centsToInput(lead?.estimated_value_cents),
    message: lead?.message ?? '',
    source: lead?.source ?? 'manual',
    status: lead?.status ?? 'new',
    owner_id: (lead ? lead.owner_id : ownerId) ?? '',
    follow_up_at: isoToLocalInput(lead?.follow_up_at, tz),
    tags: (lead?.tags ?? []).join(', '),
    temperature_override: lead?.temperature_override ?? false,
    temperature: lead?.temperature ?? 'cold',
    custom: Object.entries((lead?.custom_fields ?? {}) as Record<string, unknown>).map(([key, value]) => ({ key, value: String(value ?? '') })) as CustomField[],
  };
}

export function LeadFormDialog({ lead, trigger, open, onOpenChange }: {
  lead?: Lead; trigger?: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void;
}) {
  const { timeZone, profile } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [internal, setInternal] = useState(false);
  const isOpen = open ?? internal;
  const setOpen = onOpenChange ?? setInternal;
  const [f, setF] = useState(() => initial(lead, timeZone, profile?.id));
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset the form each time the dialog opens (intentionally keyed on open only).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { if (isOpen) { setF(initial(lead, timeZone, profile?.id)); setErrors({}); } }, [isOpen]); // reset on open

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        first_name: f.first_name.trim() || null,
        last_name: f.last_name.trim() || null,
        email: f.email.trim().toLowerCase() || null,
        ...phoneFromDraft(f.phone, lead).fields,
        business_name: f.business_name.trim() || null,
        website: f.website.trim() || null,
        industry: f.industry.trim() || null,
        requested_service: f.requested_service.trim() || null,
        budget_range: f.budget_range.trim() || null,
        estimated_value_cents: parseMoneyToCents(f.estimated_value),
        message: f.message.trim() || null,
        source: f.source,
        status: f.status,
        owner_id: f.owner_id || null,
        follow_up_at: localInputToIso(f.follow_up_at, timeZone),
        tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
        temperature_override: f.temperature_override,
        temperature: f.temperature,
        custom_fields: Object.fromEntries(f.custom.filter((c) => c.key.trim()).map((c) => [c.key.trim(), c.value])),
      };
      if (lead) {
        unwrap(await supabase.from('leads').update(row).eq('id', lead.id));
        return lead.id;
      }
      const created = unwrap(await supabase.from('leads').insert(row).select('id').single());
      return created.id;
    },
    onSuccess: (id) => {
      toast.success(lead ? 'Lead updated' : 'Lead created');
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['lead', id] });
      setOpen(false);
      if (!lead) {
        void notifyLeadsAdded({ lead_id: id });
        navigate(`/leads/${id}`);
      }
    },
    onError: (e) => {
      const msg = e.message.includes('leads_email_live_uniq')
        ? 'A lead with this email already exists. Search for it or merge instead.'
        : e.message;
      toast.error(msg);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) errs.email = 'Enter a valid email';
    if (!f.email.trim() && !f.phone.text.trim() && !f.first_name.trim() && !f.business_name.trim()) errs.first_name = 'Add at least a name, email, phone or business';
    const phoneError = phoneFromDraft(f.phone, lead).error;
    if (phoneError) errs.phone = phoneError;
    if (f.estimated_value && parseMoneyToCents(f.estimated_value) === null) errs.estimated_value = 'Enter an amount';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{lead ? 'Edit lead' : 'New lead'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="l-fn" error={errors.first_name}><Input id="l-fn" autoFocus value={f.first_name} onChange={set('first_name')} /></Field>
            <Field label="Last name" htmlFor="l-ln"><Input id="l-ln" value={f.last_name} onChange={set('last_name')} /></Field>
            <Field label="Email" htmlFor="l-em" error={errors.email}><Input id="l-em" type="email" value={f.email} onChange={set('email')} /></Field>
            <PhoneField id="l-ph" value={f.phone} onChange={(phone) => setF((s) => ({ ...s, phone }))} error={errors.phone} flagged={lead && phoneView(lead)?.flagged} />
            <Field label="Business name" htmlFor="l-bn"><Input id="l-bn" value={f.business_name} onChange={set('business_name')} /></Field>
            <Field label="Business website" htmlFor="l-web"><Input id="l-web" value={f.website} onChange={set('website')} placeholder="https://" /></Field>
            <Field label="Industry" htmlFor="l-ind"><Input id="l-ind" value={f.industry} onChange={set('industry')} /></Field>
            <Field label="Requested service" htmlFor="l-svc"><Input id="l-svc" value={f.requested_service} onChange={set('requested_service')} /></Field>
            <Field label="Budget" htmlFor="l-bud"><Input id="l-bud" value={f.budget_range} onChange={set('budget_range')} placeholder="$2,000 – $5,000" /></Field>
            <Field label="Estimated deal value ($)" htmlFor="l-val" error={errors.estimated_value}><Input id="l-val" inputMode="decimal" value={f.estimated_value} onChange={set('estimated_value')} /></Field>
            <Field label="Status" htmlFor="l-st"><NativeSelect id="l-st" options={LEAD_STATUSES} value={f.status} onChange={set('status')} /></Field>
            <Field label="Source" htmlFor="l-src"><NativeSelect id="l-src" options={LEAD_SOURCES} value={f.source} onChange={set('source')} /></Field>
            <Field label="Owner" htmlFor="l-own">
              <NativeSelect id="l-own" placeholder="Unassigned" options={team.filter((t) => t.is_active).map((t) => ({ value: t.id, label: t.full_name || t.email }))}
                value={f.owner_id} onChange={set('owner_id')} />
            </Field>
            <Field label={`Follow-up (${zoneName(timeZone)})`} htmlFor="l-fu"><Input id="l-fu" type="datetime-local" value={f.follow_up_at} onChange={set('follow_up_at')} /></Field>
          </div>
          <Field label="Tags" htmlFor="l-tags" hint="Comma separated"><Input id="l-tags" value={f.tags} onChange={set('tags')} /></Field>
          <Field label="Message / notes from lead" htmlFor="l-msg"><Textarea id="l-msg" value={f.message} onChange={set('message')} /></Field>

          <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <Switch id="l-tov" checked={f.temperature_override} onCheckedChange={(c) => setF((s) => ({ ...s, temperature_override: c }))} />
              <Label htmlFor="l-tov">Set temperature manually</Label>
            </div>
            {f.temperature_override ? (
              <NativeSelect aria-label="Temperature" options={TEMPERATURES} value={f.temperature} onChange={set('temperature')} className="w-32" />
            ) : <p className="text-xs text-muted-foreground">Calculated from the lead score.</p>}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Custom fields</p>
            <div className="space-y-2">
              {f.custom.map((c, i) => (
                <div key={i} className="flex gap-2">
                  <Input aria-label="Field name" placeholder="Field" value={c.key} className="w-40"
                    onChange={(e) => setF((s) => ({ ...s, custom: s.custom.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) }))} />
                  <Input aria-label="Field value" placeholder="Value" value={c.value}
                    onChange={(e) => setF((s) => ({ ...s, custom: s.custom.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) }))} />
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove field"
                    onClick={() => setF((s) => ({ ...s, custom: s.custom.filter((_, j) => j !== i) }))}><X /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setF((s) => ({ ...s, custom: [...s.custom, { key: '', value: '' }] }))}>
                <Plus /> Add field
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{lead ? 'Save changes' : 'Create lead'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
