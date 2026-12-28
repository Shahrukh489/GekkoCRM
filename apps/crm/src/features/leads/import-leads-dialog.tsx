import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/use-auth';
import { notifyLeadsAdded } from '@/lib/notify';
import { supabase } from '@/lib/supabase';
import { importedPhone, LEAD_IMPORT_FIELDS, parseLeadCsv, type ParsedLeadRow } from '@/lib/csv';
import type { Insert } from '@/lib/types';

const MAX_ROWS = 5000;

export function ImportLeadsDialog({ trigger }: { trigger: ReactNode }) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [parsed, setParsed] = useState<{ rows: ParsedLeadRow[]; unmapped: string[]; existing: Set<string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error('File is larger than 5 MB');
    setFileName(file.name);
    const { rows, unmapped } = parseLeadCsv(await file.text());
    if (rows.length > MAX_ROWS) return toast.error(`Import up to ${MAX_ROWS} rows at a time`);
    // Duplicate detection against existing leads by email
    const emails = [...new Set(rows.map((r) => r.values.email as string | undefined).filter(Boolean) as string[])];
    const existing = new Set<string>();
    for (let i = 0; i < emails.length; i += 200) {
      const { data } = await supabase.from('leads').select('email').in('email', emails.slice(i, i + 200)).is('merged_into_id', null);
      data?.forEach((d) => d.email && existing.add(d.email.toLowerCase()));
    }
    setParsed({ rows, unmapped, existing });
  }

  const seen = new Set<string>();
  const classified = (parsed?.rows ?? []).map((r) => {
    const email = r.values.email as string | undefined;
    if (r.error) return { ...r, state: 'error' as const };
    if (email && (parsed!.existing.has(email) || seen.has(email))) return { ...r, state: 'duplicate' as const };
    if (email) seen.add(email);
    return { ...r, state: 'ok' as const };
  });
  const ok = classified.filter((r) => r.state === 'ok');
  const badPhones = ok.map((r) => importedPhone(r.values)).filter((p) => p.phone && !p.phone_e164).length;

  async function runImport() {
    setBusy(true);
    let inserted = 0;
    const failures: string[] = [];
    const records: Insert<'leads'>[] = ok.map((r) => ({
      ...(r.values as Record<string, string>),
      ...importedPhone(r.values),
      tags: (r.values.tags as string[] | undefined) ?? [],
      source: (r.values.source as string | undefined) ?? 'import',
      owner_id: profile?.id ?? null,
    }));
    for (let i = 0; i < records.length; i += 200) {
      const { error, count } = await supabase.from('leads').insert(records.slice(i, i + 200), { count: 'exact' });
      if (error) failures.push(`Rows ${i + 1}–${i + 200}: ${error.message}`);
      else inserted += count ?? 0;
    }
    setBusy(false);
    if (inserted) void notifyLeadsAdded({ imported: inserted });
    qc.invalidateQueries({ queryKey: ['leads'] });
    if (failures.length) toast.error(`Imported ${inserted}. ${failures.length} batch(es) failed: ${failures[0]}`);
    else toast.success(`Imported ${inserted} lead${inserted === 1 ? '' : 's'}`);
    setOpen(false);
    setParsed(null);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setParsed(null); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import leads from CSV</DialogTitle>
          <DialogDescription>
            Recognised columns: {LEAD_IMPORT_FIELDS.join(', ')} (common variants like “Company” or “Phone number” work too).
            Leads whose email already exists are skipped. Nothing is overwritten.
          </DialogDescription>
        </DialogHeader>
        {!parsed ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center hover:bg-accent/40">
            <FileUp className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">Choose a .csv file</span>
            <span className="text-xs text-muted-foreground">Up to {MAX_ROWS.toLocaleString()} rows, 5 MB</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="font-medium">{fileName}</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border p-3"><p className="tabular text-xl font-semibold">{ok.length}</p><p className="text-xs text-muted-foreground">Ready to import</p></div>
              <div className="rounded-lg border p-3"><p className="tabular text-xl font-semibold">{classified.filter((r) => r.state === 'duplicate').length}</p><p className="text-xs text-muted-foreground">Duplicates (skipped)</p></div>
              <div className="rounded-lg border p-3"><p className="tabular text-xl font-semibold">{classified.filter((r) => r.state === 'error').length}</p><p className="text-xs text-muted-foreground">Invalid rows</p></div>
            </div>
            {badPhones > 0 && <p className="text-xs text-muted-foreground">{badPhones} phone number{badPhones === 1 ? '' : 's'} could not be confirmed. {badPhones === 1 ? 'It' : 'They'} will be imported as entered and marked “Check number”.</p>}
            {parsed.unmapped.length > 0 && <p className="text-xs text-muted-foreground">Ignored columns: {parsed.unmapped.join(', ')}</p>}
            {classified.some((r) => r.state === 'error') && (
              <ul className="max-h-32 overflow-auto rounded-md bg-muted/50 p-2 text-xs">
                {classified.filter((r) => r.state === 'error').slice(0, 50).map((r) => <li key={r.row}>Row {r.row}: {r.error}</li>)}
              </ul>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!ok.length || busy} onClick={runImport}>{busy && <Loader2 className="animate-spin" />} Import {ok.length || ''} leads</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
