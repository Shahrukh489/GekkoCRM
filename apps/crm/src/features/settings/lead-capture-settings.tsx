import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Field, NativeSelect } from '@/components/common/form';
import { Section } from '@/components/common/page';
import { useAuth } from '@/hooks/use-auth';
import { useSetting, useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';

interface CaptureCfg { follow_up_due_minutes: number; default_assignee_id: string | null; rate_limit_per_ip_per_hour: number; min_fill_seconds: number }

function CodeBlock({ code }: { code: string }) {
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-4 text-xs leading-relaxed text-zinc-100"><code>{code}</code></pre>
      <Button size="icon-xs" variant="secondary" className="absolute right-2 top-2" aria-label="Copy code"
        onClick={() => navigator.clipboard.writeText(code).then(() => toast.success('Copied'))}><Copy /></Button>
    </div>
  );
}

export function LeadCaptureSettings() {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const { data } = useSetting<CaptureCfg>('lead_capture');
  const qc = useQueryClient();
  const [cfg, setCfg] = useState<CaptureCfg | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (data) setCfg(data); }, [data]);

  const endpoint = `${import.meta.env.VITE_SUPABASE_URL ?? 'https://<project>.supabase.co'}/functions/v1/lead-submit`;
  const scriptUrl = `${window.location.origin}/gecko-leads.js`;

  const subs = useQuery({
    queryKey: ['lead_submissions', 'recent'],
    queryFn: async () => unwrap(await supabase.from('lead_submissions').select('id,created_at,status,reject_reason,form_name,landing_page,lead_id').order('created_at', { ascending: false }).limit(25)),
  });

  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.from('app_settings').update({ value: { ...cfg } }).eq('key', 'lead_capture')),
    onSuccess: () => { toast.success('Lead capture settings saved'); qc.invalidateQueries({ queryKey: ['app_settings'] }); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="max-w-4xl space-y-6">
      <Section title="Connect your website forms">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>Add the capture script once, site-wide (before <code>&lt;/body&gt;</code>). It records UTM parameters and ad click IDs (gclid, gbraid, wbraid, fbclid) for first- and last-touch attribution.
            <div className="mt-2"><CodeBlock code={`<script src="${scriptUrl}"\n  data-endpoint="${endpoint}"\n  data-gads-send-to="AW-XXXXXXXXX/XXXXXXXXXXXX"\n  defer></script>`} /></div>
          </li>
          <li>Mark each lead form with <code>data-gecko-form</code> (contact, demo, consultation, quote, service, landing or booking). Field names such as name, email, phone, company, website, service, budget and message are mapped automatically.
            <div className="mt-2"><CodeBlock code={`<form data-gecko-form="quote" data-gecko-form-name="Website quote">\n  ...your existing fields...\n</form>`} /></div>
          </li>
          <li>Remove the old Google Ads conversion trigger from the submit button. The script fires the conversion only after the CRM confirms the lead was saved.</li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">Endpoint: <code className="break-all">{endpoint}</code>. Allowed origins are set with the <code>LEAD_ALLOWED_ORIGINS</code> secret.</p>
      </Section>

      {can('admin') && cfg && (
        <Section title="Capture behaviour">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Follow-up task due after (minutes)" htmlFor="lc-due"><Input id="lc-due" type="number" min={0} value={cfg.follow_up_due_minutes} onChange={(e) => setCfg({ ...cfg, follow_up_due_minutes: Number(e.target.value) })} /></Field>
            <Field label="Assign new website leads to" htmlFor="lc-assignee">
              <NativeSelect id="lc-assignee" placeholder="Nobody (team notified)" value={cfg.default_assignee_id ?? ''} onChange={(e) => setCfg({ ...cfg, default_assignee_id: e.target.value || null })}
                options={team.filter((t) => t.is_active && t.role !== 'viewer').map((t) => ({ value: t.id, label: t.full_name || t.email }))} />
            </Field>
            <Field label="Max submissions per visitor IP per hour" htmlFor="lc-rate"><Input id="lc-rate" type="number" min={1} value={cfg.rate_limit_per_ip_per_hour} onChange={(e) => setCfg({ ...cfg, rate_limit_per_ip_per_hour: Number(e.target.value) })} /></Field>
            <Field label="Minimum seconds to fill a form (bot trap)" htmlFor="lc-min"><Input id="lc-min" type="number" min={0} value={cfg.min_fill_seconds} onChange={(e) => setCfg({ ...cfg, min_fill_seconds: Number(e.target.value) })} /></Field>
          </div>
          <Button className="mt-4" size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>
        </Section>
      )}

      <Section title="Recent submissions">
        {subs.data?.length ? (
          <ul className="divide-y text-sm">
            {subs.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2">
                  <Badge variant={s.status === 'rejected' ? 'outline' : 'secondary'}>{s.status}</Badge>
                  {s.form_name ?? 'Unnamed form'}{s.reject_reason && <span className="text-xs text-muted-foreground">({s.reject_reason})</span>}
                </span>
                <span className="text-xs text-muted-foreground">{formatDateTime(s.created_at, timeZone)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No submissions received yet.</p>}
      </Section>
    </div>
  );
}
