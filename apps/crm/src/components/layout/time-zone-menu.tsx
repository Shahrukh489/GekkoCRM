import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabase';
import { COMMON_ZONES, zoneAbbreviation, zoneLabel, zoneName } from '@/lib/time-zones';

/** Switches the time zone this user sees. Saved to their profile, so it follows them between devices. */
export function TimeZoneMenu() {
  const { profile, timeZone, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const zones = COMMON_ZONES.includes(timeZone) ? COMMON_ZONES : [timeZone, ...COMMON_ZONES];

  async function choose(zone: string) {
    if (!profile || zone === timeZone) return;
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ timezone: zone }).eq('id', profile.id);
    if (error) toast.error(error.message);
    else {
      await refreshProfile();
      toast.success(`Times now shown in ${zoneName(zone)}`);
    }
    setBusy(false);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="hidden text-muted-foreground sm:inline-flex" disabled={busy} aria-label={`Time zone: ${zoneLabel(timeZone)}. Change`}>
          <Clock /> {zoneAbbreviation(timeZone)}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Show times in</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={timeZone} onValueChange={choose}>
          {zones.map((z) => <DropdownMenuRadioItem key={z} value={z}>{zoneLabel(z)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/settings')}>More time zones…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
