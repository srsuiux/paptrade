/**
 * Local accounts and a local database, with no server.
 *
 * Everything lives in this browser's IndexedDB:
 *   - `paptrade`               the account list (name, optional password hash, which database is theirs)
 *   - `paptrade.db.<id>`       one database per account: a JSON key–value table (`kv`) and its details (`meta`)
 *
 * The app's code reads `localStorage` (fast and synchronous), so localStorage is the working copy for the
 * signed-in account and the database is where the data is kept: every write goes to both, and on sign-out
 * the working copy is cleared so the next person on this browser starts clean.
 * A database can be exported to a .json file and imported again (backups, moving to another browser).
 *
 * A password only stops someone else on this device from signing in through the app. It does not encrypt
 * anything: anyone with access to the browser's storage can read the data.
 */

const REGISTRY = 'paptrade';
import { forgetKeys } from './llm';

const PREFIX = 'papertrader.';                 // every key the app saves starts with this
const DEVICE_KEYS = new Set(['papertrader.theme']);   // belongs to the device, not the account: never cleared
const ACTIVE_KEY = 'paptrade.active';          // {account id, database} signed in on this browser
const LOADED_KEY = 'paptrade.loaded';          // which database the working copy in localStorage belongs to
export const BACKUP_FORMAT = 'paptrade-db';

export interface LocalAccount {
  id: string;                 // lower-case name
  name: string;
  salt?: string; hash?: string;   // only when a password is set
  db: string | null;          // IndexedDB name of their database, once set up
  dbName: string | null;      // the name they gave it
  created: number; last: number;
}
export interface DbStats { name: string; idb: string; created: number; keys: number; bytes: number; updated: number }
export interface Backup { format: typeof BACKUP_FORMAT; version: 1; name: string; owner: string; exported: number; data: Record<string, string> }

/* ---------- IndexedDB, as promises ---------- */

export const hasIndexedDb = () => typeof indexedDB !== 'undefined';

function req<T>(r: IDBRequest<T>) { return new Promise<T>((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); }
function done(t: IDBTransaction) { return new Promise<void>((ok, bad) => { t.oncomplete = () => ok(); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); }); }
function openDb(name: string, upgrade: (db: IDBDatabase) => void) {
  return new Promise<IDBDatabase>((ok, bad) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => upgrade(r.result);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
    r.onblocked = () => bad(new Error('The database is open in another tab that is blocking it. Close other tabs and try again.'));
  });
}
const registry = () => openDb(REGISTRY, db => { db.createObjectStore('accounts', { keyPath: 'id' }); });
const dataDb = (idb: string) => openDb(idb, db => { db.createObjectStore('kv'); db.createObjectStore('meta'); });

/* ---------- accounts ---------- */

export async function listAccounts(): Promise<LocalAccount[]> {
  const db = await registry();
  try { return ((await req(db.transaction('accounts').objectStore('accounts').getAll())) as LocalAccount[]).sort((a, b) => b.last - a.last); }
  finally { db.close(); }
}
export async function getAccount(name: string): Promise<LocalAccount | null> {
  const db = await registry();
  try { return ((await req(db.transaction('accounts').objectStore('accounts').get(name.toLowerCase()))) as LocalAccount | undefined) ?? null; }
  finally { db.close(); }
}
async function putAccount(a: LocalAccount) {
  const db = await registry();
  try { const t = db.transaction('accounts', 'readwrite'); t.objectStore('accounts').put(a); await done(t); } finally { db.close(); }
}

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150_000 }, key, 256);
  return hex(bits);
}

export async function createAccount(name: string, password: string): Promise<LocalAccount> {
  if (await getAccount(name)) throw new Error(`An account called “${name}” already exists on this device. Sign in instead.`);
  const now = Date.now(), a: LocalAccount = { id: name.toLowerCase(), name, db: null, dbName: null, created: now, last: now };
  if (password) { a.salt = hex(crypto.getRandomValues(new Uint8Array(16))); a.hash = await hashPassword(password, a.salt); }
  await putAccount(a);
  return a;
}
/** Checks the password (accounts without one always pass). */
export async function checkPassword(a: LocalAccount, password: string) {
  return !a.hash || (await hashPassword(password, a.salt!)) === a.hash;
}

/* ---------- signed in on this browser ---------- */

