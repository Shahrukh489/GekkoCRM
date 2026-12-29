import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft, CalendarDays, CheckSquare, FileInput, GitMerge, Mail, MessageSquare, Phone, Pin, Sparkles, StickyNote, Trash2, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDateTime, readableDates, relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Activity, Note } from '@/lib/types';

export type EntityRef = { lead_id?: string; customer_id?: string; deal_id?: string };

const ICONS: Record<string, typeof Mail> = {
  note: StickyNote, call: Phone, email: Mail, meeting: Users, sms: MessageSquare, submission: FileInput,
  status_change: ArrowRightLeft, stage_change: ArrowRightLeft, task: CheckSquare, merge: GitMerge, conversion: Sparkles, system: Sparkles, appointment: CalendarDays,
};

function entityFilter(ref: EntityRef): [string, string] {
  if (ref.lead_id) return ['lead_id', ref.lead_id];
  if (ref.customer_id) return ['customer_id', ref.customer_id];
  return ['deal_id', ref.deal_id!];
}

type Item = { kind: 'note'; at: string; note: Note } | { kind: 'activity'; at: string; activity: Activity };

export function Timeline({ entity }: { entity: EntityRef }) {
  const { profile, timeZone, can } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const [col, id] = entityFilter(entity);
  const [mode, setMode] = useState<'note' | 'call' | 'email' | 'meeting'>('note');
  const [body, setBody] = useState('');
  const key = ['timeline', col, id];

  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [notes, acts] = await Promise.all([
        supabase.from('notes').select('*').eq(col, id).order('created_at', { ascending: false }),
        supabase.from('activities').select('*').eq(col, id).order('occurred_at', { ascending: false }).limit(200),
      ]);
      const items: Item[] = [
        ...unwrap(notes).map((n) => ({ kind: 'note' as const, at: n.created_at, note: n })),
        ...unwrap(acts).map((a) => ({ kind: 'activity' as const, at: a.occurred_at, activity: a })),
      ];
      return items.sort((a, b) => {
        const pa = a.kind === 'note' && a.note.pinned ? 1 : 0;
        const pb = b.kind === 'note' && b.note.pinned ? 1 : 0;
        return pb - pa || b.at.localeCompare(a.at);
      });
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      const text = body.trim();
      if (!text) return;
      if (mode === 'note') {
        unwrap(await supabase.from('notes').insert({ body: text, ...entity, author_id: profile!.id }));
      } else {
        const label = { call: 'Logged call', email: 'Logged email', meeting: 'Logged meeting' }[mode];
        unwrap(await supabase.from('activities').insert({
          type: mode, direction: 'outbound', subject: label, body: text, ...entity, actor_id: profile!.id,
        }));
      }
    },
    onSuccess: () => {
      setBody('');
      qc.invalidateQueries({ queryKey: key });
      if (entity.lead_id) qc.invalidateQueries({ queryKey: ['lead', entity.lead_id] });
    },
    onError: (e) => toast.error(e.message),
  });

  const pin = useMutation({
    mutationFn: async (n: Note) => unwrap(await supabase.from('notes').update({ pinned: !n.pinned }).eq('id', n.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const del = useMutation({
    mutationFn: async (n: Note) => unwrap(await supabase.from('notes').delete().eq('id', n.id)),
    onSuccess: () => { toast.success('Note deleted'); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e.message),
  });

  const who = (uid: string | null) => (uid ? team.find((t) => t.id === uid)?.full_name || 'Team member' : 'System');

  return (
    <div>
      {can('sales') && (
        <div className="mb-5 rounded-lg border bg-muted/30 p-3">
          <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
            <TabsList className="mb-2 h-8">
              <TabsTrigger value="note" className="text-xs">Note</TabsTrigger>
              <TabsTrigger value="call" className="text-xs">Call</TabsTrigger>
              <TabsTrigger value="email" className="text-xs">Email</TabsTrigger>
              <TabsTrigger value="meeting" className="text-xs">Meeting</TabsTrigger>
            </TabsList>
          </Tabs>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={mode === 'note' ? 'Add an internal note…' : `What happened on the ${mode}?`}
            className="min-h-20 bg-background"
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') add.mutate(); }}
            aria-label="Timeline entry"
          />
          <div className="mt-2 flex justify-end">
            <Button size="sm" onClick={() => add.mutate()} disabled={!body.trim() || add.isPending}>
              {mode === 'note' ? 'Add note' : `Log ${mode}`}
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded bg-muted" />)}</div>
      ) : !data?.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No activity yet.</p>
      ) : (
        <ol className="relative space-y-4 border-l pl-5">
          {data.map((item) => {
            if (item.kind === 'note') {
              const n = item.note;
              const mine = n.author_id === profile?.id || can('admin');
              return (
                <li key={`n-${n.id}`} className="relative">
                  <span className="absolute -left-[27px] top-0.5 rounded-full border bg-amber-100 p-1 dark:bg-amber-500/20"><StickyNote className="size-3 text-amber-700 dark:text-amber-300" /></span>
                  <div className={cn('rounded-lg border bg-amber-50/60 p-3 dark:bg-amber-500/5', n.pinned && 'ring-1 ring-amber-400/60')}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{who(n.author_id)} · <time title={formatDateTime(n.created_at, timeZone)}>{relativeTime(n.created_at)}</time></span>
                      {mine && (
                        <span className="flex gap-1">
                          <Button variant="ghost" size="icon-xs" aria-label={n.pinned ? 'Unpin note' : 'Pin note'} onClick={() => pin.mutate(n)}><Pin className={cn(n.pinned && 'fill-current')} /></Button>
                          <ConfirmDialog title="Delete this note?" description="The note will be permanently removed." actionLabel="Delete" destructive
                            onConfirm={() => del.mutate(n)} trigger={<Button variant="ghost" size="icon-xs" aria-label="Delete note"><Trash2 /></Button>} />
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                  </div>
                </li>
              );
            }
            const a = item.activity;
            const Icon = ICONS[a.type] ?? Sparkles;
            return (
              <li key={`a-${a.id}`} className="relative">
                <span className="absolute -left-[27px] top-0.5 rounded-full border bg-background p-1"><Icon className="size-3 text-muted-foreground" /></span>
                <p className="text-sm"><span className="font-medium">{a.subject}</span></p>
                <p className="text-xs text-muted-foreground">{who(a.actor_id)} · <time title={formatDateTime(a.occurred_at, timeZone)}>{relativeTime(a.occurred_at)}</time></p>
                {a.body && <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-sm">{readableDates(a.body, timeZone)}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
