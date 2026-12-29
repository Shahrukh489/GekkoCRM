import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NativeSelect } from '@/components/common/form';
import { ErrorState, PageHeader, Section } from '@/components/common/page';
import { AppointmentDetails } from '@/components/crm/appointment-details';
import { AppointmentFormDialog, type AppointmentDefaults } from '@/components/crm/appointment-form-dialog';
import { AppointmentEvent, AppointmentList } from '@/components/crm/appointments';
import { APPOINTMENT_SELECT, useUpdateAppointment, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { usePhone } from '@/hooks/use-phone';
import { dayLabel, draggedTimes, gridTimes, groupByDay, isDay, queryRange, shiftView, today as todayIn, viewDays, viewLabel, VIEWS, type View } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@/lib/constants';
import { isoToLocalInput } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { cn } from '@/lib/utils';
import { MoveDialog, type Move } from './move-dialog';
import { SchedulingPanel } from './scheduling-panel';

const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin];
const FC_VIEW = { day: 'timeGridDay', work_week: 'timeGridWeek', week: 'timeGridWeek', month: 'dayGridMonth' } as const;
const WEEKEND = [0, 6];
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

// Phones and larger screens remember their own choice, because a phone starts on Day.
const viewKey = (isPhone: boolean) => (isPhone ? 'calendar-view-phone' : 'calendar-view');
const savedView = (isPhone: boolean): View => VIEWS.find((v) => v.value === localStorage.getItem(viewKey(isPhone)))?.value ?? (isPhone ? 'day' : 'work_week');

