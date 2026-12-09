import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/common/page';
import { NativeSelect } from '@/components/common/form';
import { TaskRow } from '@/components/crm/task-list';
import { TaskFormDialog } from '@/components/crm/task-form-dialog';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { resolveRange } from '@/lib/date-ranges';
import { TASK_TYPES } from '@/lib/constants';
import type { Task } from '@/lib/types';

type View = 'today' | 'overdue' | 'upcoming' | 'open' | 'done';
type TaskWithLinks = Task & {
  lead: { id: string; first_name: string | null; last_name: string | null; business_name: string | null } | null;
  customer: { id: string; name: string } | null;
};

export function TasksPage() {
  const { profile, timeZone, can } = useAuth();
  const { data: team = [] } = useTeam();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>('today');
  const [assignee, setAssignee] = useState<string>('mine');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState<Task | undefined>();
  const [open, setOpen] = useState(false);

  const today = useMemo(() => resolveRange('today', timeZone), [timeZone]);

  const tasks = useQuery({
    queryKey: ['tasks', 'page', view, assignee, type, today.from.toISOString()],
    queryFn: async () => {
      let q = supabase.from('tasks').select('*, lead:leads(id,first_name,last_name,business_name), customer:customers(id,name)');
      if (view === 'done') q = q.eq('status', 'done').order('completed_at', { ascending: false }).limit(100);
      else {
        q = q.in('status', ['open', 'in_progress']).order('due_at', { nullsFirst: false });
        // "Today" = everything due before end of today, including overdue items that still need attention.
        if (view === 'today') q = q.lt('due_at', today.to.toISOString());
        if (view === 'overdue') q = q.lt('due_at', new Date().toISOString());
        if (view === 'upcoming') q = q.gte('due_at', today.to.toISOString());
      }
      if (assignee === 'mine') q = q.eq('assignee_id', profile!.id);
      else if (assignee === 'none') q = q.is('assignee_id', null);
      else if (assignee) q = q.eq('assignee_id', assignee);
      if (type) q = q.eq('type', type);
      return unwrap(await q) as unknown as TaskWithLinks[];
    },
    enabled: Boolean(profile),
  });

  // Deep link: /tasks?task=<id>
  const deepLinkId = params.get('task');
  useEffect(() => {
    if (!deepLinkId) return;
    supabase.from('tasks').select('*').eq('id', deepLinkId).maybeSingle().then(({ data }) => {
      if (data) { setEditing(data); setOpen(true); }
    });
  }, [deepLinkId]);

  const rows = tasks.data ?? [];

  return (
    <>
      <PageHeader title="Tasks" description="Follow-ups, calls, appointments, onboarding and delivery deadlines."
        actions={can('sales') && <Button size="sm" onClick={() => { setEditing(undefined); setOpen(true); }}><Plus /> New task</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
            <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
            <TabsTrigger value="open">All open</TabsTrigger>
            <TabsTrigger value="done">Completed</TabsTrigger>
          </TabsList>
        </Tabs>
        <NativeSelect aria-label="Assignee" className="w-44" value={assignee} onChange={(e) => setAssignee(e.target.value)}
          options={[{ value: 'mine', label: 'My tasks' }, { value: '', label: 'Everyone' }, { value: 'none', label: 'Unassigned' },
            ...team.filter((t) => t.id !== profile?.id).map((t) => ({ value: t.id, label: t.full_name || t.email }))]} />
        <NativeSelect aria-label="Type" placeholder="All types" className="w-44" options={TASK_TYPES} value={type} onChange={(e) => setType(e.target.value)} />
      </div>
      {tasks.error ? <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} /> : tasks.isLoading ? <TableSkeleton cols={1} /> : rows.length === 0 ? (
        <EmptyState icon={CheckSquare} title={view === 'today' ? 'Nothing needs attention today' : 'No tasks here'}
          description={view === 'today' ? 'New website leads automatically create a follow-up task.' : undefined} />
      ) : (
        <div className="divide-y rounded-xl border bg-card px-4">
          {rows.map((t) => (
            <div key={t.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1"><TaskRow task={t} onEdit={(x) => { setEditing(x); setOpen(true); }} /></div>
              {t.lead && <Link to={`/leads/${t.lead.id}`} className="hidden shrink-0 text-xs text-muted-foreground hover:text-foreground sm:block">{t.lead.business_name ?? [t.lead.first_name, t.lead.last_name].filter(Boolean).join(' ')}</Link>}
              {t.customer && <Link to={`/customers/${t.customer.id}`} className="hidden shrink-0 text-xs text-muted-foreground hover:text-foreground sm:block">{t.customer.name}</Link>}
            </div>
          ))}
        </div>
      )}
      <TaskFormDialog task={editing} open={open} onOpenChange={(o) => { setOpen(o); if (!o && deepLinkId) setParams({}, { replace: true }); }} />
    </>
  );
}
