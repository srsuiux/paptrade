'use client';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

/** useState that remembers its value in this browser (layout choices). Loads after mount so the server and first render agree. */
export function usePersisted<T>(key: string, initial: T): [T, (v: SetStateAction<T>) => void, boolean] {
  const k = 'papertrader.ui.' + key;
  const [val, setVal] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const live = useRef(val); live.current = val;
  useEffect(() => {
    try { const raw = localStorage.getItem(k); if (raw != null) setVal(JSON.parse(raw) as T); } catch { /* ignore */ }
    setReady(true);
  }, [k]);
  const set = useCallback((v: SetStateAction<T>) => {
    const next = typeof v === 'function' ? (v as (p: T) => T)(live.current) : v;
    live.current = next; setVal(next);
    try { localStorage.setItem(k, JSON.stringify(next)); } catch { /* ignore */ }
  }, [k]);
  return [val, set, ready];
}
