import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CircleDashed, Clock } from 'lucide-react';
import { Section } from '@/components/common/page';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';

const PLANNED = [
  { name: 'Stripe', phase: 2, needs: 'Stripe secret key and webhook signing secret (test mode first)' },
  { name: 'Resend (email)', phase: 4, needs: 'Resend API key and a verified sending domain. Optional now for new-lead admin emails.' },
  { name: 'Meta Lead Ads', phase: 3, needs: 'Meta app, Page access token, app review for leads_retrieval' },
  { name: 'Google Ads', phase: 3, needs: 'Google Ads API developer token, OAuth client, conversion action IDs' },
  { name: 'Gmail', phase: 4, needs: 'Google OAuth client (optional two-way sync)' },
  { name: 'Google Calendar', phase: 4, needs: 'Google OAuth client' },
  { name: 'AI provider', phase: 5, needs: 'API key for the chosen LLM provider' },
];

export function IntegrationsSettings() {
  const { timeZone } = useAuth();
  // "Connected" only when verified by real data: the website has delivered a recorded submission.
  const website = useQuery({
    queryKey: ['integration', 'website'],
    queryFn: async () => {
      const { data } = await supabase.from('lead_submissions').select('created_at').neq('status', 'rejected').eq('source', 'website')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      return data;
    },
  });

  return (
    <div className="max-w-3xl space-y-3">
      <Section title="Existing website">
        {website.data ? (
          <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-success" /> Receiving leads · last successful submission {formatDateTime(website.data.created_at, timeZone)}</p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Clock className="size-4" /> Waiting for the first verified submission. See the Website lead capture tab.</p>
        )}
      </Section>
      {PLANNED.map((i) => (
        <div key={i.name} className="flex items-start justify-between gap-4 rounded-xl border bg-card p-4">
          <div>
            <p className="font-medium">{i.name}</p>
            <p className="text-xs text-muted-foreground">Requires: {i.needs}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"><CircleDashed className="size-3.5" /> Not configured · Phase {i.phase}</span>
        </div>
      ))}
    </div>
  );
}
