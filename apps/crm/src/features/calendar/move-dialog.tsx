import { useQuery } from '@tanstack/react-query';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { appointmentName, appointmentTitle, findConflicts, isInactive, type Appointment } from '@/hooks/use-appointments';
import { useAuth } from '@/hooks/use-auth';
import { durationLabel, rangeLabel, type Timed } from '@/lib/calendar';

export interface Move { a: Appointment; to: Timed; revert: () => void }

/** Asks before saving a meeting that was dragged to a new time or length. */
export function MoveDialog({ move, onConfirm, onCancel }: { move: Move; onConfirm: () => void; onCancel: () => void }) {
  const { timeZone } = useAuth();
  const { a, to } = move;
  const conflicts = useQuery({
    queryKey: ['appointments', 'conflicts', a.id, to.starts_at, to.ends_at],
    enabled: Boolean(a.assignee_id) && !isInactive(a.status),
    queryFn: () => findConflicts(a.assignee_id!, to, a.id),
    staleTime: 0,
  });
  const line = (t: Timed) => `${rangeLabel(t, timeZone)} (${durationLabel(Date.parse(t.ends_at) - Date.parse(t.starts_at))})`;
  return (
    <AlertDialog open onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{a.starts_at === to.starts_at ? 'Change the length of' : 'Move'} “{appointmentTitle(a)}”?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>From: {line(a)}</p>
              <p className="font-medium text-foreground">To: {line(to)}</p>
              {conflicts.error && <p className="text-destructive">Couldn't check for other meetings at this time.</p>}
              {Boolean(conflicts.data?.length) && (
                <div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-foreground">
                  <p className="font-medium">The assigned person already has an appointment at this time.</p>
                  <ul>{conflicts.data!.map((c) => <li key={c.id}>{appointmentName(c)}: {rangeLabel(c, timeZone)}</li>)}</ul>
                </div>
              )}
              <p>The customer is not notified.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep the old time</AlertDialogCancel>
          <AlertDialogAction disabled={conflicts.isLoading} onClick={(e) => { e.preventDefault(); onConfirm(); }}>{conflicts.data?.length ? 'Save anyway' : 'Save'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
