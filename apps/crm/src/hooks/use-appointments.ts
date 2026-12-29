import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase, unwrap } from '@/lib/supabase';
import { titleOrDefault } from '@/lib/calendar';
import { fullName } from '@/lib/format';
import type { Row, Update } from '@/lib/types';

const CONTACT = 'email,phone,phone_e164,phone_country,phone_ext';
export const APPOINTMENT_SELECT = `*, lead:leads(id,first_name,last_name,business_name,${CONTACT}), customer:customers(id,name,${CONTACT}), deal:deals(id,title)` as const;

type Contact = Pick<Row<'leads'>, 'email' | 'phone' | 'phone_e164' | 'phone_country' | 'phone_ext'>;
export type Appointment = Row<'appointments'> & {
  lead: (Contact & Pick<Row<'leads'>, 'id' | 'first_name' | 'last_name' | 'business_name'>) | null;
  customer: (Contact & Pick<Row<'customers'>, 'id' | 'name'>) | null;
  deal: Pick<Row<'deals'>, 'id' | 'title'> | null;
};

export const appointmentName = (a: Appointment) => a.customer?.name ?? (a.lead ? fullName(a.lead) : 'Unnamed');

export const appointmentTitle = (a: Appointment) => titleOrDefault(a.title, a.type, appointmentName(a));

export function useRefreshAppointments() {
  const qc = useQueryClient();
  return () => ['appointments', 'timeline', 'dashboard', 'lead'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
}

export function useUpdateAppointment() {
  const refresh = useRefreshAppointments();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Update<'appointments'>; done: string }) =>
      unwrap(await supabase.from('appointments').update(patch).eq('id', id).select('id').single()),
    onSuccess: (_d, v) => { toast.success(v.done); refresh(); },
    onError: (e) => toast.error(e.message),
  });
}