export function CalendarPage() {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const isPhone = usePhone();
  const update = useUpdateAppointment();
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState<Partial<Record<'phone' | 'wide', View>>>({});
  const view = picked[isPhone ? 'phone' : 'wide'] ?? savedView(isPhone);
  const isMonth = view === 'month';
  const today = todayIn(timeZone);
  const date = isDay(params.get('date')) ? params.get('date')! : today;
  const days = useMemo(() => viewDays(view, date), [view, date]);
  const [filters, setFilters] = useState({ type: '', status: '', person: '' });
  const [listDay, setListDay] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ id: string; el?: HTMLElement } | null>(null);
  const [draft, setDraft] = useState<AppointmentDefaults | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const cardClosedAt = useRef(0);

  const range = queryRange(days);
  const query = useQuery({
    queryKey: ['appointments', 'range', range.from, range.to],
    queryFn: async () => unwrap(await supabase.from('appointments').select(APPOINTMENT_SELECT)
      .lt('starts_at', range.to).gt('ends_at', range.from).order('starts_at').limit(1000)) as unknown as Appointment[],
    placeholderData: keepPreviousData,
  });

  const items = useMemo(() => (query.data ?? []).filter((a) =>
    (!filters.type || a.type === filters.type)
    && (filters.status === 'all' || (filters.status ? a.status === filters.status : a.status !== 'canceled'))
    && (!filters.person || (filters.person === 'none' ? !a.assignee_id : a.assignee_id === filters.person))), [query.data, filters]);
  const byDay = useMemo(() => groupByDay(items, timeZone), [items, timeZone]);
  // The calendar receives wall times as if they were UTC, so the time zone math happens only in lib/calendar.
  const events = useMemo(() => items.map((a) => ({ id: a.id, ...gridTimes(a, timeZone), extendedProps: { a, at: Date.parse(a.starts_at) } })), [items, timeZone]);

  const goTo = (d: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('date', d); return n; }, { replace: true });
  const step = (by: number) => {
    const next = shiftView(view, date, by);
    goTo(isMonth && today.startsWith(next.slice(0, 7)) ? today : next);
  };
  const pickView = (v: View) => {
    localStorage.setItem(viewKey(isPhone), v);
    setPicked((p) => ({ ...p, [isPhone ? 'phone' : 'wide']: v }));
  };
  const newDay = days.includes(date) ? date : days[0];
  const add = (start: string) => setDraft({ start });
  const isEmpty = query.isSuccess && !query.isPlaceholderData && !days.some((d) => (!isMonth || d.startsWith(date.slice(0, 7))) && byDay.has(d));
  const openDayList = ({ date: d }: { date: Date }) => {
    setListDay(d.toISOString().slice(0, 10));
    return true as unknown as string; // anything but a view name or nothing, so FullCalendar does not open its own popover too
  };
  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters((s) => ({ ...s, [k]: e.target.value }));

  const clickDate = (at: Date) => {
    if (isMonth && isPhone) return goTo(at.toISOString().slice(0, 10));
    // The click that closes an open card should not also start a new meeting.
    if (!can('sales') || performance.now() - cardClosedAt.current < 500) return;
    if (isMonth) return add(`${at.toISOString().slice(0, 10)}T10:00`);
    add(new Date(Math.floor(at.getTime() / 18e5) * 18e5).toISOString().slice(0, 16)); // the start of the half hour
  };
  const dragged = (kind: 'move' | 'resize', a: Appointment, wall: Date | null, revert: () => void) => {
    const to = wall && draggedTimes(a, kind, wall.toISOString().slice(0, 16), timeZone);
    if (!to) { revert(); toast.error('That time does not exist: clocks go forward that day.'); return; }
    setMove({ a, to, revert });
  };
  const saveMove = () => {
    if (!move) return;
    update.mutate({ id: move.a.id, patch: { starts_at: move.to.starts_at, ends_at: move.to.ends_at }, done: 'Meeting rescheduled' }, { onError: move.revert });
    setMove(null);
  };

  return (
    <>
      <PageHeader title="Calendar" description={`Appointments with leads and customers, in ${zoneName(timeZone)}.`}
        actions={can('sales') && <Button size="sm" onClick={() => add(`${newDay}T10:00`)}><Plus /> New meeting</Button>} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => goTo(today)}>Today</Button>
        <Button variant="outline" size="icon-sm" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft /></Button>
        <Button variant="outline" size="icon-sm" aria-label="Next" onClick={() => step(1)}><ChevronRight /></Button>
        <h2 className="mx-1 text-lg font-semibold tracking-tight" aria-live="polite">{viewLabel(view, date)}</h2>
        <div role="group" aria-label="View" className="flex w-full rounded-lg bg-muted p-0.5 sm:ml-auto sm:w-auto">
          {VIEWS.map((v) => (
            <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => pickView(v.value)}
              className={cn('flex-1 whitespace-nowrap rounded-md px-3 py-1 text-sm text-muted-foreground hover:text-foreground', view === v.value && 'bg-background font-medium text-foreground shadow-sm')}>{v.label}</button>
          ))}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <NativeSelect aria-label="Type" placeholder="All types" options={APPOINTMENT_TYPES} value={filters.type} onChange={setFilter('type')} className="min-w-36 flex-1 sm:flex-none" />
        <NativeSelect aria-label="Status" placeholder="All except canceled" options={[{ value: 'all', label: 'All statuses' }, ...APPOINTMENT_STATUSES]} value={filters.status} onChange={setFilter('status')} className="min-w-44 flex-1 sm:flex-none" />
        <NativeSelect aria-label="Assigned person" placeholder="Everyone" options={[{ value: 'none', label: 'Unassigned' }, ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))]} value={filters.person} onChange={setFilter('person')} className="min-w-36 flex-1 sm:flex-none" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-4">
          {query.error ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : query.isLoading ? (
            <div className="h-[36rem] animate-pulse rounded-xl bg-muted" aria-busy="true" aria-label="Loading calendar" />
          ) : (
            <>
              <div className={cn('crm-calendar overflow-hidden rounded-xl border bg-card', query.isPlaceholderData && 'opacity-60')}>
                <FullCalendar key={`${view}-${days[0]}-${isPhone}`} plugins={PLUGINS} initialView={FC_VIEW[view]} initialDate={isMonth ? `${date.slice(0, 7)}-01` : date}
                  timeZone="UTC" now={() => `${isoToLocalInput(new Date().toISOString(), timeZone)}:00Z`} headerToolbar={false} firstDay={0} fixedWeekCount
                  hiddenDays={view === 'work_week' ? WEEKEND : []} height={isMonth ? 'auto' : 'max(28rem, calc(100svh - 17rem))'}
                  events={isMonth && isPhone ? [] : events} eventDisplay="block" displayEventTime={false} eventOrder="at" eventOrderStrict
                  allDaySlot={false} scrollTime="08:00:00" nowIndicator slotEventOverlap={false} slotDuration="00:15:00" slotLabelInterval="01:00:00" eventMinHeight={20}
                  slotLabelContent={(i) => `${i.date.getUTCHours() % 12 || 12} ${i.date.getUTCHours() < 12 ? 'AM' : 'PM'}`}
                  dayMaxEvents={isMonth ? 3 : false} moreLinkClick={openDayList} moreLinkContent={(i) => `+${i.num} more`}
                  eventInteractive={false} eventClick={(i) => setOpened({ id: i.event.id, el: i.el.querySelector<HTMLElement>('button') ?? i.el })}
                  eventContent={(i) => <AppointmentEvent a={i.event.extendedProps.a as Appointment} block={!isMonth} />}
                  editable={!isMonth && can('sales')} dateClick={(i) => clickDate(i.date)}
                  eventDrop={(i) => dragged('move', i.event.extendedProps.a as Appointment, i.event.start, i.revert)}
                  eventResize={(i) => dragged('resize', i.event.extendedProps.a as Appointment, i.event.end, i.revert)}
                  dayHeaderContent={(i) => (isMonth ? (isPhone ? i.text.slice(0, 1) : i.text) : (
                    <span className={cn('flex flex-col items-center gap-0.5', i.isToday && 'text-primary')}>
                      {WEEKDAY.format(i.date)}
                      <span className={cn('flex size-7 items-center justify-center rounded-full text-sm font-semibold', i.isToday ? 'bg-primary text-primary-foreground' : 'text-foreground')}>{i.date.getUTCDate()}</span>
                    </span>
                  ))}
                  dayCellContent={isMonth && isPhone ? (i) => {
                    const day = i.date.toISOString().slice(0, 10);
                    const n = byDay.get(day)?.length ?? 0;
                    return (
                      <button type="button" aria-pressed={day === date} aria-label={`${dayLabel(day)}, ${n} appointment${n === 1 ? '' : 's'}`} onClick={() => goTo(day)}
                        className={cn('flex size-10 flex-col items-center justify-center rounded-full text-sm', day === date && 'bg-primary text-primary-foreground')}>
                        {i.dayNumberText}
                        <span className="flex h-1.5 gap-0.5" aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, k) => <span key={k} className="size-1 rounded-full bg-current" />)}</span>
                      </button>
                    );
                  } : undefined} />
              </div>
              {isEmpty && <p className="text-center text-sm text-muted-foreground">No appointments {filters.type || filters.status || filters.person ? 'match these filters' : `this ${isMonth ? 'month' : view === 'day' ? 'day' : 'week'}`}.</p>}
              {isMonth && isPhone && (
                <Section title={dayLabel(date)} actions={can('sales') && <Button variant="outline" size="xs" onClick={() => add(`${date}T10:00`)}><Plus /> Add</Button>}>
                  {byDay.get(date)?.length ? <AppointmentList items={byDay.get(date)!} onOpen={(a) => setOpened({ id: a.id })} /> : <p className="text-sm text-muted-foreground">No appointments.</p>}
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
        <DialogContent className="max-h-[80svh] overflow-y-auto"
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
          <DialogHeader><DialogTitle>{listDay && dayLabel(listDay)}</DialogTitle></DialogHeader>
          <AppointmentList items={(listDay && byDay.get(listDay)) || []} onOpen={(a) => { setListDay(null); setOpened({ id: a.id }); }} />
        </DialogContent>
      </Dialog>
      <AppointmentDetails key={opened?.id} appointment={query.data?.find((a) => a.id === opened?.id) ?? null} anchor={opened?.el}
        onClose={() => { cardClosedAt.current = performance.now(); setOpened(null); }} />
      <AppointmentFormDialog defaults={draft ?? undefined} open={Boolean(draft)} onOpenChange={(o) => { if (!o) setDraft(null); }} />
      {move && <MoveDialog move={move} onConfirm={saveMove} onCancel={() => { move.revert(); setMove(null); }} />}
    </>
  );
}
