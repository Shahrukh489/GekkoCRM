// IIFE entry: <script src="gecko-leads.js" data-endpoint="..." data-gads-send-to="AW-..." defer></script>
import { attachAll, attachForm, grantConsent, init, submitLead } from './index';

const script = document.currentScript as HTMLScriptElement | null;
const endpoint = script?.dataset.endpoint;

if (endpoint) {
  init({ endpoint, gadsSendTo: script?.dataset.gadsSendTo, requireConsent: script?.dataset.requireConsent === 'true' });
  const start = () => {
    attachAll();
    // Bind forms added later by single-page apps or popups.
    new MutationObserver(() => attachAll()).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
} else {
  console.warn('[GeckoLeads] data-endpoint is missing on the script tag; lead capture is disabled.');
}

export { attachForm, grantConsent, init, submitLead };
