import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect } from '@/components/common/form';
import { Section } from '@/components/common/page';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabase';
import { allZones, zoneLabel } from '@/lib/time-zones';

export function ProfileSettings() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? '');
  // Null until changed here, so a change made from the top bar is not undone by saving this form.
  const [picked, setPicked] = useState<string | null>(null);
  const saved = profile?.timezone ?? 'UTC';
  const tz = picked ?? saved;
  const zones = useMemo(() => allZones(saved).map((z) => ({ value: z, label: zoneLabel(z) })), [saved]);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim(), timezone: tz }).eq('id', profile!.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await refreshProfile();
    setPicked(null);
    toast.success('Profile saved');
  }

  return (
    <Section title="Your profile" className="max-w-xl">
      <div className="space-y-4">
        <Field label="Email"><Input value={profile?.email ?? ''} disabled /></Field>
        <Field label="Full name" htmlFor="p-name"><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Time zone" htmlFor="p-tz" hint="Dates and times across the CRM are shown to you in this time zone.">
          <NativeSelect id="p-tz" value={tz} onChange={(e) => setPicked(e.target.value)} options={zones} />
        </Field>
        <Field label="Role"><Input value={profile?.role ?? ''} disabled /></Field>
        <Button onClick={save} disabled={busy}>Save</Button>
      </div>
    </Section>
  );
}
