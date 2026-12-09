import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Field, NativeSelect } from '@/components/common/form';
import { EmptyState, Section } from '@/components/common/page';
import { useProducts } from '@/hooks/use-data';
import { supabase, unwrap } from '@/lib/supabase';
import { centsToInput, formatMoney, parseMoneyToCents } from '@/lib/format';
import type { Product } from '@/lib/types';

const KINDS = [{ value: 'one_time', label: 'One-time' }, { value: 'subscription', label: 'Subscription' }, { value: 'setup_fee', label: 'Setup fee' }];

export function ProductSettings() {
  const { data: products = [], isLoading } = useProducts();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [price, setPrice] = useState('');

  const save = useMutation({
    mutationFn: async () => {
      const p = editing!;
      const row = {
        name: p.name!.trim(), description: p.description ?? '', kind: p.kind!, unit_amount_cents: parseMoneyToCents(price) ?? 0,
        billing_interval: p.kind === 'subscription' ? p.billing_interval ?? 'month' : null, is_active: p.is_active ?? true,
      };
      if (p.id) unwrap(await supabase.from('products').update(row).eq('id', p.id));
      else unwrap(await supabase.from('products').insert(row));
    },
    onSuccess: () => { toast.success('Product saved'); qc.invalidateQueries({ queryKey: ['products'] }); setEditing(null); },
    onError: (e) => toast.error(e.message),
  });

  const open = (p: Partial<Product>) => { setEditing(p); setPrice(centsToInput(p.unit_amount_cents ?? null)); };

  return (
    <Section title="Products & pricing" actions={<Button size="sm" onClick={() => open({ kind: 'one_time', is_active: true })}><Plus /> New product</Button>}>
      <p className="mb-4 text-sm text-muted-foreground">Prices live here, not in code. Stripe price IDs are linked in Phase 2.</p>
      {isLoading ? <div className="h-32 animate-pulse rounded bg-muted" /> : products.length === 0 ? (
        <EmptyState icon={Package} title="No products yet" description="Add your website builds, care plans and automation services." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Price</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {products.map((p) => (
              <TableRow key={p.id} className="cursor-pointer" onClick={() => open(p)}>
                <TableCell><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.description}</p></TableCell>
                <TableCell>{KINDS.find((k) => k.value === p.kind)?.label}</TableCell>
                <TableCell className="tabular text-right">{formatMoney(p.unit_amount_cents)}{p.billing_interval && `/${p.billing_interval}`}</TableCell>
                <TableCell>{p.is_active ? <Badge variant="secondary">Active</Badge> : <Badge variant="outline">Archived</Badge>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.id ? 'Edit product' : 'New product'}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-4">
              <Field label="Name" htmlFor="pr-name"><Input id="pr-name" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
              <Field label="Description" htmlFor="pr-desc"><Textarea id="pr-desc" value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Type" htmlFor="pr-kind"><NativeSelect id="pr-kind" options={KINDS} value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value })} /></Field>
                <Field label="Price ($)" htmlFor="pr-price"><Input id="pr-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
                {editing.kind === 'subscription' && (
                  <Field label="Billed every" htmlFor="pr-int"><NativeSelect id="pr-int" options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} value={editing.billing_interval ?? 'month'} onChange={(e) => setEditing({ ...editing, billing_interval: e.target.value })} /></Field>
                )}
                <Field label="Status" htmlFor="pr-status"><NativeSelect id="pr-status" options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Archived' }]} value={String(editing.is_active ?? true)} onChange={(e) => setEditing({ ...editing, is_active: e.target.value === 'true' })} /></Field>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!editing?.name?.trim() || parseMoneyToCents(price) === null || save.isPending} onClick={() => save.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
