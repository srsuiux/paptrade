import type { Template } from './types';

export const START = 100;          // starting futures balance
export const FEE = 0.0005;         // 0.05% taker fee per side (futures)
export const SPOT_FEE = 0.001;     // 0.1% fee on spot buys / sells
export const MMR = 0.005;          // maintenance margin

export interface FutSym {
  sym: string; name: string; dec: number; qtyDec: number;
  deribit: string; linear: boolean;   // linear = contract amount is in coins, inverse = amount is in USD
  coinbase: string; demoBase: number; color: string;
  cat: Category; yahoo?: string; custom?: boolean;     // non-crypto markets come from Yahoo Finance (delayed), crypto from Deribit / Coinbase
}
export type Category = 'Crypto' | 'Futures' | 'Metals' | 'Energy' | 'Forex' | 'Stocks';
export const CATEGORIES: Category[] = ['Crypto', 'Futures', 'Metals', 'Energy', 'Forex', 'Stocks'];

// Markets on the watchlist. One is on the chart at a time; trades can be open on any number of them.
export const FUT_SYMS: FutSym[] = [
  { sym: 'BTC',  name: 'Bitcoin',  dec: 2, qtyDec: 5, deribit: 'BTC-PERPETUAL',      linear: false, coinbase: 'BTC-USD',  demoBase: 100000, color: '#f7931a', cat: 'Crypto' },
  { sym: 'ETH',  name: 'Ethereum', dec: 2, qtyDec: 4, deribit: 'ETH-PERPETUAL',      linear: false, coinbase: 'ETH-USD',  demoBase: 3600,   color: '#8e9bff', cat: 'Crypto' },
  { sym: 'SOL',  name: 'Solana',   dec: 3, qtyDec: 2, deribit: 'SOL_USDC-PERPETUAL', linear: true,  coinbase: 'SOL-USD',  demoBase: 220,    color: '#19d3a2', cat: 'Crypto' },
  { sym: 'XRP',  name: 'XRP',      dec: 4, qtyDec: 1, deribit: 'XRP_USDC-PERPETUAL', linear: true,  coinbase: 'XRP-USD',  demoBase: 2.4,    color: '#9ab0c6', cat: 'Crypto' },
  { sym: 'DOGE', name: 'Dogecoin', dec: 5, qtyDec: 0, deribit: 'DOGE_USDC-PERPETUAL', linear: true, coinbase: 'DOGE-USD', demoBase: 0.38,   color: '#e0b84a', cat: 'Crypto' },
  { sym: 'ES', name: 'S&P 500 E-mini', dec: 2, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 7100, color: '#4f8cff', cat: 'Futures', yahoo: 'ES=F' },
  { sym: 'NQ', name: 'Nasdaq 100 E-mini', dec: 2, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 26400, color: '#4f8cff', cat: 'Futures', yahoo: 'NQ=F' },
  { sym: 'YM', name: 'Dow Jones E-mini', dec: 0, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 49000, color: '#4f8cff', cat: 'Futures', yahoo: 'YM=F' },
  { sym: 'RTY', name: 'Russell 2000 E-mini', dec: 1, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 2650, color: '#4f8cff', cat: 'Futures', yahoo: 'RTY=F' },
  { sym: 'ZN', name: '10-Year T-Note', dec: 3, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 106.6, color: '#4f8cff', cat: 'Futures', yahoo: 'ZN=F' },
  { sym: 'ZB', name: '30-Year T-Bond', dec: 3, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 107.6, color: '#4f8cff', cat: 'Futures', yahoo: 'ZB=F' },
  { sym: '6E', name: 'Euro FX', dec: 4, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 1.0827, color: '#4f8cff', cat: 'Futures', yahoo: '6E=F' },
  { sym: '6J', name: 'Japanese Yen', dec: 6, qtyDec: 0, deribit: '', linear: true, coinbase: '', demoBase: 0.00624, color: '#4f8cff', cat: 'Futures', yahoo: '6J=F' },
  { sym: '6B', name: 'British Pound', dec: 4, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 1.2919, color: '#4f8cff', cat: 'Futures', yahoo: '6B=F' },
  { sym: 'ZC', name: 'Corn', dec: 2, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 444, color: '#4f8cff', cat: 'Futures', yahoo: 'ZC=F' },
  { sym: 'GC', name: 'Gold', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 3757, color: '#e0b84a', cat: 'Metals', yahoo: 'GC=F' },
  { sym: 'SI', name: 'Silver', dec: 3, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 44, color: '#9ab0c6', cat: 'Metals', yahoo: 'SI=F' },
  { sym: 'HG', name: 'Copper', dec: 4, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 5.49, color: '#d98a5b', cat: 'Metals', yahoo: 'HG=F' },
  { sym: 'PL', name: 'Platinum', dec: 1, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 1292, color: '#b8c4d0', cat: 'Metals', yahoo: 'PL=F' },
  { sym: 'CL', name: 'WTI Crude Oil', dec: 2, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 77.6, color: '#8d8d8d', cat: 'Energy', yahoo: 'CL=F' },
  { sym: 'BZ', name: 'Brent Crude Oil', dec: 2, qtyDec: 2, deribit: '', linear: true, coinbase: '', demoBase: 83.5, color: '#8d8d8d', cat: 'Energy', yahoo: 'BZ=F' },
  { sym: 'NG', name: 'Natural Gas', dec: 3, qtyDec: 1, deribit: '', linear: true, coinbase: '', demoBase: 3.88, color: '#5bb5e0', cat: 'Energy', yahoo: 'NG=F' },
  { sym: 'EURUSD', name: 'Euro / US Dollar', dec: 5, qtyDec: 0, deribit: '', linear: true, coinbase: '', demoBase: 1.0786, color: '#19d3a2', cat: 'Forex', yahoo: 'EURUSD=X' },
  { sym: 'GBPUSD', name: 'Pound / US Dollar', dec: 5, qtyDec: 0, deribit: '', linear: true, coinbase: '', demoBase: 1.2915, color: '#19d3a2', cat: 'Forex', yahoo: 'GBPUSD=X' },
  { sym: 'USDJPY', name: 'US Dollar / Yen', dec: 3, qtyDec: 0, deribit: '', linear: true, coinbase: '', demoBase: 161.4, color: '#19d3a2', cat: 'Forex', yahoo: 'USDJPY=X' },
  { sym: 'AUDUSD', name: 'Aussie / US Dollar', dec: 5, qtyDec: 0, deribit: '', linear: true, coinbase: '', demoBase: 0.6528, color: '#19d3a2', cat: 'Forex', yahoo: 'AUDUSD=X' },
  { sym: 'AAPL', name: 'Apple', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 338.6, color: '#c0c7d0', cat: 'Stocks', yahoo: 'AAPL' },
  { sym: 'NVDA', name: 'Nvidia', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 127.5, color: '#76b900', cat: 'Stocks', yahoo: 'NVDA' },
  { sym: 'TSLA', name: 'Tesla', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 349, color: '#e5484d', cat: 'Stocks', yahoo: 'TSLA' },
  { sym: 'MSFT', name: 'Microsoft', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 439.9, color: '#4f8cff', cat: 'Stocks', yahoo: 'MSFT' },
  { sym: 'AMZN', name: 'Amazon', dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: 252.4, color: '#f7931a', cat: 'Stocks', yahoo: 'AMZN' },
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

// dres / cb are what Deribit and Coinbase are asked for; when shorter than sec, candles are combined
export interface Tf { k: string; sec: number; dres: string; cb: number }
export const TFS: Tf[] = [
  { k: '1m',  sec: 60,    dres: '1',   cb: 60 },
  { k: '3m',  sec: 180,   dres: '3',   cb: 60 },
  { k: '5m',  sec: 300,   dres: '5',   cb: 300 },
  { k: '15m', sec: 900,   dres: '15',  cb: 900 },
  { k: '30m', sec: 1800,  dres: '30',  cb: 900 },
  { k: '1h',  sec: 3600,  dres: '60',  cb: 3600 },
  { k: '4h',  sec: 14400, dres: '60',  cb: 3600 },   // no 4h at either exchange: built from 1h
  { k: '6h',  sec: 21600, dres: '360', cb: 21600 },
  { k: '1D',  sec: 86400, dres: '1D',  cb: 86400 },
];
export const DAY_TF = TFS[TFS.length - 1];

export const TEMPLATES: Template[] = [
  { name: 'Scalp',        rr: 1.5, sl: 0.30, margin: 50, lev: 25 },
  { name: 'Standard',     rr: 2,   sl: 0.50, margin: 50, lev: 25 },
  { name: 'Swing ★ best', rr: 3,   sl: 0.80, margin: 50, lev: 25, best: true },
  { name: 'Runner',       rr: 5,   sl: 1.00, margin: 50, lev: 25 },
];
export const SLS = [0.3, 0.5, 0.8, 1, 1.5];
export const RRS = [1, 1.5, 2, 3, 5];
