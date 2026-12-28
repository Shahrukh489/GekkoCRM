import { phoneSearchDigits } from '../../../../supabase/functions/_shared/phone';

// One implementation for the browser, the Edge Functions and the scripts.
export * from '../../../../supabase/functions/_shared/phone';

/** Extra PostgREST `or` condition that matches a phone number however it is punctuated. */
export function phoneSearchFilter(term: string): string {
  const digits = phoneSearchDigits(term);
  return digits ? `,phone_search.like.*${digits}*` : '';
}
