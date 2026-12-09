import { useState, type ReactNode } from 'react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { buttonVariants } from '@/components/ui/button';

/** Confirmation for consequential actions. `confirmText` requires typing a word (e.g. DELETE). */
export function ConfirmDialog({ trigger, title, description, actionLabel = 'Confirm', destructive, confirmText, onConfirm, open, onOpenChange }: {
  trigger?: ReactNode;
  title: string;
  description: ReactNode;
  actionLabel?: string;
  destructive?: boolean;
  confirmText?: string;
  onConfirm: () => void | Promise<void>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [typed, setTyped] = useState('');
  const blocked = Boolean(confirmText) && typed !== confirmText;
  return (
    <AlertDialog open={open} onOpenChange={(o) => { setTyped(''); onOpenChange?.(o); }}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild><div>{description}</div></AlertDialogDescription>
        </AlertDialogHeader>
        {confirmText && (
          <div className="space-y-1.5">
            <p className="text-sm">Type <span className="font-mono font-semibold">{confirmText}</span> to confirm.</p>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus aria-label={`Type ${confirmText} to confirm`} />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={blocked}
            className={destructive ? buttonVariants({ variant: 'destructive' }) : undefined}
            onClick={() => onConfirm()}
          >
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
