import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarPlus, Check, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { EntityLink } from '@/components/crm/entity-picker';
import { APPOINTMENT_SELECT, appointmentName, appointmentTitle, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { rangeLabel, timeLabel } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, labelFor } from '@/lib/constants';
import { supabase, unwrap } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { AppointmentDetails } from './appointment-details';
import { AppointmentFormDialog } from './appointment-form-dialog';

const STATUS_ICON = { completed: Check, canceled: Ban, no_show: UserX } as const;

function StatusIcon({ status }: { status: string }) {
  const Icon = STATUS_ICON[status as keyof typeof STATUS_ICON];
  return Icon ? <Icon className="size-3 shrink-0" aria-hidden /> : null;
}

/** Color shows the type; outline and strikethrough show the status. */
const look = (a: Appointment) => cn('rounded border', APPOINTMENT_TYPES.find((t) => t.value === a.type)?.color,
  a.status === 'requested' && 'border-dashed border-current', a.status === 'canceled' && 'opacity-70');

const Spoken = ({ a }: { a: Appointment }) => <span className="sr-only">, {labelFor(APPOINTMENT_TYPES, a.type)}, {labelFor(APPOINTMENT_STATUSES, a.status)}</span>;

/** One line: the title, with the start time in its own area on the right. */
export function AppointmentChip({ a }: { a: Appointment }) {
  const { timeZone } = useAuth();
  return (
    <span className={cn('flex w-full min-w-0 items-center gap-1 px-1.5 py-0.5 text-xs', look(a))}>
      <StatusIcon status={a.status} />
      <span data-slot="title" className={cn('min-w-0 flex-1 truncate', a.status === 'canceled' && 'line-through')}>{appointmentTitle(a)}</span>
      <span data-slot="time" className="shrink-0 text-[10px] tabular-nums opacity-70">{timeLabel(a.starts_at, timeZone)}</span>
      <Spoken a={a} />
    </span>
  );
}

/** A block in the day and week views. Its position shows the time, so the time is only spoken, not shown. */
export function AppointmentBlock({ a }: { a: Appointment }) {
  const { timeZone } = useAuth();
  return (
    <span className={cn('flex h-full w-full min-w-0 flex-col overflow-hidden px-1.5 py-0.5 text-xs leading-tight', look(a))}>
      <span className="flex min-w-0 shrink-0 items-center gap-1">
        <StatusIcon status={a.status} />
        <span data-slot="title" className={cn('truncate font-semibold', a.status === 'canceled' && 'line-through')}>{appointmentTitle(a)}</span>
      </span>
      <span className="truncate text-[11px] opacity-80">{appointmentName(a)}</span>
      <span className="sr-only">, {rangeLabel(a, timeZone)}</span>
      <Spoken a={a} />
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

/** An appointment inside the calendar grid. Its click reaches the calendar, which opens the details. */
export function AppointmentEvent({ a, block }: { a: Appointment; block?: boolean }) {
  return (
    <AppointmentTooltip a={a}>
      <button type="button" data-appointment={a.id} className="block h-full w-full min-w-0 text-left">{block ? <AppointmentBlock a={a} /> : <AppointmentChip a={a} />}</button>
    </AppointmentTooltip>
  );
}

export function AppointmentList({ items, onOpen }: { items: Appointment[]; onOpen: (a: Appointment, el: HTMLElement) => void }) {
  const { timeZone } = useAuth();
  return (
    <ul className="divide-y">
      {items.map((a) => (
        <li key={a.id}>
          <AppointmentTooltip a={a}>
            <button data-appointment={a.id} className="flex w-full flex-col gap-1 py-2.5 text-left hover:bg-accent/40" onClick={(e) => onOpen(a, e.currentTarget)}>
              <AppointmentChip a={a} />
              <span className="text-xs text-muted-foreground">{appointmentName(a)} · {rangeLabel(a, timeZone)} · {labelFor(APPOINTMENT_TYPES, a.type)} · {labelFor(APPOINTMENT_STATUSES, a.status)}</span>
            </button>
          </AppointmentTooltip>
        </li>
      ))}
    </ul>
  );
}

/** Appointments section for a lead or customer page. */
export function EntityAppointments({ link, readOnly }: { link: NonNullable<EntityLink>; readOnly?: boolean }) {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<{ id: string; el: HTMLElement } | null>(null);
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
        : <AppointmentList items={data} onOpen={(a, el) => setOpened({ id: a.id, el })} />}
      <AppointmentFormDialog defaults={{ link }} open={creating} onOpenChange={setCreating} />
      <AppointmentDetails key={opened?.id} appointment={data.find((a) => a.id === opened?.id) ?? null} anchor={opened?.el} onClose={() => setOpened(null)} />
    </div>
  );
}
