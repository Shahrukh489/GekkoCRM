import { useLocation } from 'react-router-dom';
import { Construction } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/common/page';
import { NAV } from '@/components/layout/nav';

const DETAILS: Record<number, string> = {
  2: 'Phase 2 (Revenue): Stripe payments, subscriptions, invoices, payment links and proposals.',
  3: 'Phase 3 (Marketing): Meta Lead Ads, Google Ads offline conversions, ad spend and campaign ROI.',
  4: 'Phase 4 (Automation): email workflows, follow-up sequences, conversations, calendar and Google Calendar sync.',
  5: 'Phase 5 (Intelligence): AI sales assistant, "What should I do today?", and advanced reports.',
};

export function ComingSoonPage() {
  const { pathname } = useLocation();
  const item = NAV.flatMap((g) => g.items).find((i) => i.to === pathname);
  return (
    <>
      <PageHeader title={item?.label ?? 'Coming soon'} />
      <EmptyState icon={item?.icon ?? Construction} title="Not built yet"
        description={item?.phase ? DETAILS[item.phase] : 'This section is planned for a later phase.'} />
    </>
  );
}
