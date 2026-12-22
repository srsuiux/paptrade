'use client';
import { kvSet } from '@/lib/localdb';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

/** useState that remembers its value (layout choices). Each window keeps its own copy, so two windows never overwrite each other's layout; a new window starts from the last choice. Loads after mount so the server and first render agree. */
export function usePersisted<T>(key: string, initial: T): [T, (v: SetStateAction<T>) => void, boolean] {
  const k = 'papertrader.ui.' + key;
  const [val, setVal] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const live = useRef(val); live.current = val;
  useEffect(() => {
    try { const raw = sessionStorage.getItem(k) ?? localStorage.getItem(k); if (raw != null) setVal(JSON.parse(raw) as T); } catch { /* ignore */ }   // this window's own choice first, else what the last window chose
    setReady(true);
  }, [k]);
  const set = useCallback((v: SetStateAction<T>) => {
    const next = typeof v === 'function' ? (v as (p: T) => T)(live.current) : v;
    live.current = next; setVal(next);
    try { const raw = JSON.stringify(next); sessionStorage.setItem(k, raw); kvSet(k, raw); } catch { /* ignore */ }
  }, [k]);
  return [val, set, ready];
}
