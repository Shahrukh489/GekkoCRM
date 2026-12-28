import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

/** Email the admin about leads added in the CRM. The leads are already saved, so failures only show a warning. */
export async function notifyLeadsAdded(body: { lead_id: string } | { imported: number }) {
  const { error } = await supabase.functions.invoke('lead-notify', { body });
  if (error) {
    console.error('lead-notify failed', error);
    toast.warning('Saved, but the email notification could not be sent.');
  }
}
