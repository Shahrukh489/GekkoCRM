import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ArchiveRestore, ArrowLeft, ExternalLink, Pencil, Plus, Sparkles, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DetailRow, ErrorState, Section } from '@/components/common/page';
import { NativeSelect } from '@/components/common/form';
import { LeadStatusBadge, TemperatureBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Timeline } from '@/components/crm/timeline';
import { EntityTasks } from '@/components/crm/task-list';
import { Phone } from '@/components/common/phone';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { LEAD_SOURCES, LEAD_STATUSES, labelFor } from '@/lib/constants';
import { formatDateTime, formatMoney, fullName } from '@/lib/format';
import type { AttributionEvent, Lead, Update } from '@/lib/types';
import { LeadFormDialog } from './lead-form-dialog';
import { MergeLeadDialog } from './merge-lead-dialog';
import { DealFormDialog } from '@/features/pipeline/deal-form-dialog';

function TouchCard({ title, t }: { title: string; t?: AttributionEvent | null }) {
  const { timeZone } = useAuth();
  if (!t) return <div className="rounded-lg border p-3"><p className="text-xs font-medium text-muted-foreground">{title}</p><p className="mt-1 text-sm text-muted-foreground">Not captured</p></div>;
  const ids = [['gclid', t.gclid], ['gbraid', t.gbraid], ['wbraid', t.wbraid], ['fbclid', t.fbclid]].filter(([, v]) => v);
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="text-xs font-medium text-muted-foreground">{title} · {formatDateTime(t.occurred_at, timeZone)}</p>
      <dl className="mt-1">
        <DetailRow label="Source / medium">{[t.source, t.medium].filter(Boolean).join(' / ') || (t.referrer ? 'referral' : 'direct')}</DetailRow>
        {t.campaign && <DetailRow label="Campaign">{t.campaign}</DetailRow>}
        {t.content && <DetailRow label="Content">{t.content}</DetailRow>}
        {t.term && <DetailRow label="Term">{t.term}</DetailRow>}
        {t.landing_page && <DetailRow label="Landing page"><span className="break-all">{t.landing_page}</span></DetailRow>}
        {t.referrer && <DetailRow label="Referrer"><span className="break-all">{t.referrer}</span></DetailRow>}
        {ids.map(([k, v]) => <DetailRow key={k} label={k!.toUpperCase()}><code className="break-all text-xs">{v}</code></DetailRow>)}
      </dl>
    </div>
  );
}

