/** A small line of today's prices. Blank when the source gives no series. */
export default function Spark({ values, prev, up }: { values?: number[]; prev?: number; up: boolean }) {
  if (!values || values.length < 2) return <span className="spark" />;
  const all = prev ? [...values, prev] : values, lo = Math.min(...all), hi = Math.max(...all);
  const y = (v: number) => 2 + (1 - (v - lo) / (hi - lo || 1)) * 28;
  return (
    <svg className={'spark ' + (up ? 'up' : 'dn')} viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      {prev && <line x1="0" x2="100" y1={y(prev)} y2={y(prev)} className="base" vectorEffect="non-scaling-stroke" />}
      <polyline points={values.map((v, i) => `${(i / (values.length - 1)) * 100},${y(v).toFixed(1)}`).join(' ')} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
