import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useAuth } from '@/hooks/use-auth';
import { supabase, unwrap } from '@/lib/supabase';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Notification } from '@/lib/types';

export function NotificationCenter() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () =>
      unwrap(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)),
    enabled: Boolean(profile),
  });

  // Live updates (RLS limits the stream to the user's own notifications).
  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel(`notifications:${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        (payload) => {
          const n = payload.new as Notification;
          toast(n.title, { description: n.body ?? undefined });
          qc.invalidateQueries({ queryKey: ['notifications'] });
          if (n.type.startsWith('lead.')) qc.invalidateQueries({ queryKey: ['leads'] });
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile, qc]);

  const markRead = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unread = data.filter((n) => !n.read_at);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`}>
          <Bell className="size-4" />
          {unread.length > 0 && (
            <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
              {unread.length > 9 ? '9+' : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="xs" disabled={!unread.length} onClick={() => markRead.mutate(unread.map((n) => n.id))}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <ScrollArea className="max-h-96">
          {data.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-muted-foreground">You're all caught up.</p>
          ) : (
            <ul>
              {data.map((n) => (
                <li key={n.id}>
                  <button
                    className={cn('flex w-full flex-col items-start gap-0.5 border-b px-3 py-2.5 text-left hover:bg-accent', !n.read_at && 'bg-primary/5')}
                    onClick={() => {
                      if (!n.read_at) markRead.mutate([n.id]);
                      if (n.link) navigate(n.link);
                    }}
                  >
                    <span className="flex w-full items-center gap-2 text-sm font-medium">
                      {!n.read_at && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                      <span className="truncate">{n.title}</span>
                    </span>
                    {n.body && <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>}
                    <span className="text-[11px] text-muted-foreground">{relativeTime(n.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
