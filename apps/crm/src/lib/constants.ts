export const LEAD_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'attempted_contact', label: 'Attempted contact' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'unqualified', label: 'Unqualified' },
  { value: 'converted', label: 'Converted' },
] as const;

export const LEAD_SOURCES = [
  { value: 'website', label: 'Website' },
  { value: 'google_ads', label: 'Google Ads' },
  { value: 'meta', label: 'Facebook / Instagram' },
  { value: 'referral', label: 'Referral' },
  { value: 'manual', label: 'Manual' },
  { value: 'import', label: 'Import' },
  { value: 'other', label: 'Other' },
] as const;

export const TEMPERATURES = [
  { value: 'hot', label: 'Hot' },
  { value: 'warm', label: 'Warm' },
  { value: 'cold', label: 'Cold' },
] as const;

export const CUSTOMER_STATUSES = [
  { value: 'pending_payment', label: 'Pending payment' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'churned', label: 'Churned' },
] as const;

export const PROJECT_STATUSES = [
  { value: 'awaiting_onboarding', label: 'Awaiting onboarding' },
  { value: 'gathering_requirements', label: 'Gathering requirements' },
  { value: 'design_in_progress', label: 'Design in progress' },
  { value: 'development', label: 'Development' },
  { value: 'awaiting_approval', label: 'Awaiting approval' },
  { value: 'published', label: 'Published' },
  { value: 'maintenance', label: 'Maintenance' },
] as const;

export const APPOINTMENT_TYPES = [
  { value: 'website_demo', label: 'Website Demo', color: 'border-sky-500/50 bg-sky-500/15 text-sky-800 dark:text-sky-200' },
  { value: 'ai_voice_demo', label: 'AI Voice Demo', color: 'border-violet-500/50 bg-violet-500/15 text-violet-800 dark:text-violet-200' },
  { value: 'gekkosuite_demo', label: 'GekkoSuite Demo', color: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' },
  { value: 'follow_up_call', label: 'Follow-up Call', color: 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200' },
  { value: 'onboarding', label: 'Onboarding', color: 'border-rose-500/50 bg-rose-500/15 text-rose-800 dark:text-rose-200' },
  { value: 'other', label: 'Other', color: 'border-zinc-500/50 bg-zinc-500/15 text-zinc-800 dark:text-zinc-200' },
] as const;

export const APPOINTMENT_STATUSES = [
  { value: 'requested', label: 'Requested' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'canceled', label: 'Canceled' },
  { value: 'no_show', label: 'No-show' },
] as const;

export const TASK_TYPES = [
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'call', label: 'Call' },
  { value: 'meeting', label: 'Meeting / appointment' },
  { value: 'onboarding', label: 'Onboarding' },
  { value: 'deadline', label: 'Delivery deadline' },
  { value: 'other', label: 'Other' },
] as const;

export const TASK_PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
] as const;

export const TASK_RECURRENCE = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
] as const;

export const ROLE_OPTIONS = [
  { value: 'admin', label: 'Administrator' },
  { value: 'sales', label: 'Sales' },
  { value: 'viewer', label: 'Viewer' },
] as const;

export const STAGE_COLORS: Record<string, string> = {
  slate: 'bg-zinc-400', blue: 'bg-sky-500', violet: 'bg-violet-500', amber: 'bg-amber-500',
  orange: 'bg-orange-500', green: 'bg-emerald-500', red: 'bg-rose-500',
};

export function labelFor(list: readonly { value: string; label: string }[], value: string | null | undefined): string {
  return list.find((x) => x.value === value)?.label ?? value ?? '—';
}