export function activeAccount(): { id: string; db: string | null } | null {
  try { return JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null'); } catch { return null; }
}
export async function markSignedIn(a: LocalAccount) {
  localStorage.setItem(ACTIVE_KEY, JSON.stringify({ id: a.id, db: a.db }));
  await putAccount({ ...a, last: Date.now() });
}

/* ---------- the open database, and writes to it ---------- */

let open: { idb: string; db: IDBDatabase } | null = null;
const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;

export const isAppKey = (k: string) => k.startsWith(PREFIX);
function appKeys() { const out: string[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (isAppKey(k)) out.push(k); } return out; }

/** Saves a value: to localStorage now, and to the database a moment later (writes are grouped). */
export function kvSet(k: string, v: string) {
  localStorage.setItem(k, v);
  if (open && isAppKey(k) && !DEVICE_KEYS.has(k)) { pending.set(k, v); schedule(); }
}
export function kvRemove(k: string) {
  localStorage.removeItem(k);
  if (open && isAppKey(k) && !DEVICE_KEYS.has(k)) { pending.set(k, null); schedule(); }
}
function schedule() { if (!timer) timer = setTimeout(() => { void flush(); }, 400); }

/** Writes everything waiting to the database. */
export async function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!open || !pending.size) return;
  const batch = [...pending]; pending.clear();
  const t = open.db.transaction(['kv', 'meta'], 'readwrite'), kv = t.objectStore('kv');
  for (const [k, v] of batch) { if (v == null) kv.delete(k); else kv.put(v, k); }
  t.objectStore('meta').put(Date.now(), 'updated');
  await done(t);
}

/** Makes localStorage hold this database's data, and keeps the two in step from now on. */
async function attach(idb: string) {
  if (open?.idb === idb) return;
  await detach();
  const db = await dataDb(idb);
  const loaded = localStorage.getItem(LOADED_KEY);
  if (loaded && loaded !== idb) await saveWorkingCopyTo(loaded);    // another account's working copy: make sure its database has it, then clear
  if (loaded === idb) {
    // the working copy is this database's: send anything newer in it to the database (covers a tab closed mid-write)
    const t = db.transaction('kv', 'readwrite'), kv = t.objectStore('kv');
    const keys = new Set(appKeys().filter(k => !DEVICE_KEYS.has(k)));
    const stored = await req(kv.getAllKeys()) as string[];
    for (const k of keys) kv.put(localStorage.getItem(k)!, k);
    for (const k of stored) if (!keys.has(k)) kv.delete(k);
    await done(t);
  } else {
    clearWorkingCopy();
    const t = db.transaction('kv'), kv = t.objectStore('kv');
    const [keys, vals] = await Promise.all([req(kv.getAllKeys()), req(kv.getAll())]);
    (keys as string[]).forEach((k, i) => { try { localStorage.setItem(k, vals[i] as string); } catch { /* full */ } });
    localStorage.setItem(LOADED_KEY, idb);
  }
  open = { idb, db };
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onHide);
}
const onHide = () => { void flush(); };
async function detach() {
  if (!open) return;
  await flush();
  open.db.close(); open = null;
  window.removeEventListener('pagehide', onHide);
  document.removeEventListener('visibilitychange', onHide);
}
async function saveWorkingCopyTo(idb: string) {
  try {
    const db = await dataDb(idb), t = db.transaction('kv', 'readwrite'), kv = t.objectStore('kv');
    for (const k of appKeys()) if (!DEVICE_KEYS.has(k)) kv.put(localStorage.getItem(k)!, k);
    await done(t); db.close();
  } catch { /* that database is gone */ }
}
function clearWorkingCopy() {
  forgetKeys();
  for (const k of appKeys()) if (!DEVICE_KEYS.has(k)) localStorage.removeItem(k);
  try { Object.keys(sessionStorage).filter(isAppKey).forEach(k => sessionStorage.removeItem(k)); } catch { /* ignore */ }
  localStorage.removeItem(LOADED_KEY);
}

/** Whether the working copy in this browser belongs to an account's database. */
export const hasAccountData = () => !!localStorage.getItem(LOADED_KEY);

/** Data in this browser that is in no database yet: a guest's, or from before accounts existed. */
export function legacyDataKeys() {
  return localStorage.getItem(LOADED_KEY) ? [] : appKeys().filter(k => !DEVICE_KEYS.has(k));
}

/* ---------- setting up, opening, and managing a database ---------- */

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'db';

