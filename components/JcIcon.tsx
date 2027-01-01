// The drawing bar's icons on /jc. Common ones come from lucide; the chart shapes, which lucide has none of,
// are drawn to match: 24px grid, one thin stroke, round ends, open circles where a shape has handles.
import { Brush, Camera, Eye, EyeOff, LockKeyhole, Magnet, MousePointer2, Redo2, Ruler, Square, Trash2, Type, Undo2, type LucideIcon } from 'lucide-react';
import BellIcon from './BellIcon';

const LUCIDE: Record<string, LucideIcon> = {
  cursor: MousePointer2, rect: Square, brush: Brush, text: Type, measure: Ruler, magnet: Magnet, stay: LockKeyhole,
  eye: Eye, eyeoff: EyeOff, undo: Undo2, redo: Redo2, trash: Trash2, camera: Camera,
};
const dot = (x: number, y: number) => <circle cx={x} cy={y} r="2" />;
const SHAPES: Record<string, React.ReactNode> = {
  trend: <><path d="M6.4 17.6 17.6 6.4" />{dot(5, 19)}{dot(19, 5)}</>,
  ray: <><path d="M6.4 17.6 21 3" />{dot(5, 19)}{dot(13, 11)}</>,
  arrow: <path d="M5 19 19 5M10 5h9v9" />,
  hline: <><path d="M2 12h8M14 12h8" />{dot(12, 12)}</>,
  vline: <><path d="M12 2v8M12 14v8" />{dot(12, 12)}</>,
  channel: <><path d="M3 15 15 3M9 21 21 9" /><path d="M6 18 18 6" strokeDasharray="2 3" /></>,
  fib: <><path d="M3 4h18M3 9h18M3 15h18M3 20h18" /><path d="M6 18 18 6" strokeDasharray="2 3" /></>,
};
/** A trade box: target on top for a long, underneath for a short. */
const box = (long: boolean) => <>
  <rect x="4" y={long ? 3 : 12} width="16" height="9" rx="1.5" fill="var(--up)" fillOpacity=".3" stroke="var(--up)" />
  <rect x="4" y={long ? 12 : 3} width="16" height="9" rx="1.5" fill="var(--dn)" fillOpacity=".3" stroke="var(--dn)" />
  <path d={long ? 'm9 9 3-3 3 3' : 'm9 15 3 3 3-3'} />
</>;

export default function JcIcon({ n }: { n: string }) {
  if (n === 'alert') return <BellIcon size={19} plus />;
  const L = LUCIDE[n];
  if (L) return <L size={19} strokeWidth={1.6} />;
  return (
    <svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {n === 'longpos' ? box(true) : n === 'shortpos' ? box(false) : SHAPES[n]}
    </svg>
  );
}
