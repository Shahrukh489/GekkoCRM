/** Rule-based upsell signals from customer data (no AI, fully explainable). */
export function upsellReasons(c: {
  status: string;
  project_status: string;
  monthly_price_cents: number;
  services?: { billing: string; status: string }[];
}): string[] {
  if (c.status === 'churned') return [];
  const reasons: string[] = [];
  const recurring = (c.services ?? []).some((s) => s.status === 'active' && s.billing !== 'one_time') || c.monthly_price_cents > 0;
  if (!recurring) reasons.push('No recurring plan: offer website management');
  if (['published', 'maintenance'].includes(c.project_status) && !(c.services ?? []).some((s) => s.status === 'active' && s.billing !== 'one_time')) {
    reasons.push('Live website without a care plan on file');
  }
  if (c.monthly_price_cents > 0 && c.monthly_price_cents < 20000 && c.project_status === 'maintenance') {
    reasons.push('Established maintenance client: pitch AI automation');
  }
  return [...new Set(reasons)];
}
