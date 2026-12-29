import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarClock, CalendarPlus, Check, Pencil, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { NativeSelect } from '@/components/common/form';
import { DetailRow } from '@/components/common/page';
import { Phone } from '@/components/common/phone';
import type { EntityLink } from '@/components/crm/entity-picker';
import { APPOINTMENT_SELECT, appointmentName, appointmentTitle, useUpdateAppointment, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { customerTime, rangeLabel, timeLabel } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, labelFor } from '@/lib/constants';
import { phoneView } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { cn } from '@/lib/utils';
import { AppointmentFormDialog } from './appointment-form-dialog';

const STATUS_ICON = { completed: Check, canceled: Ban, no_show: UserX } as const;

/** One appointment on the calendar: color shows the type; outline, strikethrough and icon show the status. */
function AppointmentChip({ a }: { a: Appointment }) {
  const { timeZone } = useAuth();
  const Icon = STATUS_ICON[a.status as keyof typeof STATUS_ICON];
  return (
    <span className={cn('flex w-full min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs', APPOINTMENT_TYPES.find((t) => t.value === a.type)?.color,
      a.status === 'requested' && 'border-dashed border-current', a.status === 'canceled' && 'line-through opacity-70')}>
      {Icon && <Icon className="size-3 shrink-0" aria-hidden />}
      <span className="truncate">{timeLabel(a.starts_at, timeZone)} {appointmentTitle(a)}</span>
      <span className="sr-only">, {labelFor(APPOINTMENT_TYPES, a.type)}, {labelFor(APPOINTMENT_STATUSES, a.status)}</span>
    </span>
  );
}

