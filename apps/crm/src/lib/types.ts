import type { Database } from './database.types';

type Tables = Database['public']['Tables'];
export type Row<T extends keyof Tables> = Tables[T]['Row'];
export type Insert<T extends keyof Tables> = Tables[T]['Insert'];
export type Update<T extends keyof Tables> = Tables[T]['Update'];

// compute_lead_score / lead_display_name are SQL helpers PostgREST exposes as computed fields.
export type Lead = Omit<Row<'leads'>, 'compute_lead_score' | 'lead_display_name'>;
export type Customer = Row<'customers'>;
export type Deal = Row<'deals'>;
export type Stage = Row<'pipeline_stages'>;
export type Task = Row<'tasks'>;
export type Profile = Row<'profiles'>;
export type Activity = Row<'activities'>;
export type Note = Row<'notes'>;
export type Product = Row<'products'>;
export type AttributionEvent = Row<'attribution_events'>;
export type Notification = Row<'notifications'>;

export interface ChecklistItem {
  label: string;
  done: boolean;
  done_at?: string | null;
}

export interface DashboardMetrics {
  range: { from: string; to: string; previous_from: string; previous_to: string };
  leads: {
    total: number; today: number; this_week: number; this_month: number;
    in_period: number; previous: number; qualified: number; qualified_previous: number;
    converted: number; converted_previous: number;
    conversion_rate: number | null; conversion_rate_previous: number | null; hot_open: number;
    by_source: { source: string; count: number }[];
    by_day: { day: string; count: number }[];
  };
  pipeline: { value_cents: number; weighted_value_cents: number; open_deals: number; won: number; won_previous: number;
              won_value_cents: number; won_mrr_cents: number };
  customers: { active: number; contracted_mrr_cents: number; contracted_arr_cents: number; churned: number; churned_previous: number };
  tasks: { overdue: number; upcoming_meetings: number; due_today: number };
  revenue: { available: boolean; reason?: string };
  marketing: { available: boolean; reason?: string };
}
