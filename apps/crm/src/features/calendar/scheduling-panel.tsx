import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Section } from '@/components/common/page';
import type { AppointmentDefaults } from '@/components/crm/appointment-form-dialog';
import { useAuth } from '@/hooks/use-auth';
import { requestedTime } from '@/lib/calendar';
import { formatDateTime, fullName, isoToLocalInput } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';

const RECENT_MS = 14 * 864e5;

/** Leads who asked for a time on a form and have no appointment yet. Requests only: nothing is booked until someone picks a time. */
export function SchedulingPanel({ onSchedule }: { onSchedule: (d: AppointmentDefaults) => void }) {
  const { can, timeZone } = useAuth();
  const [older, setOlder] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['appointments', 'requests'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('leads').select('id,first_name,last_name,business_name,email,message,appointments(id)')
        .like('message', 'Good time to talk:%').is('deleted_at', null).is('merged_into_id', null).not('status', 'in', '(converted,unqualified)').limit(1000));
      const now = Date.now();
      return rows.filter((l) => l.appointments.length === 0)
        .flatMap((l) => { const asked = requestedTime(l.message); return asked ? [{ ...l, asked, recent: Date.parse(asked.iso) > now - RECENT_MS, upcoming: Date.parse(asked.iso) > now }] : []; })
        .sort((a, b) => b.asked.iso.localeCompare(a.asked.iso));
    },
  });
  const recent = data?.filter((r) => r.recent) ?? [];
  const shown = older ? data ?? [] : recent;
  const olderCount = (data?.length ?? 0) - recent.length;

  return (
    <Section title={`Needs scheduling${data ? ` · ${recent.length}` : ''}`}>
      {isLoading ? <div className="h-24 animate-pulse rounded bg-muted" />
        : error ? <div className="text-sm text-destructive">Couldn't load requests. <button className="underline" onClick={() => refetch()}>Try again</button></div>
        : (
          <>
            {shown.length === 0 ? <p className="text-sm text-muted-foreground">No recent requests.</p> : (
              <ul className="max-h-[32rem] divide-y overflow-y-auto text-sm">
                {shown.map((r) => (
                  <li key={r.id} className="space-y-1 py-3 first:pt-0">
                    <Link to={`/leads/${r.id}`} className="font-medium hover:underline">{fullName(r)}</Link>
                    <p className="text-xs text-muted-foreground">Asked for {formatDateTime(r.asked.iso, timeZone, { weekday: 'short', timeZoneName: 'shortGeneric' })}</p>
                    <p className="text-xs text-muted-foreground">Their time zone: {r.asked.offset ?? 'not given'}{!r.upcoming && ' · time has passed'}</p>
                    {can('sales') && <Button variant="outline" size="xs" onClick={() => onSchedule({
                      link: { kind: 'lead', id: r.id, label: fullName(r) }, start: r.upcoming ? isoToLocalInput(r.asked.iso, timeZone) : '',
                    })}>Choose a time</Button>}
                  </li>
                ))}
              </ul>
            )}
            {olderCount > 0 && <Button variant="ghost" size="xs" className="mt-3" onClick={() => setOlder(!older)}>{older ? 'Hide older' : `Show older (${olderCount})`}</Button>}
          </>
        )}
    </Section>
  );
}
