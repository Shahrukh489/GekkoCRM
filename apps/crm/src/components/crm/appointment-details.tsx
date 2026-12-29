import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Pencil, Video, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { NativeSelect } from '@/components/common/form';
import { DetailRow } from '@/components/common/page';
import { Phone } from '@/components/common/phone';
import { appointmentName, appointmentTitle, useUpdateAppointment, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { usePhone } from '@/hooks/use-phone';
import { customerTime, meetingLink, rangeLabel } from '@/lib/calendar';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, labelFor } from '@/lib/constants';
import { phoneView } from '@/lib/phone';
import { zoneName } from '@/lib/time-zones';
import { cn } from '@/lib/utils';
import { AppointmentFormDialog } from './appointment-form-dialog';

function Location({ value }: { value: string }) {
  if (/^https?:\/\/\S+$/i.test(value)) return <a className="break-all hover:underline" href={value} target="_blank" rel="noopener noreferrer nofollow">{value}</a>;
  return phoneView({ phone: value })?.href ? <Phone record={{ phone: value }} /> : <>{value}</>;
}

/** Follows the meeting on screen: the calendar redraws its elements after every change, so find the current one. */
function followMeeting(el: HTMLElement, id: string) {
  let last = el.getBoundingClientRect();
  return {
    contextElement: el,
    getBoundingClientRect() {
      const live = el.isConnected ? el : document.querySelector(`[data-appointment="${id}"]`);
      if (live) last = live.getBoundingClientRect();
      return last;
    },
  };
}

function AnchoredCard({ id, el, labelId, onClose, children }: { id: string; el: HTMLElement; labelId: string; onClose: () => void; children: ReactNode }) {
  const [anchor] = useState(() => ({ current: followMeeting(el, id) }));
  return (
    <Popover open onOpenChange={(o) => { if (!o) onClose(); }}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent side="right" align="start" sideOffset={8} collisionPadding={12} aria-labelledby={labelId}
        className="max-h-(--radix-popover-content-available-height) w-96 overflow-y-auto"
        onCloseAutoFocus={(e) => { e.preventDefault(); if (el.isConnected) el.focus({ preventScroll: true }); }}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** Details of one appointment: a card beside `anchor`, or a centered dialog on phones and without an anchor. */
export function AppointmentDetails({ appointment: a, anchor, onClose }: { appointment: Appointment | null; anchor?: HTMLElement | null; onClose: () => void }) {
  const { can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const update = useUpdateAppointment();
  const isPhone = usePhone();
  const labelId = useId();
  const [editing, setEditing] = useState(false);
  if (!a) return null;
  if (editing) return <AppointmentFormDialog appointment={a} open onOpenChange={(o) => { if (!o) setEditing(false); }} />;

  const anchored = anchor && !isPhone;
  const contact = a.customer ?? a.lead;
  const theirs = customerTime(a, timeZone);
  const link = a.status === 'canceled' ? null : meetingLink(a.location);
  const heading = cn('min-w-0 flex-1 break-words text-base font-semibold leading-snug', a.status === 'canceled' && 'line-through');
  const setStatus = (status: string) => update.mutate({ id: a.id, patch: { status }, done: `Marked ${labelFor(APPOINTMENT_STATUSES, status).toLowerCase()}` });

  const body = (
    <>
      <div className="flex items-start gap-2">
        {anchored ? <h2 id={labelId} className={heading}>{appointmentTitle(a)}</h2> : <DialogTitle className={heading}>{appointmentTitle(a)}</DialogTitle>}
        <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}><X /></Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{rangeLabel(a, timeZone)} ({zoneName(timeZone)})</p>
      {theirs && <p className="text-xs text-muted-foreground">Customer's time: {theirs} ({zoneName(a.customer_timezone!)})</p>}
      <dl className="my-3 border-y py-2">
        <DetailRow label="Customer">
          <span className="font-medium">{appointmentName(a)}</span>
          <span className="flex flex-wrap gap-x-3 text-xs">
            {a.customer && <Link className="underline" to={`/customers/${a.customer.id}`}>Open customer</Link>}
            {a.lead && <Link className="underline" to={`/leads/${a.lead.id}`}>Open lead</Link>}
          </span>
        </DetailRow>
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
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {link && <Button size="sm" asChild><a href={link} target="_blank" rel="noopener noreferrer nofollow"><Video /> Join</a></Button>}
        {can('sales') && (
          <>
            <Button size="sm" variant={link ? 'outline' : 'default'} onClick={() => setEditing(true)}><Pencil /> Edit</Button>
            {a.status !== 'canceled' && (
              <ConfirmDialog title="Cancel this meeting?" description="It stays in the CRM, marked as canceled. The customer is not notified." actionLabel="Cancel meeting" destructive
                onConfirm={() => update.mutate({ id: a.id, patch: { status: 'canceled' }, done: 'Meeting canceled' })}
                trigger={<Button size="sm" variant="ghost" className="ml-auto text-destructive"><Ban /> Cancel meeting</Button>} />
            )}
          </>
        )}
      </div>
    </>
  );

  if (anchored) return <AnchoredCard id={a.id} el={anchor} labelId={labelId} onClose={onClose}>{body}</AnchoredCard>;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} className="block max-h-[90svh] overflow-y-auto p-4 sm:max-w-md">{body}</DialogContent>
    </Dialog>
  );
}
