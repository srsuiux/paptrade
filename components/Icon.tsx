const P: Record<string, string> = {
  cursor: 'M5 3l12 8-5 1.5L9 18z',
  sidebar: 'M3 5h18v14H3zM15 5v14',
  trend: 'M4 19L20 5M4 19m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M20 5m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  ray: 'M4 19L22 4M4 19m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  arrow: 'M4 20L19 5M19 5h-7M19 5v7',
  hline: 'M3 12h18M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  vline: 'M12 3v18M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  channel: 'M4 14L16 4M8 21L20 11M4 14L8 21M16 4L20 11',
  fib: 'M4 5h16M4 10h16M4 14h16M4 19h16',
  rect: 'M5 6h14v12H5z',
  brush: 'M4 20c4-1 5-4 7-7l6-6 2 2-6 6c-3 2-6 3-9 5z',
  text: 'M6 6h12M12 6v13M9 19h6',
  longpos: 'M5 4h14v8H5zM5 12h14v8H5z',
  shortpos: 'M5 4h14v8H5zM5 12h14v8H5z',
  measure: 'M3 17L17 3l4 4L7 21zM8 12l2 2M11 9l2 2M14 6l2 2',
  alert: 'M12 4a5 5 0 0 0-5 5v4l-2 3h14l-2-3V9a5 5 0 0 0-5-5zM10 19a2 2 0 0 0 4 0',
  magnet: 'M6 4v9a6 6 0 0 0 12 0V4h-4v9a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeoff: 'M3 3l18 18M10 6a9 9 0 0 1 2-.2c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6 7.5A17 17 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4-1',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  unlock: 'M7 11V8a5 5 0 0 1 9.5-2M5 11h14v10H5z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  stay: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
  front: 'M8 8h12v12H8zM4 4h12v4',
  notes: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 11.5m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
};
export default function Icon({ n, size = 18 }: { n: string; size?: number }) {
  const long = n === 'longpos', short = n === 'shortpos';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {(long || short) && <><rect x="5" y="4" width="14" height="8" fill={long ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)'} stroke="none" /><rect x="5" y="12" width="14" height="8" fill={long ? 'rgba(239,83,80,.45)' : 'rgba(38,166,154,.45)'} stroke="none" /></>}
      <path d={P[n] ?? ''} />
    </svg>
  );
}
