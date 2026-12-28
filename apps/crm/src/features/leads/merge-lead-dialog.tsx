import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitMerge } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DebouncedInput } from '@/components/common/form';
import { Phone } from '@/components/common/phone';
import { phoneSearchFilter } from '@/lib/phone';
import { supabase, unwrap } from '@/lib/supabase';
import { fullName } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Lead } from '@/lib/types';

/** Merge another lead (the duplicate) into this one (the primary). */
export function MergeLeadDialog({ primary, suggestedId }: { primary: Lead; suggestedId?: string | null }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState<string | null>(suggestedId ?? null);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const candidates = useQuery({
    queryKey: ['merge-candidates', primary.id, term, suggestedId],
    enabled: open,
    queryFn: async () => {
      let q = supabase.from('leads').select('*').is('merged_into_id', null).neq('id', primary.id).limit(8);
      const t = term.replace(/[,()*%\\:"']/g, ' ').trim();
      if (t) q = q.or(`first_name.ilike.*${t}*,last_name.ilike.*${t}*,email.ilike.*${t}*,business_name.ilike.*${t}*,phone.ilike.*${t}*${phoneSearchFilter(term)}`);
      else if (suggestedId) q = q.eq('id', suggestedId);
      else if (primary.phone_e164) q = q.eq('phone_e164', primary.phone_e164);
      else return [];
      return unwrap(await q);
    },
  });

  const merge = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('merge_leads', { p_primary: primary.id, p_duplicate: chosen! })),
    onSuccess: () => {
      toast.success('Leads merged. The duplicate was archived and its history moved here.');
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['lead', primary.id] });
      qc.invalidateQueries({ queryKey: ['timeline'] });
      setOpen(false);
      navigate(`/leads/${primary.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><GitMerge /> Merge</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge a duplicate into {fullName(primary)}</DialogTitle>
          <DialogDescription>
            Submissions, notes, activities, tasks, deals and attribution move to this lead. Empty fields here are filled from the
            duplicate; existing values are kept. The duplicate is archived, not deleted.
          </DialogDescription>
        </DialogHeader>
        <DebouncedInput value={term} onDebouncedChange={setTerm} placeholder="Search for the duplicate lead…" aria-label="Search duplicate" />
        <ul className="max-h-64 divide-y overflow-auto rounded-md border">
          {(candidates.data ?? []).map((l) => (
            <li key={l.id}>
              <button className={cn('w-full px-3 py-2 text-left text-sm hover:bg-accent', chosen === l.id && 'bg-primary/10')} onClick={() => setChosen(l.id)}
                aria-pressed={chosen === l.id}>
                <p className="font-medium">{fullName(l)}</p>
                <p className="text-xs text-muted-foreground">
                  {[l.email, l.phone && <Phone key="phone" record={l} link={false} />, l.business_name].filter(Boolean)
                    .map((part, i) => <Fragment key={i}>{i > 0 && ' · '}{part}</Fragment>)}
                </p>
              </button>
            </li>
          ))}
          {candidates.data?.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No matching leads.</li>}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!chosen || merge.isPending} onClick={() => merge.mutate()}>Merge into this lead</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
