import { useMemo, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NativeSelect } from '@/components/common/form';
import { ErrorState, PageHeader, Section } from '@/components/common/page';
import { AppointmentFormDialog, type AppointmentDefaults } from '@/components/crm/appointment-form-dialog';
import { AppointmentDialog, AppointmentEvent, AppointmentList } from '@/components/crm/appointments';
import { APPOINTMENT_SELECT, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { dayLabel, groupByDay, isMonth, monthLabel, monthQueryRange, shiftMonth, today as todayIn } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@/lib/constants';
import { isoToLocalInput } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { cn } from '@/lib/utils';
import { SchedulingPanel } from './scheduling-panel';

const phone = window.matchMedia('(max-width: 767px)');
const usePhone = () => useSyncExternalStore((cb) => { phone.addEventListener('change', cb); return () => phone.removeEventListener('change', cb); }, () => phone.matches);

const PLUGINS = [dayGridPlugin, interactionPlugin];

export function CalendarPage() {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const isPhone = usePhone();
  const [params, setParams] = useSearchParams();
  const today = todayIn(timeZone);
  const month = isMonth(params.get('month')) ? params.get('month')! : today.slice(0, 7);
  const [filters, setFilters] = useState({ type: '', status: '', person: '' });
  const [pickedDay, setPickedDay] = useState('');
  const [listDay, setListDay] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AppointmentDefaults | null>(null);

  const query = useQuery({
    queryKey: ['appointments', 'month', month],
    queryFn: async () => {
      const { from, to } = monthQueryRange(month);
      return unwrap(await supabase.from('appointments').select(APPOINTMENT_SELECT).lt('starts_at', to).gt('ends_at', from).order('starts_at').limit(1000)) as unknown as Appointment[];
    },
    placeholderData: keepPreviousData,
  });

  const items = useMemo(() => (query.data ?? []).filter((a) =>
    (!filters.type || a.type === filters.type)
    && (filters.status === 'all' || (filters.status ? a.status === filters.status : a.status !== 'canceled'))
    && (!filters.person || (filters.person === 'none' ? !a.assignee_id : a.assignee_id === filters.person))), [query.data, filters]);
  const byDay = useMemo(() => groupByDay(items, timeZone), [items, timeZone]);
  // The calendar receives wall times as if they were UTC, so the time zone math happens only in lib/calendar.
  const events = useMemo(() => items.map((a) => ({
    id: a.id, start: `${isoToLocalInput(a.starts_at, timeZone)}:00Z`, end: `${isoToLocalInput(a.ends_at, timeZone)}:00Z`, extendedProps: { a, at: Date.parse(a.starts_at) },
  })), [items, timeZone]);

  const goTo = (m: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('month', m); return n; }, { replace: true });
  const selected = pickedDay.startsWith(month) ? pickedDay : today.startsWith(month) ? today : `${month}-01`;
  const add = (day: string) => setDraft({ start: `${day}T10:00` });
  const monthIsEmpty = query.isSuccess && !query.isPlaceholderData && ![...byDay.keys()].some((d) => d.startsWith(month));
  const openDayList = ({ date }: { date: Date }) => {
    setListDay(date.toISOString().slice(0, 10));
    return true as unknown as string; // anything but a view name or nothing, so FullCalendar does not open its own popover too
  };
  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters((s) => ({ ...s, [k]: e.target.value }));

  return (
    <>
      <PageHeader title="Calendar" description={`Appointments with leads and customers, in ${zoneName(timeZone)}.`}
        actions={can('sales') && <Button size="sm" onClick={() => add(selected)}><Plus /> New appointment</Button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => goTo(shiftMonth(month, -1))}><ChevronLeft /></Button>
        <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => goTo(shiftMonth(month, 1))}><ChevronRight /></Button>
        <Button variant="outline" size="sm" onClick={() => { goTo(today.slice(0, 7)); setPickedDay(today); }}>Today</Button>
        <h2 className="mx-2 text-lg font-semibold tracking-tight" aria-live="polite">{monthLabel(month)}</h2>
        <div className="flex w-full flex-wrap gap-2 lg:ml-auto lg:w-auto">
          <NativeSelect aria-label="Type" placeholder="All types" options={APPOINTMENT_TYPES} value={filters.type} onChange={setFilter('type')} className="min-w-36 flex-1 lg:flex-none" />
          <NativeSelect aria-label="Status" placeholder="All except canceled" options={[{ value: 'all', label: 'All statuses' }, ...APPOINTMENT_STATUSES]} value={filters.status} onChange={setFilter('status')} className="min-w-44 flex-1 lg:flex-none" />
          <NativeSelect aria-label="Assigned person" placeholder="Everyone" options={[{ value: 'none', label: 'Unassigned' }, ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))]} value={filters.person} onChange={setFilter('person')} className="min-w-36 flex-1 lg:flex-none" />
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-4">
          {query.error ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : query.isLoading ? (
            <div className="h-[36rem] animate-pulse rounded-xl bg-muted" aria-busy="true" aria-label="Loading calendar" />
          ) : (
            <>
              <div className={cn('crm-calendar overflow-hidden rounded-xl border bg-card', query.isPlaceholderData && 'opacity-60')}>
                <FullCalendar key={`${month}-${isPhone}`} plugins={PLUGINS} initialView="dayGridMonth" initialDate={`${month}-01`} timeZone="UTC" now={`${isoToLocalInput(new Date().toISOString(), timeZone)}:00Z`}
                  headerToolbar={false} firstDay={0} fixedWeekCount height="auto" events={isPhone ? [] : events} eventDisplay="block" displayEventTime={false}
                  eventOrder="at" eventOrderStrict dayMaxEvents={3} moreLinkClick={openDayList}
                  moreLinkContent={(i) => `+${i.num} more`} eventInteractive={false} eventClick={(i) => setOpenId(i.event.id)}
                  eventContent={(i) => <AppointmentEvent a={i.event.extendedProps.a as Appointment} />}
                  dateClick={(i) => { if (isPhone) setPickedDay(i.dateStr.slice(0, 10)); else if (can('sales')) add(i.dateStr.slice(0, 10)); }}
                  dayHeaderFormat={{ weekday: isPhone ? 'narrow' : 'short' }}
                  dayCellContent={isPhone ? (i) => {
                    const day = i.date.toISOString().slice(0, 10);
                    const n = byDay.get(day)?.length ?? 0;
                    return (
                      <button type="button" aria-pressed={day === selected} aria-label={`${dayLabel(day)}, ${n} appointment${n === 1 ? '' : 's'}`} onClick={() => setPickedDay(day)}
                        className={cn('flex size-10 flex-col items-center justify-center rounded-full text-sm', day === selected && 'bg-primary text-primary-foreground')}>
                        {i.dayNumberText}
                        <span className="flex h-1.5 gap-0.5" aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, k) => <span key={k} className="size-1 rounded-full bg-current" />)}</span>
                      </button>
                    );
                  } : undefined} />
              </div>
              {monthIsEmpty && <p className="text-center text-sm text-muted-foreground">No appointments {filters.type || filters.status || filters.person ? 'match these filters' : 'this month'}.{can('sales') && !isPhone && ' Click a day to add one.'}</p>}
              {isPhone && (
                <Section title={dayLabel(selected)} actions={can('sales') && <Button variant="outline" size="xs" onClick={() => add(selected)}><Plus /> Add</Button>}>
                  {byDay.get(selected)?.length ? <AppointmentList items={byDay.get(selected)!} onOpen={(a) => setOpenId(a.id)} /> : <p className="text-sm text-muted-foreground">No appointments.</p>}
                </Section>
              )}
              <ul className="flex flex-wrap gap-2 text-xs" aria-label="Legend">
                {APPOINTMENT_TYPES.map((t) => <li key={t.value} className={cn('rounded border px-1.5 py-0.5', t.color)}>{t.label}</li>)}
                <li className="rounded border border-dashed border-current px-1.5 py-0.5 text-muted-foreground">Requested</li>
                <li className="rounded border px-1.5 py-0.5 text-muted-foreground line-through">Canceled</li>
              </ul>
            </>
          )}
        </div>
        <SchedulingPanel onSchedule={setDraft} />
      </div>

      <Dialog open={Boolean(listDay)} onOpenChange={(o) => { if (!o) setListDay(null); }}>
        <DialogContent className="max-h-[80svh] overflow-y-auto">
          <DialogHeader><DialogTitle>{listDay && dayLabel(listDay)}</DialogTitle></DialogHeader>
          <AppointmentList items={(listDay && byDay.get(listDay)) || []} onOpen={(a) => { setListDay(null); setOpenId(a.id); }} />
        </DialogContent>
      </Dialog>
      <AppointmentDialog key={openId} appointment={query.data?.find((a) => a.id === openId) ?? null} onClose={() => setOpenId(null)} />
      <AppointmentFormDialog defaults={draft ?? undefined} open={Boolean(draft)} onOpenChange={(o) => { if (!o) setDraft(null); }} />
    </>
  );
}
