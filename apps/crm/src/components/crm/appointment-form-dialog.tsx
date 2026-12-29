import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Clock, MapPin, StickyNote, Tag, Type, User, UserCheck, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Field, NativeSelect } from '@/components/common/form';
import { EntityPicker, type EntityLink } from '@/components/crm/entity-picker';
import { appointmentName, findConflicts, isInactive, useRefreshAppointments, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { cleanTitle, customerTime, durationLabel, rangeLabel, TITLE_MAX, wallTimeToIso } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@/lib/constants';
import { isoToLocalInput } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { allZones, zoneLabel, zoneName } from '@/lib/time-zones';

/** `start` is a wall time in the user's zone ("2027-01-12T10:00"). */
export interface AppointmentDefaults { link?: EntityLink; start?: string; type?: string }

const DEFAULT_LENGTH = 30 * 6e4;

function Row({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function AppointmentForm({ appointment: latest, defaults, dirtyRef, onRequestClose, onDone }: {
  appointment?: Appointment; defaults?: AppointmentDefaults; dirtyRef: RefObject<boolean>; onRequestClose: () => void; onDone: () => void;
}) {
  const { profile, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const refresh = useRefreshAppointments();
  const [appointment] = useState(latest); // a background refresh must not change the form while someone types

  const split = (iso: string | null) => { const [date = '', time = ''] = isoToLocalInput(iso, timeZone).split('T'); return { date, time }; };
  const [initial] = useState(() => {
    const startIso = appointment?.starts_at ?? (defaults?.start ? wallTimeToIso(defaults.start, timeZone) : null);
    const [date = '', time = ''] = (defaults?.start ?? '').split('T');
    const start = appointment ? split(appointment.starts_at) : { date, time };
    const end = split(appointment?.ends_at ?? (startIso && new Date(Date.parse(startIso) + DEFAULT_LENGTH).toISOString()));
    return {
      title: appointment?.title ?? '', type: appointment?.type ?? defaults?.type ?? 'website_demo', status: appointment?.status ?? 'confirmed',
      startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
      customer_timezone: appointment?.customer_timezone ?? '', assignee_id: appointment ? appointment.assignee_id ?? '' : profile?.id ?? '',
      deal_id: appointment?.deal_id ?? '', location: appointment?.location ?? '', notes: appointment?.notes ?? '',
      link: defaults?.link ?? null as EntityLink,
    };
  });
  const [f, setF] = useState(initial);
  const [length, setLength] = useState(appointment ? Date.parse(appointment.ends_at) - Date.parse(appointment.starts_at) : DEFAULT_LENGTH);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Appointment[]>([]);
  const [checking, setChecking] = useState(false);
  const [saveError, setSaveError] = useState('');

  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  useEffect(() => {
    dirtyRef.current = dirty;
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, dirtyRef]);

  // An untouched time keeps its exact instant, which matters for the hour that repeats when clocks go back.
  const startOf = (s: typeof f) => {
    if (!s.startDate || !s.startTime) return null;
    if (appointment && s.startDate === initial.startDate && s.startTime === initial.startTime) return appointment.starts_at;
    return wallTimeToIso(`${s.startDate}T${s.startTime}`, timeZone);
  };
  const endOf = (s: typeof f) => {
    if (!s.endDate || !s.endTime) return null;
    const start = startOf(s);
    if (appointment && start === appointment.starts_at && s.endDate === initial.endDate && s.endTime === initial.endTime) return appointment.ends_at;
    return wallTimeToIso(`${s.endDate}T${s.endTime}`, timeZone, start);
  };
  const startIso = startOf(f);
  const endIso = endOf(f);
  const ms = startIso && endIso ? Date.parse(endIso) - Date.parse(startIso) : null;
  const skipped = 'does not exist: clocks go forward that day';
  const timeError = f.startDate && f.startTime && !startIso ? `This start time ${skipped}` : f.endDate && f.endTime && !endIso ? `This end time ${skipped}`
    : ms !== null && ms <= 0 ? 'The end must be after the start' : errors.time;
  const theirTime = startIso && endIso && ms! > 0
    ? customerTime({ starts_at: startIso, ends_at: endIso, customer_timezone: f.customer_timezone || null }, timeZone) : null;

  const leadId = appointment ? appointment.lead_id : f.link?.kind === 'lead' ? f.link.id : null;
  const customerId = appointment ? appointment.customer_id : f.link?.kind === 'customer' ? f.link.id : null;
  const deals = useQuery({
    queryKey: ['deals', 'for-appointment', leadId, customerId],
    enabled: Boolean(leadId || customerId),
    queryFn: async () => unwrap(await supabase.from('deals').select('id,title').is('deleted_at', null)
      .or([leadId && `lead_id.eq.${leadId}`, customerId && `customer_id.eq.${customerId}`].filter(Boolean).join(','))),
  });

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        title: cleanTitle(f.title), type: f.type, status: f.status, starts_at: startIso!, ends_at: endIso!,
        customer_timezone: f.customer_timezone || null, assignee_id: f.assignee_id || null, deal_id: f.deal_id || null,
        location: f.location.trim() || null, notes: f.notes.trim() || null,
      };
      if (appointment) unwrap(await supabase.from('appointments').update(row).eq('id', appointment.id).select('id').single());
      else unwrap(await supabase.from('appointments').insert({ ...row, lead_id: leadId, customer_id: customerId }).select('id').single());
    },
    onSuccess: () => { toast.success(appointment ? 'Meeting updated' : 'Meeting scheduled'); refresh(); onDone(); },
    onError: (e) => setSaveError(e.message), // shown in the form, which stays open with everything typed
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!leadId && !customerId) errs.link = 'Choose a lead or customer';
    if (!startIso) errs.time = 'Choose a start date and time';
    else if (!endIso) errs.time = 'Choose an end date and time';
    setErrors(errs);
    setSaveError('');
    if (Object.keys(errs).length || ms! <= 0) return;
    // Only a new time, person or reopened appointment can cause a conflict. A second click after the warning saves anyway.
    const sameSlot = appointment && startIso === appointment.starts_at && endIso === appointment.ends_at
      && f.assignee_id === (appointment.assignee_id ?? '') && !isInactive(appointment.status);
    if (!sameSlot && !conflicts.length && f.assignee_id && !isInactive(f.status)) {
      setChecking(true);
      try {
        const found = await findConflicts(f.assignee_id, { starts_at: startIso!, ends_at: endIso! }, appointment?.id);
        if (found.length) return setConflicts(found);
      } catch (err) {
        return setSaveError((err as Error).message);
      } finally {
        setChecking(false);
      }
    }
    save.mutate();
  }

  const set = (k: Exclude<keyof typeof f, 'link'>) => (e: { target: { value: string } }) => {
    if (k === 'assignee_id' || k === 'status') setConflicts([]);
    setF({ ...f, [k]: e.target.value });
  };
  const setTime = (k: 'startDate' | 'startTime' | 'endDate' | 'endTime') => (e: { target: { value: string } }) => {
    const next = { ...f, [k]: e.target.value };
    const start = startOf(next);
    if (k === 'startDate' || k === 'startTime') {
      // The end moves with the start, so the length stays the same.
      if (start) { const end = split(new Date(Date.parse(start) + length).toISOString()); next.endDate = end.date; next.endTime = end.time; }
    } else {
      const end = endOf(next);
      if (start && end && Date.parse(end) > Date.parse(start)) setLength(Date.parse(end) - Date.parse(start));
    }
    setErrors({ ...errors, time: '' });
    setConflicts([]);
    setF(next);
  };
  const people = team.filter((t) => t.is_active || t.id === f.assignee_id).map((t) => ({ value: t.id, label: t.full_name || t.email }));

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col" noValidate>
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <DialogTitle className="mr-auto text-sm font-medium text-muted-foreground">{appointment ? 'Edit meeting' : 'New meeting'}</DialogTitle>
        <Button type="submit" size="sm" disabled={save.isPending || checking || (ms !== null && ms <= 0)}>{conflicts.length ? 'Save anyway' : 'Save'}</Button>
        <Button type="button" size="sm" variant="outline" onClick={onRequestClose}>Close</Button>
      </div>
      {conflicts.length > 0 && (
        <div role="alert" className="flex gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <div>
            <p className="font-medium">{people.find((p) => p.value === f.assignee_id)?.label ?? 'This person'} already has an appointment at this time.</p>
            <ul className="text-muted-foreground">{conflicts.map((c) => <li key={c.id}>{appointmentName(c)}: {rangeLabel(c, timeZone)}</li>)}</ul>
          </div>
        </div>
      )}
      {saveError && (
        <div role="alert" className="border-b border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">Couldn't save. Your changes are still here, so you can try again.</p>
          <p className="text-muted-foreground">{/failed to fetch|load failed|networkerror/i.test(saveError) ? 'The CRM could not be reached. Check your connection.' : saveError}</p>
        </div>
      )}
      <div className="min-h-0 space-y-4 overflow-y-auto p-4">
        <Row icon={Type}>
          <Input id="a-title" aria-label="Title" autoFocus maxLength={TITLE_MAX} value={f.title} onChange={set('title')} autoComplete="off" placeholder="Add title"
            className="h-10 text-lg font-medium md:text-lg" />
        </Row>
        <Row icon={User}>
          {appointment ? <p className="flex h-9 items-center text-sm font-medium">{appointmentName(appointment)}</p>
            : <EntityPicker value={f.link} onChange={(link) => { setErrors({ ...errors, link: '' }); setF({ ...f, link, deal_id: '' }); }} />}
          {errors.link && <p className="mt-1 text-xs text-destructive">{errors.link}</p>}
        </Row>
        <Row icon={Clock}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              <Input id="a-start-date" aria-label="Start date" type="date" className="w-36 dark:scheme-dark" value={f.startDate} onChange={setTime('startDate')} />
              <Input id="a-start-time" aria-label="Start time" type="time" className="w-32 max-sm:w-28 dark:scheme-dark max-sm:[&::-webkit-calendar-picker-indicator]:hidden" value={f.startTime} onChange={setTime('startTime')} />
            </div>
            <span className="text-sm text-muted-foreground">to</span>
            <div className="flex gap-1">
              <Input id="a-end-date" aria-label="End date" type="date" className="w-36 dark:scheme-dark" min={f.startDate} value={f.endDate} onChange={setTime('endDate')} aria-invalid={Boolean(timeError)} />
              <Input id="a-end-time" aria-label="End time" type="time" className="w-32 max-sm:w-28 dark:scheme-dark max-sm:[&::-webkit-calendar-picker-indicator]:hidden" value={f.endTime} onChange={setTime('endTime')} aria-invalid={Boolean(timeError)} />
            </div>
            {ms !== null && ms > 0 && <span data-slot="duration" className="text-sm text-muted-foreground">{durationLabel(ms)}</span>}
          </div>
          {timeError ? <p role="alert" className="mt-1 text-xs text-destructive">{timeError}</p>
            : <p className="mt-1 text-xs text-muted-foreground">{zoneName(timeZone)}{theirTime && `. Customer's time: ${theirTime}`}</p>}
        </Row>
        <Row icon={Tag}>
          <div className="grid grid-cols-2 gap-2">
            <NativeSelect id="a-type" aria-label="Type" options={APPOINTMENT_TYPES} value={f.type} onChange={set('type')} />
            <NativeSelect id="a-status" aria-label="Status" options={APPOINTMENT_STATUSES} value={f.status} onChange={set('status')} />
          </div>
        </Row>
        <Row icon={UserCheck}><NativeSelect id="a-who" aria-label="Assigned team member" placeholder="Unassigned" options={people} value={f.assignee_id} onChange={set('assignee_id')} /></Row>
        <Row icon={MapPin}><Input id="a-loc" aria-label="Location, phone number or meeting link" placeholder="Location, phone number or meeting link" value={f.location} onChange={set('location')} /></Row>
        <Row icon={StickyNote}><Textarea id="a-notes" aria-label="Notes" placeholder="Notes" value={f.notes} onChange={set('notes')} /></Row>
        <details className="ml-7 text-sm" open={Boolean(initial.customer_timezone || initial.deal_id) || undefined}>
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">More options</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Customer's time zone" htmlFor="a-tz">
              <NativeSelect id="a-tz" placeholder="Not set" options={allZones(f.customer_timezone || undefined).map((z) => ({ value: z, label: zoneLabel(z) }))} value={f.customer_timezone} onChange={set('customer_timezone')} />
            </Field>
            <Field label="Deal" htmlFor="a-deal">
              <NativeSelect id="a-deal" placeholder="None" options={(deals.data ?? []).map((d) => ({ value: d.id, label: d.title }))} value={f.deal_id} onChange={set('deal_id')} />
            </Field>
          </div>
        </details>
      </div>
    </form>
  );
}

/** Create or edit an appointment. */
export function AppointmentFormDialog({ appointment, defaults, open, onOpenChange }: {
  appointment?: Appointment; defaults?: AppointmentDefaults; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const dirtyRef = useRef(false);
  const [asking, setAsking] = useState(false);
  const close = () => { dirtyRef.current = false; setAsking(false); onOpenChange(false); };
  const requestClose = () => { if (dirtyRef.current) setAsking(true); else close(); };
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) requestClose(); }}>
        <DialogContent showCloseButton={false} aria-describedby={undefined} className="flex max-h-[90svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <AppointmentForm appointment={appointment} defaults={defaults} dirtyRef={dirtyRef} onRequestClose={requestClose} onDone={close} />
        </DialogContent>
      </Dialog>
      <ConfirmDialog title="Discard your changes?" description="This meeting has changes that are not saved." actionLabel="Discard changes" destructive
        open={asking} onOpenChange={setAsking} onConfirm={close} />
    </>
  );
}
