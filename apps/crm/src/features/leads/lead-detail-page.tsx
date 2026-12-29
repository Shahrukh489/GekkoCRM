import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowLeft, ChevronRight, ExternalLink, GitMerge, Mail, MessageSquareQuote, MoreHorizontal, Pencil,
  Phone as PhoneIcon, Plus, Sparkles, UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DetailRow, ErrorState, Section } from '@/components/common/page';
import { NativeSelect } from '@/components/common/form';
import { LeadStatusBadge, TemperatureBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Timeline } from '@/components/crm/timeline';
import { EntityAppointments } from '@/components/crm/appointments';
import { EntityTasks } from '@/components/crm/task-list';
import { Phone } from '@/components/common/phone';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { LEAD_SOURCES, LEAD_STATUSES, labelFor } from '@/lib/constants';
import { formatDateTime, formatMoney, fullName, initials, readableDates, relativeTime } from '@/lib/format';
import { phoneView } from '@/lib/phone';
import type { AttributionEvent, Lead, Update } from '@/lib/types';
import { LeadFormDialog } from './lead-form-dialog';
import { MergeLeadDialog } from './merge-lead-dialog';
import { DealFormDialog } from '@/features/pipeline/deal-form-dialog';

const TOUCH_FIELDS = ['source', 'medium', 'campaign', 'content', 'term', 'landing_page', 'referrer', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;
const sameTouch = (a: AttributionEvent, b: AttributionEvent) => TOUCH_FIELDS.every((k) => (a[k] ?? '') === (b[k] ?? ''));

function Touch({ title, t }: { title?: string; t: AttributionEvent }) {
  const { timeZone } = useAuth();
  const ids = [['gclid', t.gclid], ['gbraid', t.gbraid], ['wbraid', t.wbraid], ['fbclid', t.fbclid]].filter(([, v]) => v);
  return (
    <div>
      {title && <p className="mb-1 text-xs font-medium text-muted-foreground">{title} · {formatDateTime(t.occurred_at, timeZone)}</p>}
      <dl>
        <DetailRow label="Channel">{[t.source, t.medium].filter(Boolean).join(' / ') || (t.referrer ? 'referral' : 'direct')}</DetailRow>
        {t.campaign && <DetailRow label="Campaign">{t.campaign}</DetailRow>}
        {t.content && <DetailRow label="Ad content">{t.content}</DetailRow>}
        {t.term && <DetailRow label="Search term">{t.term}</DetailRow>}
        {t.landing_page && <DetailRow label="Landing page"><span className="break-all">{t.landing_page}</span></DetailRow>}
        {t.referrer && <DetailRow label="Referrer"><span className="break-all">{t.referrer}</span></DetailRow>}
        {ids.map(([k, v]) => <DetailRow key={k} label={k!.toUpperCase()}><code className="break-all text-xs">{v}</code></DetailRow>)}
      </dl>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
      <div className="flex min-h-9 items-center text-sm font-medium">{children}</div>
    </div>
  );
}

export function LeadDetailPage() {
  const { id = '' } = useParams();
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<'edit' | 'merge' | 'convert' | 'archive' | null>(null);
  const dialogProps = (name: NonNullable<typeof dialog>) => ({ open: dialog === name, onOpenChange: (o: boolean) => setDialog(o ? name : null) });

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

  const canEdit = can('sales') && !merged;
  const callHref = phoneView(l)?.href;
  const activeTeam = team.filter((t) => t.is_active || t.id === l.owner_id).map((t) => ({ value: t.id, label: t.full_name || t.email }));
  const missing = [['website', l.website], ['industry', l.industry], ['service', l.requested_service], ['budget', l.budget_range], ['estimated value', l.estimated_value_cents]]
    .filter(([, v]) => v === null || v === '').map(([k]) => k);
  const oneTouch = first && last && sameTouch(first, last);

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

      <div className="mb-6 rounded-xl border bg-card">
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="size-12 shrink-0"><AvatarFallback className="bg-primary/10 font-semibold text-primary">{initials(fullName(l))}</AvatarFallback></Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight">{fullName(l)}</h1>
                <TemperatureBadge value={l.temperature} score={l.score} />
                {!canEdit && <LeadStatusBadge value={l.status} />}
                {archived && <Badge variant="outline">Archived</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {[l.business_name, labelFor(LEAD_SOURCES, l.source)].filter(Boolean).join(' · ')}
                {' · '}<time title={formatDateTime(l.created_at, timeZone)}>Added {relativeTime(l.created_at)}</time>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {callHref && <Button size="sm" asChild><a href={callHref}><PhoneIcon /> Call</a></Button>}
            {l.email && <Button variant="outline" size="sm" asChild><a href={`mailto:${l.email}`}><Mail /> Email</a></Button>}
            {canEdit && (
              <>
                <DealFormDialog defaults={{ lead_id: l.id, title: `${l.business_name ?? fullName(l)} — ${l.requested_service ?? 'New deal'}`, value_cents: l.estimated_value_cents ?? 0 }}
                  trigger={<Button variant="outline" size="sm"><Plus /> New deal</Button>} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="outline" size="icon-sm" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem onSelect={() => setDialog('edit')}><Pencil /> Edit details</DropdownMenuItem>
                    {!l.converted_customer_id && <DropdownMenuItem onSelect={() => setDialog('convert')}><Sparkles /> Convert to customer</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => setDialog('merge')}><GitMerge /> Merge a duplicate</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {archived
                      ? <DropdownMenuItem onSelect={() => update.mutate({ deleted_at: null }, { onSuccess: () => toast.success('Lead restored') })}><ArchiveRestore /> Restore</DropdownMenuItem>
                      : <DropdownMenuItem onSelect={() => setDialog('archive')}><Archive /> Archive</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
            {l.converted_customer_id && <Button variant="outline" size="sm" asChild><Link to={`/customers/${l.converted_customer_id}`}><UserCheck /> View customer</Link></Button>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t p-4 sm:px-5 lg:grid-cols-4">
          <Fact label="Status">
            {canEdit ? <NativeSelect aria-label="Lead status" options={LEAD_STATUSES} value={l.status} className="w-full max-w-56" disabled={update.isPending}
              onChange={(e) => update.mutate({ status: e.target.value }, { onSuccess: () => toast.success('Status updated') })} /> : <LeadStatusBadge value={l.status} />}
          </Fact>
          <Fact label="Owner">
            {canEdit ? <NativeSelect aria-label="Owner" placeholder="Unassigned" value={l.owner_id ?? ''} options={activeTeam} className="w-full max-w-56" disabled={update.isPending}
              onChange={(e) => update.mutate({ owner_id: e.target.value || null }, { onSuccess: () => toast.success('Owner updated') })} />
              : activeTeam.find((t) => t.value === l.owner_id)?.label ?? 'Unassigned'}
          </Fact>
          <Fact label="Next follow-up">{l.follow_up_at ? formatDateTime(l.follow_up_at, timeZone) : <span className="font-normal text-muted-foreground">Not scheduled</span>}</Fact>
          <Fact label="Last contacted">{l.last_contacted_at ? formatDateTime(l.last_contacted_at, timeZone) : <span className="font-normal text-muted-foreground">Not yet</span>}</Fact>
        </div>
      </div>

      {canEdit && (
        <>
          <LeadFormDialog lead={l} {...dialogProps('edit')} />
          <MergeLeadDialog primary={l} suggestedId={l.possible_duplicate_of} {...dialogProps('merge')} />
          <ConfirmDialog title="Convert to customer?" actionLabel="Convert" {...dialogProps('convert')}
            description="Creates a customer record (or links the existing one with this email) and marks the lead as converted. Revenue is only counted once a payment is confirmed."
            onConfirm={() => convert.mutate()} />
          <ConfirmDialog title="Archive this lead?" actionLabel="Archive" {...dialogProps('archive')}
            description="The lead is hidden from lists and reports but kept with its full history. You can restore it from the Archived filter."
            onConfirm={() => update.mutate({ deleted_at: new Date().toISOString() }, { onSuccess: () => { toast.success('Lead archived'); navigate('/leads'); } })} />
        </>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="min-w-0 space-y-6">
          {l.message && (
            <div className="flex gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 text-sm">
                <h2 className="text-xs font-medium text-muted-foreground">Their message</h2>
                <p className="mt-0.5 whitespace-pre-wrap break-words font-medium">{readableDates(l.message, timeZone)}</p>
              </div>
            </div>
          )}
          <Section title="Activity & notes"><Timeline entity={{ lead_id: l.id }} /></Section>
        </div>

        <div className="min-w-0 space-y-6">
          <Section title="Details" actions={canEdit && <Button variant="ghost" size="xs" onClick={() => setDialog('edit')}><Pencil /> Edit</Button>}>
            <dl>
              {l.phone && <DetailRow label="Phone"><Phone record={l} /></DetailRow>}
              {l.email && <DetailRow label="Email"><a className="break-all hover:underline" href={`mailto:${l.email}`}>{l.email}</a></DetailRow>}
              {l.business_name && <DetailRow label="Business">{l.business_name}</DetailRow>}
              {l.website && <DetailRow label="Website"><a className="inline-flex items-center gap-1 break-all hover:underline" href={l.website} target="_blank" rel="noopener noreferrer nofollow">{l.website.replace(/^https?:\/\//, '')}<ExternalLink className="size-3 shrink-0" /></a></DetailRow>}
              {l.industry && <DetailRow label="Industry">{l.industry}</DetailRow>}
              {l.requested_service && <DetailRow label="Service">{l.requested_service}</DetailRow>}
              {l.budget_range && <DetailRow label="Budget">{l.budget_range}</DetailRow>}
              {l.estimated_value_cents !== null && <DetailRow label="Est. value">{formatMoney(l.estimated_value_cents)}</DetailRow>}
              <DetailRow label="Created">{formatDateTime(l.created_at, timeZone)}</DetailRow>
              {l.tags.length > 0 && <DetailRow label="Tags"><span className="flex flex-wrap gap-1">{l.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}</span></DetailRow>}
              {Object.entries((l.custom_fields ?? {}) as Record<string, unknown>).map(([k, v]) => <DetailRow key={k} label={k}>{String(v)}</DetailRow>)}
            </dl>
            {missing.length > 0 && <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Not filled in: {missing.join(', ')}</p>}
          </Section>

          <Section title="Appointments"><EntityAppointments link={{ kind: 'lead', id: l.id, label: fullName(l) }} readOnly={merged} /></Section>

          <Section title="Tasks"><EntityTasks entity={{ lead_id: l.id }} /></Section>

          {related.data && related.data.deals.length > 0 && (
            <Section title="Deals">
              <ul className="divide-y text-sm">
                {related.data.deals.map((d) => (
                  <li key={d.id} className="py-2 first:pt-0 last:pb-0">
                    <Link to={`/pipeline?deal=${d.id}`} className="font-medium hover:underline">{d.title}</Link>
                    <p className="text-xs text-muted-foreground">{(d.stage as { name: string } | null)?.name} · {formatMoney(d.value_cents)}{d.mrr_cents ? ` + ${formatMoney(d.mrr_cents)}/mo` : ''}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Where they came from">
            {related.error ? <p className="text-sm text-destructive">Couldn't load this. Refresh to try again.</p>
              : related.isLoading ? <div className="h-16 animate-pulse rounded bg-muted" />
              : oneTouch ? <Touch t={last} />
              : first || last ? <div className="space-y-4">{first && <Touch title="First visit" t={first} />}{last && <Touch title="Latest visit" t={last} />}</div>
              : <p className="text-sm text-muted-foreground">No campaign details were captured.</p>}
            {related.data && (
              <details className="group mt-3 border-t pt-3 text-sm">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /> Form history and consent
                </summary>
                <div className="mt-3 space-y-3">
                  {related.data.subs.length ? (
                    <ul className="space-y-2">
                      {related.data.subs.map((s) => (
                        <li key={s.id}>
                          <p>{s.form_name ?? 'Website form'} <span className="text-xs text-muted-foreground">({s.status})</span></p>
                          <p className="break-all text-xs text-muted-foreground">{formatDateTime(s.created_at, timeZone)}{s.landing_page ? ` · ${s.landing_page}` : ''}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-muted-foreground">Created manually or by import.</p>}
                  {latestConsent.length === 0 ? <p className="text-muted-foreground">No consent preferences recorded.</p> : (
                    <ul className="space-y-1">
                      {latestConsent.map((c) => (
                        <li key={c.id} className="flex justify-between gap-2">
                          <span>{c.consent_type.replace(/_/g, ' ')}</span>
                          <span className={c.granted ? 'text-success' : 'text-muted-foreground'}>{c.granted ? 'Granted' : 'Declined'} · {formatDateTime(c.recorded_at, timeZone, { hour: undefined, minute: undefined })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
