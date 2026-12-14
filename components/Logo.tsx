/** paptrade mark: a sheet of paper with a pen on it. Drawn in the current text color. */
export default function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3h8l4 4v6" />
      <path d="M13 3v4h4" />
      <path d="M5 3v18h7" />
      <path d="M8.5 11h5M8.5 14.5h2.5" />
      <path d="M20.6 14.4l-6.5 6.5-3 .6.6-3 6.5-6.5a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2z" />
    </svg>
  );
}
