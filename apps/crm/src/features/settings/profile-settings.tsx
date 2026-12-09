import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect } from '@/components/common/form';
import { Section } from '@/components/common/page';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabase';

const ZONES: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Asia/Karachi'];

export function ProfileSettings() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [tz, setTz] = useState(profile?.timezone ?? 'UTC');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim(), timezone: tz }).eq('id', profile!.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await refreshProfile();
    toast.success('Profile saved');
  }

  return (
    <Section title="Your profile" className="max-w-xl">
      <div className="space-y-4">
        <Field label="Email"><Input value={profile?.email ?? ''} disabled /></Field>
        <Field label="Full name" htmlFor="p-name"><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Time zone" htmlFor="p-tz" hint="All dates are stored in UTC and shown in this time zone.">
          <NativeSelect id="p-tz" value={tz} onChange={(e) => setTz(e.target.value)} options={(ZONES.includes('UTC') ? ZONES : ['UTC', ...ZONES]).map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))} />
        </Field>
        <Field label="Role"><Input value={profile?.role ?? ''} disabled /></Field>
        <Button onClick={save} disabled={busy}>Save</Button>
      </div>
    </Section>
  );
}