/** Shows the full title, customer and time on hover and keyboard focus. The child must be focusable. */
function AppointmentTooltip({ a, children }: { a: Appointment; children: ReactNode }) {
  const { timeZone } = useAuth();
  return (
    <Tooltip>
      {/* Focus that comes back from a closed dialog after a mouse click should not open it. */}
      <TooltipTrigger asChild onFocus={(e) => { if (!e.currentTarget.matches(':focus-visible')) e.preventDefault(); }}>{children}</TooltipTrigger>
      <TooltipContent className="max-w-72 text-left">
        <p className="break-words font-medium">{appointmentTitle(a)}</p>
        <p>{appointmentName(a)}</p>
        <p>{rangeLabel(a, timeZone)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

/** A chip in the month grid. Its click reaches the calendar, which opens the details. */
export function AppointmentEvent({ a }: { a: Appointment }) {
  return <AppointmentTooltip a={a}><button type="button" className="block w-full min-w-0 text-left"><AppointmentChip a={a} /></button></AppointmentTooltip>;
}

export function AppointmentList({ items, onOpen }: { items: Appointment[]; onOpen: (a: Appointment) => void }) {
  const { timeZone } = useAuth();
  return (
    <ul className="divide-y">
      {items.map((a) => (
        <li key={a.id}>
          <AppointmentTooltip a={a}>
            <button className="flex w-full flex-col gap-1 py-2.5 text-left hover:bg-accent/40" onClick={() => onOpen(a)}>
              <AppointmentChip a={a} />
              <span className="text-xs text-muted-foreground">{appointmentName(a)} · {rangeLabel(a, timeZone)} · {labelFor(APPOINTMENT_TYPES, a.type)} · {labelFor(APPOINTMENT_STATUSES, a.status)}</span>
            </button>
          </AppointmentTooltip>
        </li>
      ))}
    </ul>
  );
}

function Location({ value }: { value: string }) {
  if (/^https?:\/\/\S+$/i.test(value)) return <a className="break-all hover:underline" href={value} target="_blank" rel="noopener noreferrer nofollow">{value}</a>;
  return phoneView({ phone: value })?.href ? <Phone record={{ phone: value }} /> : <>{value}</>;
}

/** Details of one appointment, with editing for sales and above. */
export function AppointmentDialog({ appointment: a, onClose }: { appointment: Appointment | null; onClose: () => void }) {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const update = useUpdateAppointment();
  const [editing, setEditing] = useState<'edit' | 'reschedule' | null>(null);
  if (!a) return null;
  const contact = a.customer ?? a.lead;
  const theirs = customerTime(a, timeZone);
  const setStatus = (status: string) => update.mutate({ id: a.id, patch: { status }, done: `Marked ${labelFor(APPOINTMENT_STATUSES, status).toLowerCase()}` });

  if (editing) {
    return <AppointmentFormDialog appointment={a} reschedule={editing === 'reschedule'} open onOpenChange={(o) => { if (!o) setEditing(null); }} />;
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className={cn('break-words pr-6', a.status === 'canceled' && 'line-through')}>{appointmentTitle(a)}</DialogTitle>
          <DialogDescription>{rangeLabel(a, timeZone)} ({zoneName(timeZone)})</DialogDescription>
        </DialogHeader>
        <dl>
          {theirs && <DetailRow label="Customer's time">{theirs} ({zoneName(a.customer_timezone!)})</DetailRow>}
          <DetailRow label="Name">{appointmentName(a)}</DetailRow>
          <DetailRow label="Phone">{contact?.phone ? <Phone record={contact} /> : '—'}</DetailRow>
          <DetailRow label="Email">{contact?.email ? <a className="break-all hover:underline" href={`mailto:${contact.email}`}>{contact.email}</a> : '—'}</DetailRow>
          <DetailRow label="Type">{labelFor(APPOINTMENT_TYPES, a.type)}</DetailRow>
          <DetailRow label="Status">
            {can('sales') ? <NativeSelect aria-label="Appointment status" options={APPOINTMENT_STATUSES} value={a.status} disabled={update.isPending} onChange={(e) => setStatus(e.target.value)} />
              : labelFor(APPOINTMENT_STATUSES, a.status)}
          </DetailRow>
          <DetailRow label="Assigned to">{a.assignee_id ? team.find((t) => t.id === a.assignee_id)?.full_name || 'Team member' : 'Unassigned'}</DetailRow>
          {a.location && <DetailRow label="Where"><Location value={a.location} /></DetailRow>}
          {a.deal && <DetailRow label="Deal"><Link className="hover:underline" to={`/pipeline?deal=${a.deal.id}`}>{a.deal.title}</Link></DetailRow>}
          {a.notes && <DetailRow label="Notes"><span className="whitespace-pre-wrap">{a.notes}</span></DetailRow>}
          <DetailRow label="Record">
            <span className="flex flex-wrap gap-x-3">
              {a.customer && <Link className="font-medium underline" to={`/customers/${a.customer.id}`}>Open customer</Link>}
              {a.lead && <Link className="font-medium underline" to={`/leads/${a.lead.id}`}>Open lead</Link>}
            </span>
          </DetailRow>
        </dl>
        {can('sales') && (
          <DialogFooter>
            {a.status !== 'canceled' && (
              <ConfirmDialog title="Cancel this appointment?" description="It stays in the CRM, marked as canceled. The customer is not notified." actionLabel="Cancel appointment" destructive
                onConfirm={() => update.mutate({ id: a.id, patch: { status: 'canceled' }, done: 'Appointment canceled' })}
                trigger={<Button variant="ghost" className="text-destructive sm:mr-auto"><Ban /> Cancel appointment</Button>} />
            )}
            <Button variant="outline" onClick={() => setEditing('reschedule')}><CalendarClock /> Reschedule</Button>
            <Button onClick={() => setEditing('edit')}><Pencil /> Edit</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Appointments section for a lead or customer page. */
export function EntityAppointments({ link, readOnly }: { link: NonNullable<EntityLink>; readOnly?: boolean }) {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['appointments', link.kind, link.id],
    queryFn: async () => unwrap(await supabase.from('appointments').select(APPOINTMENT_SELECT)
      .eq(link.kind === 'lead' ? 'lead_id' : 'customer_id', link.id).order('starts_at', { ascending: false })) as unknown as Appointment[],
  });
  return (
    <div>
      {can('sales') && !readOnly && <Button variant="outline" size="sm" className="mb-2" onClick={() => setCreating(true)}><CalendarPlus /> Schedule appointment</Button>}
      {isLoading ? <div className="h-10 animate-pulse rounded bg-muted" />
        : error ? <p className="py-2 text-sm text-destructive">Couldn't load appointments. Refresh to try again.</p>
        : data.length === 0 ? <p className="py-2 text-sm text-muted-foreground">No appointments.</p>
        : <AppointmentList items={data} onOpen={(a) => setOpenId(a.id)} />}
      <AppointmentFormDialog defaults={{ link }} open={creating} onOpenChange={setCreating} />
      <AppointmentDialog appointment={data.find((a) => a.id === openId) ?? null} onClose={() => setOpenId(null)} />
    </div>
  );
}
