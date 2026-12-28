import { AlertTriangle, ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/common/form';
import { COUNTRIES, phoneView, typePhone, type PhoneDraft, type PhoneRecord } from '@/lib/phone';
import { cn } from '@/lib/utils';

/** A phone number, formatted by country. Numbers that could not be confirmed show as entered with a badge. */
export function Phone({ record, link = true, className }: { record: PhoneRecord; link?: boolean; className?: string }) {
  const p = phoneView(record);
  if (!p) return null;
  if (p.flagged) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
        {p.text}
        <Badge variant="outline" className="gap-1 border-amber-500/20 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
          title="This number could not be confirmed. Choose its country in Edit.">
          <AlertTriangle className="size-3" aria-hidden /> Check number
        </Badge>
      </span>
    );
  }
  const cls = cn('whitespace-nowrap', className);
  return link && p.href ? <a className={cn('hover:underline', cls)} href={p.href}>{p.text}</a> : <span className={cls}>{p.text}</span>;
}

/** Country selector and number input. Formats while typing. */
export function PhoneField({ id, value, onChange, error, flagged }: {
  id: string; value: PhoneDraft; onChange: (v: PhoneDraft) => void; error?: string; flagged?: boolean;
}) {
  const country = COUNTRIES.find((c) => c.code === value.country);
  return (
    <Field label="Phone" htmlFor={id} error={error} hint={flagged ? 'Check number: choose the correct country.' : undefined}>
      <div className="flex gap-2">
        <div className="relative flex h-9 shrink-0 items-center gap-1 rounded-md border border-input px-2 text-sm shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
          <span aria-hidden>{value.country} +{country?.callingCode}</span>
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
          <select aria-label="Phone country" className="absolute inset-0 w-full cursor-pointer opacity-0" value={value.country}
            onChange={(e) => onChange({ ...value, country: e.target.value })}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} (+{c.callingCode})</option>)}
          </select>
        </div>
        <Input id={id} type="tel" autoComplete="off" value={value.text} aria-invalid={Boolean(error)}
          onChange={(e) => onChange(typePhone(value, e.target.value))} />
      </div>
    </Field>
  );
}
