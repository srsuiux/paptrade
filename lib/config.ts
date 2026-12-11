import type { Template } from './types';

export const START = 100;          // starting futures balance
export const FEE = 0.0005;         // 0.05% taker fee per side (futures)
export const SPOT_FEE = 0.001;     // 0.1% fee on spot buys / sells
export const MMR = 0.005;          // maintenance margin

export interface FutSym {
  sym: string; name: string; dec: number; qtyDec: number;
  deribit: string; linear: boolean;   // linear = contract amount is in coins, inverse = amount is in USD
  coinbase: string; demoBase: number; color: string;
}

// Five futures markets. Only ONE is active (chart + trading) at a time.
export const FUT_SYMS: FutSym[] = [
  { sym: 'BTC',  name: 'Bitcoin',  dec: 2, qtyDec: 5, deribit: 'BTC-PERPETUAL',      linear: false, coinbase: 'BTC-USD',  demoBase: 100000, color: '#f7931a' },
  { sym: 'ETH',  name: 'Ethereum', dec: 2, qtyDec: 4, deribit: 'ETH-PERPETUAL',      linear: false, coinbase: 'ETH-USD',  demoBase: 3600,   color: '#8e9bff' },
  { sym: 'SOL',  name: 'Solana',   dec: 3, qtyDec: 2, deribit: 'SOL_USDC-PERPETUAL', linear: true,  coinbase: 'SOL-USD',  demoBase: 220,    color: '#19d3a2' },
  { sym: 'XRP',  name: 'XRP',      dec: 4, qtyDec: 1, deribit: 'XRP_USDC-PERPETUAL', linear: true,  coinbase: 'XRP-USD',  demoBase: 2.4,    color: '#9ab0c6' },
  { sym: 'DOGE', name: 'Dogecoin', dec: 5, qtyDec: 0, deribit: 'DOGE_USDC-PERPETUAL', linear: true, coinbase: 'DOGE-USD', demoBase: 0.38,   color: '#e0b84a' },
];
export const futOf = (sym: string) => FUT_SYMS.find(s => s.sym === sym) ?? FUT_SYMS[0];

export interface SpotCoin { sym: string; name: string; coinbase: string; demoBase: number; dec: number; qtyDec: number }
export const SPOT_COINS: SpotCoin[] = [
  { sym: 'BTC',  name: 'Bitcoin',   coinbase: 'BTC-USD',  demoBase: 100000, dec: 2, qtyDec: 6 },
  { sym: 'ETH',  name: 'Ethereum',  coinbase: 'ETH-USD',  demoBase: 3600,   dec: 2, qtyDec: 5 },
  { sym: 'SOL',  name: 'Solana',    coinbase: 'SOL-USD',  demoBase: 220,    dec: 2, qtyDec: 4 },
  { sym: 'XRP',  name: 'XRP',       coinbase: 'XRP-USD',  demoBase: 2.4,    dec: 4, qtyDec: 2 },
  { sym: 'DOGE', name: 'Dogecoin',  coinbase: 'DOGE-USD', demoBase: 0.38,   dec: 5, qtyDec: 1 },
  { sym: 'ADA',  name: 'Cardano',   coinbase: 'ADA-USD',  demoBase: 0.95,   dec: 4, qtyDec: 2 },
  { sym: 'LINK', name: 'Chainlink', coinbase: 'LINK-USD', demoBase: 24,     dec: 3, qtyDec: 3 },
  { sym: 'AVAX', name: 'Avalanche', coinbase: 'AVAX-USD', demoBase: 46,     dec: 3, qtyDec: 3 },
  { sym: 'LTC',  name: 'Litecoin',  coinbase: 'LTC-USD',  demoBase: 120,    dec: 2, qtyDec: 4 },
  { sym: 'DOT',  name: 'Polkadot',  coinbase: 'DOT-USD',  demoBase: 8,      dec: 3, qtyDec: 3 },
];
export const spotOf = (sym: string) => SPOT_COINS.find(s => s.sym === sym) ?? SPOT_COINS[0];

export interface Tf { k: string; sec: number; dres: string; cb: number }
export const TFS: Tf[] = [
  { k: '1m',  sec: 60,    dres: '1',   cb: 60 },
  { k: '5m',  sec: 300,   dres: '5',   cb: 300 },
  { k: '15m', sec: 900,   dres: '15',  cb: 900 },
  { k: '1h',  sec: 3600,  dres: '60',  cb: 3600 },
  { k: '6h',  sec: 21600, dres: '360', cb: 21600 },
  { k: '1D',  sec: 86400, dres: '1D',  cb: 86400 },
];

export const TEMPLATES: Template[] = [
  { name: 'Scalp',        rr: 1.5, sl: 0.30, margin: 50, lev: 25 },
  { name: 'Standard',     rr: 2,   sl: 0.50, margin: 50, lev: 25 },
  { name: 'Swing ★ best', rr: 3,   sl: 0.80, margin: 50, lev: 25, best: true },
  { name: 'Runner',       rr: 5,   sl: 1.00, margin: 50, lev: 25 },
];
export const SLS = [0.3, 0.5, 0.8, 1, 1.5];
export const RRS = [1, 1.5, 2, 3, 5];
