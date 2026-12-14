/** The practice session: a username kept in a cookie, so the server can redirect before anything renders.
 *  There is no password and no account on a server. The name is a label for this browser. */
export const SESSION_COOKIE = 'pt_user';
export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,19}$/;

/** A clean username, or null when it is not allowed (2 to 20 letters, numbers, space, dot, dash or underscore). */
export function cleanName(raw: string | undefined | null): string | null {
  const v = (raw ?? '').trim().replace(/\s+/g, ' ');
  return NAME_RE.test(v) ? v : null;
}

export function startSession(name: string) {
  document.cookie = `${SESSION_COOKIE}=${encodeURIComponent(name)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
export function endSession() {
  document.cookie = `${SESSION_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
export function readSessionName(cookie: string | undefined): string | null {
  if (!cookie) return null;
  try { return cleanName(decodeURIComponent(cookie)); } catch { return null; }
}

/** Erase everything this app keeps in the browser (balance, trades, logs, notes, drawings, alerts, settings, watch data, added markets, tour) and sign out. Cannot be undone. */
export function wipeAccount() {
  for (const store of [localStorage, sessionStorage]) {
    try { Object.keys(store).filter(k => k.startsWith('papertrader.')).forEach(k => store.removeItem(k)); } catch { /* ignore */ }
  }
  endSession();
}
