import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MailPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Field, NativeSelect } from '@/components/common/form';
import { Section } from '@/components/common/page';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { useAuth } from '@/hooks/use-auth';
import { useTeam } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { ROLE_OPTIONS } from '@/lib/constants';
import { formatDate } from '@/lib/format';

export function TeamSettings() {
  const { profile, can, timeZone } = useAuth();
  const { data: team = [] } = useTeam();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('sales');
  const [name, setName] = useState('');

  const invites = useQuery({
    queryKey: ['invitations'],
    queryFn: async () => unwrap(await supabase.from('invitations').select('*').is('accepted_at', null).is('revoked_at', null).order('created_at', { ascending: false })),
  });

  const invite = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('admin-invite', { body: { email, role, full_name: name } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error ?? error.message);
      }
      return data;
    },
    onSuccess: () => { toast.success(`Invitation sent to ${email}`); setEmail(''); setName(''); qc.invalidateQueries({ queryKey: ['invitations'] }); qc.invalidateQueries({ queryKey: ['profiles'] }); },
    onError: (e) => toast.error(e.message),
  });

  const updateMember = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { role?: string; is_active?: boolean } }) => unwrap(await supabase.from('profiles').update(patch).eq('id', id)),
    onSuccess: () => { toast.success('Team member updated'); qc.invalidateQueries({ queryKey: ['profiles'] }); },
    onError: (e) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('invitations').update({ revoked_at: new Date().toISOString() }).eq('id', id)),
    onSuccess: () => { toast.success('Invitation revoked'); qc.invalidateQueries({ queryKey: ['invitations'] }); },
  });

  const submit = (e: FormEvent) => { e.preventDefault(); invite.mutate(); };
  const roleOptions = can('owner') ? [{ value: 'owner', label: 'Owner' }, ...ROLE_OPTIONS] : ROLE_OPTIONS;

  return (
    <div className="space-y-6">
      <Section title="Invite a team member" className="max-w-3xl">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end">
          <Field label="Email" htmlFor="i-email"><Input id="i-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Name (optional)" htmlFor="i-name"><Input id="i-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Role" htmlFor="i-role"><NativeSelect id="i-role" options={ROLE_OPTIONS} value={role} onChange={(e) => setRole(e.target.value)} /></Field>
          <Button type="submit" disabled={invite.isPending}><MailPlus /> Send invite</Button>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">Registration is invite-only. Invitations expire after 7 days. Owners can be promoted from the list below.</p>
        {invites.data && invites.data.length > 0 && (
          <ul className="mt-4 divide-y rounded-md border text-sm">
            {invites.data.map((i) => (
              <li key={i.id} className="flex items-center justify-between px-3 py-2">
                <span>{i.email} <Badge variant="secondary" className="ml-1">{i.role}</Badge></span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {new Date(i.expires_at) < new Date() ? 'Expired' : `Expires ${formatDate(i.expires_at, timeZone)}`}
                  <Button variant="ghost" size="xs" onClick={() => revoke.mutate(i.id)}>Revoke</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Team">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Access</TableHead></TableRow></TableHeader>
          <TableBody>
            {team.map((m) => {
              const self = m.id === profile?.id;
              const locked = self || (m.role === 'owner' && !can('owner'));
              return (
                <TableRow key={m.id}>
                  <TableCell><p className="font-medium">{m.full_name || '—'}{self && <span className="text-muted-foreground"> (you)</span>}</p><p className="text-xs text-muted-foreground">{m.email}</p></TableCell>
                  <TableCell>
                    {locked ? <Badge variant="secondary">{m.role}</Badge> : (
                      <NativeSelect aria-label={`Role for ${m.email}`} className="w-40" value={m.role} options={roleOptions}
                        onChange={(e) => updateMember.mutate({ id: m.id, patch: { role: e.target.value } })} />
                    )}
                  </TableCell>
                  <TableCell>{m.is_active ? <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Active</Badge> : <Badge variant="outline">Deactivated</Badge>}</TableCell>
                  <TableCell className="text-right">
                    {!locked && (m.is_active ? (
                      <ConfirmDialog title={`Deactivate ${m.email}?`} description="They will immediately lose access to all CRM data. Their records stay intact." actionLabel="Deactivate" destructive
                        onConfirm={() => updateMember.mutate({ id: m.id, patch: { is_active: false } })} trigger={<Button variant="outline" size="xs">Deactivate</Button>} />
                    ) : <Button variant="outline" size="xs" onClick={() => updateMember.mutate({ id: m.id, patch: { is_active: true } })}>Reactivate</Button>)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
