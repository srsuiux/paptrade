export type Side = 'long' | 'short';

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }

export interface Position {
  id: number; sym: string; side: Side; lev: number; entry: number; size: number; margin: number;
  liq: number; tp: number | null; sl: number | null; fee: number; ts: number;
  tpPct?: number;    // share of the trade the take profit closes; missing means all of it
  booked?: number;   // net result already banked by partial closes
}

export interface Closed {
  id: number; sym: string; side: Side; lev: number; size: number; entry: number; exit: number;
  net: number; reason: string; ts: number; openTs?: number;
  of?: number;      // a partial close: the trade it was taken from
  total?: number;   // the last part of a trade closed in parts: the net result of the whole trade
}

// Holding, SpotOrder and Transfer belong to the removed Investment feature. Saved accounts still carry them.
export interface Holding { qty: number; cost: number } // cost = total USD paid (incl. fees) for qty

export interface SpotOrder { id: number; sym: string; side: 'buy' | 'sell'; qty: number; price: number; usd: number; fee: number; pnl?: number; ts: number }

export interface Transfer { id: number; dir: 'toInvest' | 'toFutures'; amount: number; ts: number }

export type LogCat = 'trade' | 'order' | 'money' | 'alert' | 'system';
export interface LogEntry { id: number; ts: number; cat: LogCat; text: string; details?: string; sym?: string }

/** A yes/no call that the price ends above a target. It pays stake × 100 ÷ cents if right, nothing if wrong. */
export interface Prediction {
  id: number; sym: string; target: number; side: 'yes' | 'no';
  cents: number; stake: number; opened: number; ends: number;
  price?: number;   // the market price when the entry was made
  sim?: { base: number; sig: number };   // made while the market was closed: settles on the simulated price (lib/simPrice)
  // set when it settles; `void` means no price could be found for the end time, so the stake went back
  result?: 'win' | 'loss' | 'push' | 'void'; final?: number; pnl?: number;
}

export interface Account {
  predictions?: Prediction[];   // newest first; accounts saved before predictions have none
  wallet: number;               // futures wallet (realised balance)
  positions: Position[];
  history: Closed[];
  nextId: number;
  trades: number;
  wins: number;
  deposits: number;             // total paper money added on top of the $100 start
  invest: number;               // unused: was the Investment cash balance
  holdings: Record<string, Holding>;
  orders: SpotOrder[];
  transfers: Transfer[];
  log: LogEntry[];              // every trade action, newest first
}

export interface Tick {
  price: number; size?: number; ts?: number;
  mark?: number | null; index?: number | null; funding?: number | null; oi?: number | null;
  high24?: number | null; low24?: number | null; chg24?: number | null;
}

export interface Mkt {
  price: number | null; mark: number | null; index: number | null; funding: number | null;
  oi: number | null; high24: number | null; low24: number | null; chg24: number | null;
}

export type Mode = 'connecting' | 'live' | 'demo';

export interface TpSl { mode: 'off' | 'auto' | 'manual'; sl: number; rr: number; manualTp: string; manualSl: string }

export interface Template { name: string; rr: number; sl: number; margin: number; lev: number; best?: boolean }
