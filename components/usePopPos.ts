import { useEffect, useState, type CSSProperties, type RefObject } from 'react';

/** The toolbar scrolls sideways and would clip a popover, so popovers are fixed and placed beside their icon (to its right, bottom edges aligned) when opened. */
export function usePopPos(box: RefObject<HTMLElement | null>, open: unknown): CSSProperties {
  const [pos, setPos] = useState<CSSProperties>({});
  useEffect(() => {
    if (!open || !box.current) return;
    const place = () => { const r = box.current!.getBoundingClientRect(); setPos({ position: 'fixed', left: r.right + 10, bottom: Math.max(8, window.innerHeight - r.bottom), top: 'auto', right: 'auto' }); };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, box]);
  return pos;
}
