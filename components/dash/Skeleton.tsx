'use client';
// Placeholders shaped like the screen that is coming, in the theme's own colours, so nothing jumps when it arrives.
import { usePathname } from 'next/navigation';

export const Bone = ({ w = '100%', h = 14, r = 8 }: { w?: number | string; h?: number | string; r?: number }) =>
  <i className="sk" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Rows of a market list: icon, name, price, change. */
export const RowBones = ({ n }: { n: number }) => <div className="skrows">{times(n).map(i => (
  <div key={i}><Bone w={36} h={36} r={18} /><span><Bone w={120} /><Bone w={48} h={10} /></span><Bone w={90} /><Bone w={64} /></div>
))}</div>;

export const CardBones = ({ n }: { n: number }) => <div className="mvgrid">{times(n).map(i => (
  <div key={i} className="mvcard"><Bone w={140} h={36} /><Bone h={44} /><Bone w="60%" /></div>
))}</div>;

function HomeBones() {
  return (
    <div className="dbody">
      <main className="dashmain">
        <Bone w={240} h={44} /><Bone w={160} />
        <Bone h={230} r={18} />
        <RowBones n={2} />
        <div className="tiles">{times(3).map(i => <Bone key={i} h={104} r={18} />)}</div>
        <RowBones n={4} />
      </main>
      <aside className="drail">{times(3).map(i => <Bone key={i} h={44} r={22} />)}<Bone h={190} r={18} /><Bone h={190} r={18} /></aside>
    </div>
  );
}
const PanelBones = () => <main className="dashmain page"><Bone w={260} h={28} /><div className="mvgrid">{times(3).map(i => <Bone key={i} h={220} r={18} />)}</div><Bone h={160} r={18} /></main>;
const ListBones = () => <main className="dashmain page"><Bone w={360} h={34} r={17} /><RowBones n={8} /></main>;

/** The trading screen: toolbar, candles, and the watchlist beside them. */
export function ChartBones() {
  return (
    <div className="skchart" role="status" aria-label="Loading the chart">
      <div className="skbar">{[60, 180, 70, 90, 80, 100].map((w, i) => <Bone key={i} w={w} h={24} />)}</div>
      <div className="skstage">{times(48).map(i => {   // a drifting run of candles, the same every time
        const mid = 62 - i * 0.6 + 10 * Math.sin(i / 5) + 3 * Math.sin(i * 1.9), size = 5 + Math.abs(Math.sin(i * 2.7)) * 12;
        return <span key={i} style={{ top: `${mid - size / 2}%`, height: `${size}%` }}><Bone h="100%" r={2} /></span>;
      })}</div>
      <aside><Bone w={110} h={18} /><RowBones n={6} /><Bone h={120} r={14} /></aside>
    </div>
  );
}

/** The body of the page at this address. */
export default function RouteSkeleton() {
  const path = usePathname();
  if (path.startsWith('/practice-trade/')) return <ChartBones />;
  return (
    <div className="skpage" role="status" aria-label="Loading">
      {path === '/practice-trade' ? <HomeBones />
        : path === '/watchlist' || path === '/trades' || path === '/news' ? <ListBones />
          : path === '/movers' ? <main className="dashmain page"><Bone w={160} h={22} /><CardBones n={8} /></main>
            : <PanelBones />}
    </div>
  );
}