/** Creates the account's database. `keepLocal` brings in data already in this browser; `backup` fills it from an exported file. */
export async function initDb(a: LocalAccount, name: string, opts: { keepLocal: boolean; backup?: Backup | null }): Promise<LocalAccount> {
  const loaded = localStorage.getItem(LOADED_KEY);
  if (loaded) { await saveWorkingCopyTo(loaded); opts = { ...opts, keepLocal: false }; }   // the working copy is another account's: keep it there, start clean here
  const idb = `paptrade.db.${slug(a.id)}.${slug(name)}.${hex(crypto.getRandomValues(new Uint8Array(3)))}`;
  const db = await dataDb(idb);
  const t = db.transaction(['kv', 'meta'], 'readwrite'), kv = t.objectStore('kv'), meta = t.objectStore('meta');
  const now = Date.now();
  meta.put(name, 'name'); meta.put(a.name, 'owner'); meta.put(now, 'created'); meta.put(now, 'updated'); meta.put(1, 'schema');
  if (opts.backup) for (const [k, v] of Object.entries(opts.backup.data)) { if (isAppKey(k) && !DEVICE_KEYS.has(k)) kv.put(v, k); }
  else if (opts.keepLocal) for (const k of appKeys()) { if (!DEVICE_KEYS.has(k)) kv.put(localStorage.getItem(k)!, k); }
  await done(t); db.close();
  if (!opts.keepLocal || opts.backup) clearWorkingCopy();
  else localStorage.setItem(LOADED_KEY, idb);       // the working copy already matches the new database
  const next = { ...a, db: idb, dbName: name };
  await putAccount(next);
  return next;
}

/** Opens the signed-in account's database. Call before the app reads any saved data. */
export async function openAccountDb(a: LocalAccount) {
  if (!a.db) throw new Error('This account has no database yet.');
  await attach(a.db);
  try { await navigator.storage?.persist?.(); } catch { /* the browser decides */ }   // ask the browser not to clear it when space is low
}

export async function dbStats(): Promise<DbStats | null> {
  if (!open) return null;
  await flush();
  const t = open.db.transaction(['kv', 'meta']), kv = t.objectStore('kv'), meta = t.objectStore('meta');
  const [vals, name, created, updated] = await Promise.all([req(kv.getAll()), req(meta.get('name')), req(meta.get('created')), req(meta.get('updated'))]);
  return { name: name as string, idb: open.idb, created: created as number, updated: updated as number, keys: vals.length, bytes: (vals as string[]).reduce((n, v) => n + v.length * 2, 0) };
}

export async function exportDb(owner: string): Promise<Backup> {
  if (!open) throw new Error('No database is open.');
  await flush();
  const t = open.db.transaction(['kv', 'meta']), kv = t.objectStore('kv');
  const [keys, vals, name] = await Promise.all([req(kv.getAllKeys()), req(kv.getAll()), req(t.objectStore('meta').get('name'))]);
  const data: Record<string, string> = {};
  (keys as string[]).forEach((k, i) => { data[k] = vals[i] as string; });
  return { format: BACKUP_FORMAT, version: 1, name: name as string, owner, exported: Date.now(), data };
}

export function parseBackup(text: string): Backup {
  let b: Backup;
  try { b = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (b?.format !== BACKUP_FORMAT || b.version !== 1 || typeof b.data !== 'object') throw new Error('This is not a paptrade database backup.');
  for (const v of Object.values(b.data)) if (typeof v !== 'string') throw new Error('The backup is damaged.');
  return b;
}

/** Replaces everything in the open database with a backup. The page must reload afterwards. */
export async function importIntoOpenDb(b: Backup) {
  if (!open) throw new Error('No database is open.');
  pending.clear();
  const t = open.db.transaction(['kv', 'meta'], 'readwrite'), kv = t.objectStore('kv');
  kv.clear();
  for (const [k, v] of Object.entries(b.data)) if (isAppKey(k) && !DEVICE_KEYS.has(k)) kv.put(v, k);
  t.objectStore('meta').put(Date.now(), 'updated');
  await done(t);
  clearWorkingCopy();          // the next load fills it from the database
}

/** Signs out: saves, closes the database, and clears the working copy so the next person starts clean. */
export async function signOutLocal() {
  await detach();
  clearWorkingCopy();
  localStorage.removeItem(ACTIVE_KEY);
}

/** Deletes the account and its database for good. */
export async function deleteAccountAndDb(a: LocalAccount) {
  if (a.db && localStorage.getItem(LOADED_KEY) === a.db) { await detach(); clearWorkingCopy(); }
  if (activeAccount()?.id === a.id) localStorage.removeItem(ACTIVE_KEY);
  if (a.db) await new Promise<void>(ok => { const r = indexedDB.deleteDatabase(a.db!); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  const db = await registry();
  try { const t = db.transaction('accounts', 'readwrite'); t.objectStore('accounts').delete(a.id); await done(t); } finally { db.close(); }
}
