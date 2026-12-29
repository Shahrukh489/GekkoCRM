import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, NativeSelect } from '@/components/common/form';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { zoneName } from '@/lib/time-zones';
import { TASK_PRIORITIES, TASK_RECURRENCE, TASK_TYPES } from '@/lib/constants';
import { isoToLocalInput, localInputToIso } from '@/lib/format';
import type { Task } from '@/lib/types';
import type { EntityRef } from './timeline';

export function TaskFormDialog({ task, entity, trigger, open, onOpenChange }: {
  task?: Task; entity?: EntityRef; trigger?: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void;
}) {
  const { profile, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const blank = () => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    type: task?.type ?? 'follow_up',
    priority: task?.priority ?? 'medium',
    due: isoToLocalInput(task?.due_at ?? null, timeZone),
    recurrence: task?.recurrence ?? 'none',
    assignee_id: task?.assignee_id ?? profile?.id ?? '',
  });
  const [f, setF] = useState(blank);
  // Reset the form each time the dialog opens (intentionally keyed on open only).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { if (isOpen) setF(blank()); }, [isOpen]); // reset each time the dialog opens

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        title: f.title.trim(),
        description: f.description.trim() || null,
        type: f.type,
        priority: f.priority,
        due_at: localInputToIso(f.due, timeZone),
        recurrence: f.recurrence === 'none' ? null : f.recurrence,
        assignee_id: f.assignee_id || null,
      };
      if (task) unwrap(await supabase.from('tasks').update(row).eq('id', task.id));
      else unwrap(await supabase.from('tasks').insert({ ...row, ...entity }));
    },
    onSuccess: () => {
      toast.success(task ? 'Task updated' : 'Task created');
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => { e.preventDefault(); if (f.title.trim()) save.mutate(); };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader><DialogTitle>{task ? 'Edit task' : 'New task'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title" htmlFor="t-title"><Input id="t-title" required autoFocus value={f.title} onChange={set('title')} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="t-type"><NativeSelect id="t-type" options={TASK_TYPES} value={f.type} onChange={set('type')} /></Field>
            <Field label="Priority" htmlFor="t-pri"><NativeSelect id="t-pri" options={TASK_PRIORITIES} value={f.priority} onChange={set('priority')} /></Field>
            <Field label={`Due (${zoneName(timeZone)})`} htmlFor="t-due"><Input id="t-due" type="datetime-local" value={f.due} onChange={set('due')} /></Field>
            <Field label="Repeats" htmlFor="t-rec"><NativeSelect id="t-rec" options={TASK_RECURRENCE} value={f.recurrence} onChange={set('recurrence')} /></Field>
          </div>
          <Field label="Assignee" htmlFor="t-assignee">
            <NativeSelect id="t-assignee" placeholder="Unassigned" options={team.filter((t) => t.is_active).map((t) => ({ value: t.id, label: t.full_name || t.email }))}
              value={f.assignee_id} onChange={set('assignee_id')} />
          </Field>
          <Field label="Details" htmlFor="t-desc"><Textarea id="t-desc" value={f.description} onChange={set('description')} /></Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !f.title.trim()}>{task ? 'Save' : 'Create task'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
