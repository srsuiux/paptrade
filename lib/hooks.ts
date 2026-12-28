'use client';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { MarketFeed } from './market';
import type { AccountStore } from './store';
import type { DrawStore } from './drawStore';

export interface Services { store: AccountStore; feed: MarketFeed; draw: DrawStore }
export const ServicesCtx = createContext<Services | null>(null);
export const useServices = () => { const s = useContext(ServicesCtx); if (!s) throw new Error('services missing'); return s; };

export const useAccount = (store: AccountStore) => useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
/** Re-renders at most ~4x/second while prices stream in. Read feed.mkt / feed.candles after calling it. */
export const useFeed = (feed: MarketFeed) => useSyncExternalStore(feed.subscribe, feed.getVersion, () => 0);
export const useDraw = (draw: DrawStore) => { useSyncExternalStore(draw.subscribe, draw.getVersion, () => 0); return draw; };
