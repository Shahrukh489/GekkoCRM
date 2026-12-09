// GeckoAI lead capture: programmatic API + form auto-binding.
import { getAttribution, recordTouch, touchFromLocation } from './attribution';
import { newIdempotencyKey, serializeForm } from './form-data';

export interface Config {
  endpoint: string;
  /** Google Ads conversion target "AW-XXXX/LABEL". Fired only after the CRM confirms the lead. */
  gadsSendTo?: string;
  /** When true, attribution is kept in memory until grantConsent() is called. */
  requireConsent?: boolean;
  timeoutMs?: number;
}

export interface SubmitResult {
  ok: boolean;
  recorded: boolean;
  submission_id?: string;
  error?: string;
  fields?: Record<string, string>;
  status: number;
}

type Gtag = (...args: unknown[]) => void;

let config: Config | null = null;
let consentGranted = true;

function storage(): Storage | null {
  if (!consentGranted) return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function init(c: Config) {
  config = { timeoutMs: 15000, ...c };
  consentGranted = !c.requireConsent;
  recordTouch(storage(), location.href, document.referrer);
}

/** Call after the visitor accepts marketing/analytics cookies (if requireConsent is on). */
export function grantConsent() {
  consentGranted = true;
  recordTouch(storage(), location.href, document.referrer);
}

async function post(body: unknown, key: string): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config!.timeoutMs);
  try {
    return await fetch(config!.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      keepalive: true,
      credentials: 'omit',
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Submit a lead. Safe to retry with the same idempotencyKey: the CRM records it once.
 * Fires the Google Ads conversion only when the CRM reports the lead as recorded.
 */
export async function submitLead(data: Record<string, unknown>, opts: { idempotencyKey?: string; formType?: string; formName?: string; renderedAt?: number } = {}): Promise<SubmitResult> {
  if (!config) throw new Error('GeckoLeads.init() has not been called');
  const key = opts.idempotencyKey ?? newIdempotencyKey();
  const fallback = touchFromLocation(location.href, document.referrer).touch;
  const payload = {
    ...data,
    idempotency_key: key,
    form_type: opts.formType ?? data.form_type,
    form_name: opts.formName ?? data.form_name,
    landing_page: fallback.landing_page,
    referrer: document.referrer ? fallback.referrer ?? null : null,
    attribution: getAttribution(storage(), fallback),
    ...(opts.renderedAt ? { _t: opts.renderedAt } : {}),
  };

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await post(payload, key);
      if (res.status < 500) break;
    } catch {
      res = null; // network error / timeout: retry once with the same key
    }
  }
  if (!res) return { ok: false, recorded: false, status: 0, error: 'Network error. Please check your connection and try again.' };

  let body: Partial<SubmitResult> = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  const result: SubmitResult = {
    ok: res.ok && body.ok === true,
    recorded: res.ok && body.recorded === true,
    submission_id: body.submission_id,
    error: body.error,
    fields: body.fields,
    status: res.status,
  };

  if (result.recorded) {
    const w = window as unknown as { gtag?: Gtag; dataLayer?: unknown[] };
    if (config.gadsSendTo && typeof w.gtag === 'function') {
      // transaction_id lets Google de-duplicate if the same submission is reported twice.
      w.gtag('event', 'conversion', { send_to: config.gadsSendTo, transaction_id: result.submission_id });
    }
    w.dataLayer?.push({ event: 'gecko_lead_recorded', gecko_submission_id: result.submission_id, gecko_form_type: payload.form_type });
  }
  return result;
}

function ensureHoneypot(form: HTMLFormElement) {
  if (form.querySelector('input[name="_hp"]')) return;
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'position:absolute!important;left:-10000px!important;width:1px;height:1px;overflow:hidden';
  wrap.innerHTML = '<label>Leave this field empty<input type="text" name="_hp" tabindex="-1" autocomplete="off"></label>';
  form.appendChild(wrap);
}

function statusEl(form: HTMLFormElement): HTMLElement {
  let el = form.querySelector<HTMLElement>('[data-gecko-status]');
  if (!el) {
    el = document.createElement('p');
    el.setAttribute('data-gecko-status', '');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    form.appendChild(el);
  }
  return el;
}

/** Bind a form. Existing markup and styling are untouched. */
export function attachForm(form: HTMLFormElement) {
  if (form.dataset.geckoBound) return;
  form.dataset.geckoBound = '1';
  const renderedAt = Date.now();
  ensureHoneypot(form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.dataset.geckoBusy) return;
    form.dataset.geckoBusy = '1';
    const submitBtn = form.querySelector<HTMLButtonElement | HTMLInputElement>('[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute('aria-invalid'));
    // Keep one key per form fill so retries (double clicks, network retries) are de-duplicated.
    form.dataset.geckoKey ||= newIdempotencyKey();

    const data = serializeForm(form);
    if ((form.querySelector('input[name="_hp"]') as HTMLInputElement | null)?.value) data._hp = 'filled';
    const result = await submitLead(data, {
      idempotencyKey: form.dataset.geckoKey,
      formType: form.dataset.geckoForm || 'contact',
      formName: form.dataset.geckoFormName || document.title,
      renderedAt,
    });

    delete form.dataset.geckoBusy;
    if (submitBtn) submitBtn.disabled = false;
    const status = statusEl(form);

    if (result.ok) {
      delete form.dataset.geckoKey;
      form.dispatchEvent(new CustomEvent('gecko:success', { bubbles: true, detail: result }));
      const redirect = form.dataset.geckoSuccessRedirect;
      if (redirect && /^(\/|https?:\/\/)/.test(redirect)) {
        location.href = redirect;
        return;
      }
      form.reset();
      status.textContent = form.dataset.geckoSuccessMessage || "Thanks! We've received your request and will be in touch shortly.";
    } else {
      form.dispatchEvent(new CustomEvent('gecko:error', { bubbles: true, detail: result }));
      for (const name of Object.keys(result.fields ?? {})) {
        form.querySelector(`[name="${CSS.escape(name)}"]`)?.setAttribute('aria-invalid', 'true');
      }
      status.textContent = result.fields ? Object.values(result.fields).join(' ') : result.error || 'Something went wrong. Please try again.';
    }
  });
}

export function attachAll(root: ParentNode = document) {
  root.querySelectorAll<HTMLFormElement>('form[data-gecko-form]').forEach(attachForm);
}
