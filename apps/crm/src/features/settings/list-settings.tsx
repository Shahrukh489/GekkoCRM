import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Section } from '@/components/common/page';
import { useSetting } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';

function ListEditor({ settingKey, title, help }: { settingKey: string; title: string; help: string }) {
  const { data } = useSetting<string[]>(settingKey);
  const qc = useQueryClient();
  const [text, setText] = useState('');
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (data) setText(data.join('\n')); }, [data]);
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.from('app_settings')
      .update({ value: text.split('\n').map((s) => s.trim()).filter(Boolean) }).eq('key', settingKey)),
    onSuccess: () => { toast.success(`${title} saved`); qc.invalidateQueries({ queryKey: ['app_settings', settingKey] }); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Section title={title}>
      <p className="mb-2 text-sm text-muted-foreground">{help}</p>
      <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} aria-label={title} />
      <Button className="mt-3" size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>
    </Section>
  );
}

export function ListSettings() {
  return (
    <div className="grid max-w-4xl gap-6 md:grid-cols-2">
      <ListEditor settingKey="lost_reasons" title="Lost deal reasons" help="One per line. Offered when a deal moves to Closed Lost." />
      <ListEditor settingKey="onboarding_checklist" title="Onboarding checklist" help="One per line. Copied to each new customer." />
    </div>
  );
}
