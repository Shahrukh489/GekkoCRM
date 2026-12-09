import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { PriorityLabel } from '@/components/common/badges';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Task } from '@/lib/types';
import { TaskFormDialog } from './task-form-dialog';
import type { EntityRef } from './timeline';

export function useCompleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ task, done }: { task: Task; done: boolean }) =>
      unwrap(await supabase.from('tasks').update({ status: done ? 'done' : 'open' }).eq('id', task.id)),
    onSuccess: (_d, v) => {
      if (v.done) toast.success(v.task.recurrence ? 'Done — next occurrence scheduled' : 'Task completed');
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function TaskRow({ task, onEdit }: { task: Task; onEdit?: (t: Task) => void }) {
  const { timeZone, can } = useAuth();
  const { data: team = [] } = useTeam();
  const complete = useCompleteTask();
  const done = task.status === 'done';
  const overdue = !done && task.due_at && new Date(task.due_at) < new Date();
  const assignee = team.find((t) => t.id === task.assignee_id);
  return (
    <div className="flex items-start gap-3 py-2.5">
      <Checkbox checked={done} disabled={!can('sales') || complete.isPending} className="mt-0.5"
        onCheckedChange={(c) => complete.mutate({ task, done: c === true })} aria-label={`Mark "${task.title}" ${done ? 'not done' : 'done'}`} />
      <button className="min-w-0 flex-1 text-left" onClick={() => onEdit?.(task)} disabled={!onEdit || !can('sales')}>
        <p className={cn('text-sm', done && 'text-muted-foreground line-through')}>{task.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <PriorityLabel value={task.priority} />
          {task.due_at && <span className={cn(overdue && 'font-medium text-destructive')}>{overdue ? 'Overdue · ' : ''}{formatDateTime(task.due_at, timeZone)}</span>}
          {task.recurrence && <span className="inline-flex items-center gap-0.5"><Repeat className="size-3" />{task.recurrence}</span>}
          {assignee && <span>· {assignee.full_name || assignee.email}</span>}
        </p>
      </button>
    </div>
  );
}

export function EntityTasks({ entity }: { entity: EntityRef }) {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Task | undefined>();
  const [open, setOpen] = useState(false);
  const col = entity.lead_id ? 'lead_id' : entity.customer_id ? 'customer_id' : 'deal_id';
  const id = (entity.lead_id ?? entity.customer_id ?? entity.deal_id)!;
  const { data = [], isLoading } = useQuery({
    queryKey: ['tasks', col, id],
    queryFn: async () => unwrap(await supabase.from('tasks').select('*').eq(col, id).neq('status', 'canceled')
      .order('status').order('due_at', { nullsFirst: false })),
  });
  return (
    <div>
      {isLoading ? <div className="h-10 animate-pulse rounded bg-muted" /> : data.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">No tasks.</p>
      ) : (
        <div className="divide-y">{data.map((t) => <TaskRow key={t.id} task={t} onEdit={(t) => { setEditing(t); setOpen(true); }} />)}</div>
      )}
      {can('sales') && (
        <Button variant="outline" size="sm" className="mt-2" onClick={() => { setEditing(undefined); setOpen(true); }}><Plus /> Add task</Button>
      )}
      <TaskFormDialog task={editing} entity={entity} open={open} onOpenChange={setOpen} />
    </div>
  );
}
