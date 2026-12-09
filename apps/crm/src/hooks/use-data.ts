// Shared reference-data queries (team, stages, settings, products).
import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import type { Json } from '@/lib/database.types';

export function useTeam() {
  return useQuery({
    queryKey: ['profiles'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').order('full_name')),
    staleTime: 5 * 60_000,
  });
}

export function useStages() {
  return useQuery({
    queryKey: ['pipeline_stages'],
    queryFn: async () => unwrap(await supabase.from('pipeline_stages').select('*').eq('is_active', true).order('position')),
    staleTime: 5 * 60_000,
  });
}

export function useSetting<T = Json>(key: string) {
  return useQuery({
    queryKey: ['app_settings', key],
    queryFn: async () => {
      const row = unwrap(await supabase.from('app_settings').select('value').eq('key', key).maybeSingle()) as { value: Json } | null;
      return (row?.value ?? null) as T | null;
    },
    staleTime: 5 * 60_000,
  });
}

export function useProducts(activeOnly = false) {
  return useQuery({
    queryKey: ['products', activeOnly],
    queryFn: async () => {
      let q = supabase.from('products').select('*').order('name');
      if (activeOnly) q = q.eq('is_active', true);
      return unwrap(await q);
    },
  });
}