export function LeadDetailPage() {
  const { id = '' } = useParams();
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const lead = useQuery({
    queryKey: ['lead', id],
    queryFn: async () => unwrap(await supabase.from('leads').select('*').eq('id', id).maybeSingle()) as Lead | null,
  });

  const related = useQuery({
    queryKey: ['lead', id, 'related'],
    enabled: Boolean(lead.data),
    queryFn: async () => {
      const [touches, subs, consent, deals] = await Promise.all([
        supabase.from('attribution_events').select('*').eq('lead_id', id).order('occurred_at'),
        supabase.from('lead_submissions').select('id,created_at,form_name,form_type,status,landing_page').eq('lead_id', id).order('created_at', { ascending: false }).limit(20),
        supabase.from('consent_records').select('*').eq('lead_id', id).order('recorded_at', { ascending: false }),
        supabase.from('deals').select('id,title,value_cents,mrr_cents,stage:pipeline_stages(name,kind)').eq('lead_id', id).is('deleted_at', null),
      ]);
      return { touches: unwrap(touches), subs: unwrap(subs), consent: unwrap(consent), deals: unwrap(deals) };
    },
  });

  const update = useMutation({
    mutationFn: async (patch: Update<'leads'>) => unwrap(await supabase.from('leads').update(patch).eq('id', id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['lead', id] }); qc.invalidateQueries({ queryKey: ['leads'] }); },
    onError: (e) => toast.error(e.message),
  });

  const convert = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('convert_lead_to_customer', { p_lead_id: id })),
    onSuccess: (customerId) => {
      toast.success('Customer record ready');
      qc.invalidateQueries({ queryKey: ['lead', id] });
      navigate(`/customers/${customerId}`);
    },
    onError: (e) => toast.error(e.message),
  });

  if (lead.error) return <ErrorState error={lead.error} onRetry={() => lead.refetch()} />;
  if (lead.isLoading) return <div className="space-y-4"><div className="h-10 w-64 animate-pulse rounded bg-muted" /><div className="h-96 animate-pulse rounded-xl bg-muted" /></div>;
  const l = lead.data;
  if (!l) return <ErrorState error={new Error('This lead does not exist or you do not have access.')} />;

  const merged = Boolean(l.merged_into_id);
  const archived = Boolean(l.deleted_at);
  const first = related.data?.touches.find((t) => t.id === l.first_touch_id) ?? related.data?.touches.find((t) => t.touch === 'first');
  const last = related.data?.touches.find((t) => t.id === l.last_touch_id);
  const latestConsent = Object.values(
    Object.fromEntries((related.data?.consent ?? []).slice().reverse().map((c) => [c.consent_type, c])),
  );

  return (
    <>
      <Link to="/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Leads</Link>

      {merged && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="size-4 text-amber-600" /> This lead was merged.
          <Link className="font-medium underline" to={`/leads/${l.merged_into_id}`}>Open the primary lead</Link>
        </div>
      )}
      {l.possible_duplicate_of && !merged && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="size-4 text-amber-600" /> Possible duplicate: another lead has the same phone number.
          <Link className="font-medium underline" to={`/leads/${l.possible_duplicate_of}`}>Review it</Link>
          {can('sales') && <Button variant="ghost" size="xs" onClick={() => update.mutate({ possible_duplicate_of: null })}>Not a duplicate</Button>}
        </div>
      )}

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{fullName(l)}</h1>
            <TemperatureBadge value={l.temperature} score={l.score} />
            <LeadStatusBadge value={l.status} />
            {archived && <Badge variant="outline">Archived</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[l.business_name, l.requested_service, `via ${labelFor(LEAD_SOURCES, l.source)}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        {can('sales') && !merged && (
          <div className="flex flex-wrap gap-2">
            <NativeSelect aria-label="Lead status" options={LEAD_STATUSES} value={l.status} className="w-44"
              onChange={(e) => update.mutate({ status: e.target.value }, { onSuccess: () => toast.success('Status updated') })} />
            <LeadFormDialog lead={l} trigger={<Button variant="outline" size="sm"><Pencil /> Edit</Button>} />
            <DealFormDialog defaults={{ lead_id: l.id, title: `${l.business_name ?? fullName(l)} — ${l.requested_service ?? 'New deal'}`, value_cents: l.estimated_value_cents ?? 0 }}
              trigger={<Button variant="outline" size="sm"><Plus /> Deal</Button>} />
            <MergeLeadDialog primary={l} suggestedId={l.possible_duplicate_of} />
            {l.converted_customer_id ? (
              <Button variant="outline" size="sm" asChild><Link to={`/customers/${l.converted_customer_id}`}><UserCheck /> Customer</Link></Button>
            ) : (
              <ConfirmDialog title="Convert to customer?" actionLabel="Convert"
                description="Creates a customer record (or links the existing one with this email) and marks the lead as converted. Revenue is only counted once a payment is confirmed."
                onConfirm={() => convert.mutate()} trigger={<Button variant="outline" size="sm"><Sparkles /> Convert</Button>} />
            )}
            {archived ? (
              <Button variant="outline" size="sm" onClick={() => update.mutate({ deleted_at: null }, { onSuccess: () => toast.success('Lead restored') })}><ArchiveRestore /> Restore</Button>
            ) : (
              <ConfirmDialog title="Archive this lead?" actionLabel="Archive"
                description="The lead is hidden from lists and reports but kept with its full history. You can restore it from the Archived filter."
                onConfirm={() => update.mutate({ deleted_at: new Date().toISOString() }, { onSuccess: () => { toast.success('Lead archived'); navigate('/leads'); } })}
                trigger={<Button variant="outline" size="sm"><Archive /> Archive</Button>} />
            )}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="space-y-6">
          <Section title="Details">
            <dl>
              <DetailRow label="Email">{l.email ? <a className="hover:underline" href={`mailto:${l.email}`}>{l.email}</a> : '—'}</DetailRow>
              <DetailRow label="Phone">{l.phone ? <Phone record={l} /> : '—'}</DetailRow>
              <DetailRow label="Business">{l.business_name}</DetailRow>
              <DetailRow label="Website">{l.website ? <a className="inline-flex items-center gap-1 hover:underline" href={l.website} target="_blank" rel="noopener noreferrer nofollow">{l.website.replace(/^https?:\/\//, '')}<ExternalLink className="size-3" /></a> : '—'}</DetailRow>
              <DetailRow label="Industry">{l.industry}</DetailRow>
              <DetailRow label="Service">{l.requested_service}</DetailRow>
              <DetailRow label="Budget">{l.budget_range}</DetailRow>
              <DetailRow label="Est. value">{formatMoney(l.estimated_value_cents)}</DetailRow>
              <DetailRow label="Owner">
                {can('sales') ? (
                  <NativeSelect aria-label="Owner" placeholder="Unassigned" value={l.owner_id ?? ''}
                    options={team.filter((t) => t.is_active).map((t) => ({ value: t.id, label: t.full_name || t.email }))}
                    onChange={(e) => update.mutate({ owner_id: e.target.value || null }, { onSuccess: () => toast.success('Owner updated') })} />
                ) : team.find((t) => t.id === l.owner_id)?.full_name}
              </DetailRow>
              <DetailRow label="Follow-up">{formatDateTime(l.follow_up_at, timeZone)}</DetailRow>
              <DetailRow label="Last contacted">{formatDateTime(l.last_contacted_at, timeZone)}</DetailRow>
              <DetailRow label="Created">{formatDateTime(l.created_at, timeZone)}</DetailRow>
              {l.tags.length > 0 && <DetailRow label="Tags"><span className="flex flex-wrap gap-1">{l.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}</span></DetailRow>}
              {Object.entries((l.custom_fields ?? {}) as Record<string, unknown>).map(([k, v]) => <DetailRow key={k} label={k}>{String(v)}</DetailRow>)}
            </dl>
            {l.message && <div className="mt-3 rounded-md bg-muted/50 p-3 text-sm"><p className="mb-1 text-xs font-medium text-muted-foreground">Their message</p><p className="whitespace-pre-wrap">{l.message}</p></div>}
          </Section>

          <Section title="Attribution">
            <div className="space-y-3">
              <TouchCard title="First touch" t={first} />
              <TouchCard title="Last touch" t={last} />
            </div>
          </Section>

          <Section title="Consent">
            {latestConsent.length === 0 ? <p className="text-sm text-muted-foreground">No consent preferences recorded.</p> : (
              <ul className="space-y-1 text-sm">
                {latestConsent.map((c) => (
                  <li key={c.id} className="flex justify-between">
                    <span>{c.consent_type.replace(/_/g, ' ')}</span>
                    <span className={c.granted ? 'text-success' : 'text-muted-foreground'}>{c.granted ? 'Granted' : 'Declined'} · {formatDateTime(c.recorded_at, timeZone, { hour: undefined, minute: undefined })}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Form submissions">
            {related.data?.subs.length ? (
              <ul className="divide-y text-sm">
                {related.data.subs.map((s) => (
                  <li key={s.id} className="py-2">
                    <p className="font-medium">{s.form_name ?? 'Website form'} <span className="text-xs font-normal text-muted-foreground">({s.status})</span></p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(s.created_at, timeZone)}{s.landing_page ? ` · ${s.landing_page}` : ''}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Created manually or by import.</p>}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Tasks"><EntityTasks entity={{ lead_id: l.id }} /></Section>
          {related.data && related.data.deals.length > 0 && (
            <Section title="Deals">
              <ul className="divide-y text-sm">
                {related.data.deals.map((d) => (
                  <li key={d.id} className="flex items-center justify-between py-2">
                    <Link to={`/pipeline?deal=${d.id}`} className="font-medium hover:underline">{d.title}</Link>
                    <span className="text-xs text-muted-foreground">{(d.stage as { name: string } | null)?.name} · {formatMoney(d.value_cents)}{d.mrr_cents ? ` + ${formatMoney(d.mrr_cents)}/mo` : ''}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Activity & notes"><Timeline entity={{ lead_id: l.id }} /></Section>
        </div>
      </div>
    </>
  );
}
