import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, NativeSelect } from '@/components/common/form';
import { EntityPicker, type EntityLink } from '@/components/crm/entity-picker';
import { APPOINTMENT_SELECT, appointmentName, useRefreshAppointments, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { cleanTitle, customerTime, keepLength, rangeLabel, TITLE_MAX, titleOrDefault, wallTimeToIso } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@/lib/constants';
import { isoToLocalInput } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { allZones, zoneLabel, zoneName } from '@/lib/time-zones';

export interface AppointmentDefaults { link?: EntityLink; start?: string; type?: string }

const plusMinutes = (wall: string, min: number) => (wall ? new Date(Date.parse(`${wall}Z`) + min * 6e4).toISOString().slice(0, 16) : '');

/** Create or edit an appointment. `start` in defaults is a wall time in the user's zone. */
export function AppointmentFormDialog({ appointment, defaults, reschedule, open, onOpenChange }: {
  appointment?: Appointment; defaults?: AppointmentDefaults; reschedule?: boolean; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const { profile, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const refresh = useRefreshAppointments();

  const init = () => {
    const type = appointment?.type ?? defaults?.type ?? 'website_demo';
    const starts = appointment ? isoToLocalInput(appointment.starts_at, timeZone) : defaults?.start ?? '';
    return {
      title: appointment?.title ?? '', type, starts,
      ends: appointment ? isoToLocalInput(appointment.ends_at, timeZone) : plusMinutes(starts, 30),
      status: appointment?.status ?? 'confirmed', customer_timezone: appointment?.customer_timezone ?? '',
      assignee_id: appointment ? appointment.assignee_id ?? '' : profile?.id ?? '', deal_id: appointment?.deal_id ?? '',
      location: appointment?.location ?? '', notes: appointment?.notes ?? '',
    };
  };
  const [f, setF] = useState(init);
  const [link, setLink] = useState<EntityLink>(defaults?.link ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Appointment[]>([]);
  const [checking, setChecking] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!open) return;
    // Reset the form each time the dialog opens (intentionally keyed on open only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setF(init()); setLink(defaults?.link ?? null); setErrors({}); setConflicts([]); setSaveError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const leadId = appointment ? appointment.lead_id : link?.kind === 'lead' ? link.id : null;
  const customerId = appointment ? appointment.customer_id : link?.kind === 'customer' ? link.id : null;
  const deals = useQuery({
    queryKey: ['deals', 'for-appointment', leadId, customerId],
    enabled: open && Boolean(leadId || customerId),
    queryFn: async () => unwrap(await supabase.from('deals').select('id,title').is('deleted_at', null)
      .or([leadId && `lead_id.eq.${leadId}`, customerId && `customer_id.eq.${customerId}`].filter(Boolean).join(','))),
  });

  // An untouched time keeps its exact instant, which matters for the hour that repeats when clocks go back.
  const before = appointment && { starts: isoToLocalInput(appointment.starts_at, timeZone), ends: isoToLocalInput(appointment.ends_at, timeZone) };
  const startIso = before && f.starts === before.starts ? appointment.starts_at : wallTimeToIso(f.starts, timeZone);
  const endIso = before && f.ends === before.ends ? appointment.ends_at : wallTimeToIso(f.ends, timeZone);
  const theirTime = startIso && endIso && Date.parse(endIso) > Date.parse(startIso)
    ? customerTime({ starts_at: startIso, ends_at: endIso, customer_timezone: f.customer_timezone || null }, timeZone) : null;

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
    onSuccess: () => { toast.success(appointment ? 'Appointment updated' : 'Appointment scheduled'); refresh(); onOpenChange(false); },
    onError: (e) => setSaveError(e.message), // shown in the form, which stays open with everything typed
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!leadId && !customerId) errs.link = 'Choose a lead or customer';
    const skipped = 'This time does not exist: clocks go forward that day';
    if (!startIso) errs.starts = f.starts ? skipped : 'Choose a start time';
    if (!endIso) errs.ends = f.ends ? skipped : 'Choose an end time';
    else if (startIso && Date.parse(endIso) <= Date.parse(startIso)) errs.ends = 'Must be after the start';
    setErrors(errs);
    setSaveError('');
    if (Object.keys(errs).length) return;
    // Only a new time, person or reopened appointment can cause a conflict. A second click after the warning saves anyway.
    const inactive = (s: string) => ['canceled', 'no_show'].includes(s);
    const sameSlot = appointment && startIso === appointment.starts_at && endIso === appointment.ends_at
      && f.assignee_id === (appointment.assignee_id ?? '') && !inactive(appointment.status);
    if (!sameSlot && !conflicts.length && f.assignee_id && !inactive(f.status)) {
      setChecking(true);
      try {
        let q = supabase.from('appointments').select(APPOINTMENT_SELECT).eq('assignee_id', f.assignee_id)
          .not('status', 'in', '(canceled,no_show)').lt('starts_at', endIso!).gt('ends_at', startIso!).order('starts_at').limit(5);
        if (appointment) q = q.neq('id', appointment.id);
        const found = unwrap(await q) as unknown as Appointment[];
        if (found.length) return setConflicts(found);
      } catch (err) {
        return setSaveError((err as Error).message);
      } finally {
        setChecking(false);
      }
    }
    save.mutate();
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    if (['starts', 'ends', 'assignee_id', 'status'].includes(k)) setConflicts([]);
    setF((s) => ({
      ...s, [k]: v,
      ...(k === 'starts' && v ? { ends: s.starts && s.ends ? keepLength(s.starts, s.ends, v, timeZone) : plusMinutes(v, 30) } : {}),
    }));
  };
  const people = team.filter((t) => t.is_active || t.id === f.assignee_id).map((t) => ({ value: t.id, label: t.full_name || t.email }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{!appointment ? 'New appointment' : reschedule ? 'Reschedule appointment' : 'Edit appointment'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Meeting title" htmlFor="a-title" hint="Optional">
            <Input id="a-title" maxLength={TITLE_MAX} value={f.title} onChange={set('title')} autoComplete="off"
              placeholder={titleOrDefault(null, f.type, appointment ? appointmentName(appointment) : link?.label ?? 'Customer name')} />
          </Field>
          <Field label="Lead or customer" error={errors.link}>
            {appointment ? <p className="text-sm font-medium">{appointmentName(appointment)}</p> : <EntityPicker value={link} onChange={(l) => { setLink(l); setF((s) => ({ ...s, deal_id: '' })); }} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="a-type"><NativeSelect id="a-type" options={APPOINTMENT_TYPES} value={f.type} onChange={set('type')} /></Field>
            <Field label="Status" htmlFor="a-status"><NativeSelect id="a-status" options={APPOINTMENT_STATUSES} value={f.status} onChange={set('status')} /></Field>
            <Field label={`Starts (${zoneName(timeZone)})`} htmlFor="a-start" error={errors.starts}><Input id="a-start" type="datetime-local" autoFocus={reschedule} value={f.starts} onChange={set('starts')} /></Field>
            <Field label={`Ends (${zoneName(timeZone)})`} htmlFor="a-end" error={errors.ends}><Input id="a-end" type="datetime-local" value={f.ends} onChange={set('ends')} /></Field>
            <Field label="Customer's time zone" htmlFor="a-tz" hint={theirTime ? `Their time: ${theirTime}` : undefined}>
              <NativeSelect id="a-tz" placeholder="Not set" options={allZones(f.customer_timezone || undefined).map((z) => ({ value: z, label: zoneLabel(z) }))} value={f.customer_timezone} onChange={set('customer_timezone')} />
            </Field>
            <Field label="Assigned to" htmlFor="a-who"><NativeSelect id="a-who" placeholder="Unassigned" options={people} value={f.assignee_id} onChange={set('assignee_id')} /></Field>
            <Field label="Deal" htmlFor="a-deal"><NativeSelect id="a-deal" placeholder="None" options={(deals.data ?? []).map((d) => ({ value: d.id, label: d.title }))} value={f.deal_id} onChange={set('deal_id')} /></Field>
          </div>
          <Field label="Location, phone number or meeting link" htmlFor="a-loc"><Input id="a-loc" value={f.location} onChange={set('location')} /></Field>
          <Field label="Notes" htmlFor="a-notes"><Textarea id="a-notes" value={f.notes} onChange={set('notes')} /></Field>
          {conflicts.length > 0 && (
            <div role="alert" className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
              <div>
                <p className="font-medium">{people.find((p) => p.value === f.assignee_id)?.label ?? 'This person'} already has an appointment at this time.</p>
                <ul className="text-muted-foreground">{conflicts.map((c) => <li key={c.id}>{appointmentName(c)}: {rangeLabel(c, timeZone)}</li>)}</ul>
              </div>
            </div>
          )}
          {saveError && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">Couldn't save. Your changes are still here, so you can try again.</p>
              <p className="text-muted-foreground">{/failed to fetch|load failed|networkerror/i.test(saveError) ? 'The CRM could not be reached. Check your connection.' : saveError}</p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            <Button type="submit" disabled={save.isPending || checking}>{conflicts.length ? 'Save anyway' : appointment ? 'Save' : 'Schedule'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
