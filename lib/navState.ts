// Whether the sidebar is folded. Kept in a cookie, not localStorage, so the server draws it right the first
// time and a reload never shows it open and then closes it.
export const NAV_COOKIE = 'pt_nav';
export type NavChoice = 'mini' | 'full' | null;   // null: never chosen

export const navChoice = (v: string | undefined): NavChoice => (v === 'mini' || v === 'full' ? v : null);
export const saveNav = (v: 'mini' | 'full') => { document.cookie = `${NAV_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`; };
