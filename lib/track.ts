// Thin wrapper over public/analytics.js.
declare global {
  interface Window { gmTrack?: (event: string, props?: Record<string, unknown>) => void }
}

export function track(event: string, props?: Record<string, unknown>) {
  try { window.gmTrack?.(event, props); } catch { /* analytics never breaks the page */ }
}

type AskOutcome = 'answer' | 'fallback' | 'search' | 'no_match' | 'off_topic' | 'rate_limited' | 'error';
export type AskEntry = 'signature' | 'qr' | 'direct';

export function trackAskOutcome(outcome: AskOutcome, via: 'section' | 'terminal' | 'ask-page', entry?: AskEntry) {
  track('ask_outcome', entry ? { outcome, via, entry } : { outcome, via });
}

/** Entry point of /ask from its utm_source: the Gmail signature, the contact QR code, or anything else. */
export function askEntry(search: string): AskEntry {
  const source = new URLSearchParams(search).get('utm_source')?.toLowerCase();
  if (source === 'email-signature') return 'signature';
  if (source === 'qr') return 'qr';
  return 'direct';
}
