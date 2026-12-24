// What tends to move each market.
// Plain reference text, written by hand. It is not live information.
import type { FutSym } from './config';

const DRIVERS: Record<FutSym['cat'], string[]> = {
  Crypto: ['Overall risk appetite and US interest rates.', 'ETF and large-holder flows, regulation, exchange or protocol failures.', 'Trades all weekend, when liquidity is thinner.'],
  Futures: ['US inflation, jobs and growth data, and Federal Reserve decisions.', 'Large company earnings (for stock index contracts).', 'For bonds: rising yields mean falling prices.'],
  Metals: ['The US dollar and real interest rates.', 'Central bank buying and demand for safety (gold, silver).', 'Industrial and Chinese demand (copper, platinum, silver).'],
  Energy: ['OPEC+ decisions and supply disruptions.', 'Weekly US inventory reports.', 'Weather and storage, above all for natural gas.'],
  Forex: ['The gap in interest rates between the two currencies.', 'Inflation and jobs releases, and central bank speeches.', 'Risk mood: the yen and dollar often gain in stress.'],
  Stocks: ['Earnings, guidance and valuation.', 'News about the sector and the company.', 'The wider market and interest rates.'],
};
const SPECIFIC: Record<string, string> = {
  BTC: 'Supply is capped at 21 million and new issuance halves about every four years.',
  ETH: 'Depends on network use: fees burn some supply and staking locks some up.',
  SOL: 'Tied to activity on its network; past outages have mattered.',
  ES: 'The 500 largest US companies; a handful of big tech names carry much of the weight.',
  NQ: 'Heavy in technology, so it is sensitive to interest rates.',
  GC: 'Often rises when real yields or the dollar fall.',
  CL: 'The US crude benchmark; inventory data on Wednesdays often moves it.',
  NG: 'One of the most volatile markets here; storage data lands on Thursdays.',
  NVDA: 'Driven by demand for AI chips and data centres.',
  AAPL: 'Driven by iPhone cycles and services revenue.',
  TSLA: 'Driven by delivery numbers, margins and sentiment about its chief executive.',
};
export function driversFor(fs: FutSym): string[] {
  return [...(SPECIFIC[fs.sym] ? [SPECIFIC[fs.sym]] : []), ...DRIVERS[fs.cat]];
}
