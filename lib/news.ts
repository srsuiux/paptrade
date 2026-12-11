// News pipeline: pull public feeds, keep only stories in categories that tend to move crypto, newest first.
// Categories are keyword matches on the headline, so expect the odd miss or misfile.

export const CATEGORIES = ['Macro', 'Regulation', 'ETF & big money', 'Hacks', 'Exchanges & stablecoins', 'Geopolitics', 'Big moves'] as const;
export type Category = (typeof CATEGORIES)[number];
export interface NewsItem { title: string; link: string; source: string; ts: number; category: Category; high: boolean }
export interface NewsResult { items: NewsItem[]; fetchedAt: number; failed: string[] }

const MAX_AGE = 48 * 3600e3, MAX_ITEMS = 60;
// Publishers' own feeds only, so every headline links straight to the article.
// (Aggregator redirect links such as Google News can be blocked as automated traffic.)
const SOURCES: { name: string; url: string }[] = [
  { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' },
  { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  { name: 'Decrypt', url: 'https://decrypt.co/feed' },
  { name: 'The Block', url: 'https://www.theblock.co/rss.xml' },
  { name: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { name: 'SEC', url: 'https://www.sec.gov/news/pressreleases.rss' },
  { name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/feed' },
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258' },
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362' },
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069' },
  { name: 'BBC', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
];

const CRYPTO = /\b(crypto\w*|bitcoin|btc|ethereum|ether|eth|solana|xrp|ripple|dogecoin|stablecoins?|tether|usdt|usdc|binance|coinbase|kraken|defi|tokens?|blockchain|digital assets?)\b/i;
// first match wins; `crypto` rules only count for stories that are about crypto
const RULES: { category: Category; crypto: boolean; re: RegExp }[] = [
  { category: 'Hacks', crypto: true, re: /\b(hack\w*|exploit\w*|breach\w*|stolen|drain\w*|theft|heist|rug ?pull)\b/i },
  { category: 'ETF & big money', crypto: true, re: /\b(etfs?|blackrock|fidelity|grayscale|institution\w*|treasury compan\w*|microstrategy|saylor|inflows?|outflows?)\b/i },
  { category: 'Regulation', crypto: true, re: /\b(sec|cftc|regulat\w*|lawsuit|sues?|sued|court|judge|ban(s|ned)?|bill|congress|senate|mica|charges?|settle\w*|indict\w*|sentenc\w*)\b/i },
  { category: 'Exchanges & stablecoins', crypto: true, re: /\b(exchange|binance|coinbase|kraken|bybit|okx|stablecoins?|tether|usdt|usdc|depeg\w*|delist\w*|insolven\w*|bankrupt\w*|withdrawals?|outage)\b/i },
  { category: 'Big moves', crypto: true, re: /\b(liquidat\w*|crash\w*|plunge\w*|plummet\w*|surge\w*|soar\w*|tumble\w*|rall(y|ies)|sell-?off|all-time high|whales?|record (high|low))\b/i },
  { category: 'Macro', crypto: false, re: /\b(fomc|federal reserve|fed (chair|rates?|meeting|cuts?|hikes?|holds?|officials?)|powell|interest rates?|rate (cut|hike|decision)|inflation|cpi|ppi|pce|jobs report|payrolls|unemployment|gdp|recession|treasury yields?|monetary policy)\b/i },
  { category: 'Geopolitics', crypto: false, re: /\b(tariffs?|sanctions?|war|invasion|missiles?|air ?strikes?|ceasefire|opec|oil prices?|trade deal|government shutdown|debt ceiling)\b/i },
];
const HIGH = /\b(hack\w*|exploit\w*|stolen|ban(s|ned)?|sues|charges|liquidat\w*|crash\w*|plunge\w*|plummet\w*|approv\w*|reject\w*|rate (cut|hike|decision)|fomc|cpi|bankrupt\w*|insolven\w*|depeg\w*|halt\w*|war|invasion|tariffs?|emergency)\b/i;
const NOISE = /\b(price prediction|price analysis|presale|to buy (now|today)|best (crypto|coins?)|sponsored|casino|giveaway|how to)\b/i;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITY[e.toLowerCase()] ?? m;
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  })
  .replace(/<[^>]*>/g, '').trim();
const tag = (block: string, name: string) => decode(block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '');

export function parseFeed(xml: string, source: string, now = Date.now()): NewsItem[] {
  const out: NewsItem[] = [];
  for (const [block] of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)) {
    const title = tag(block, 'title');
    const link = tag(block, 'link') || decode(block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? '');
    const ts = Date.parse(tag(block, 'pubDate') || tag(block, 'updated') || tag(block, 'published') || tag(block, 'dc:date'));
    if (!title || !/^https?:\/\//i.test(link) || !ts || now - ts > MAX_AGE || ts > now + 3600e3 || NOISE.test(title)) continue;
    const isCrypto = CRYPTO.test(title), rule = RULES.find(r => (isCrypto || !r.crypto) && r.re.test(title));
    if (rule) out.push({ title, link, source, ts, category: rule.category, high: HIGH.test(title) });
  }
  return out;
}

// Each source is asked at most once a minute (publishers block rapid repeats), and its last good
// answer stands in when a request fails.
const last = new Map<string, { at: number; items: NewsItem[] }>();

export async function fetchNews(): Promise<NewsResult> {
  const failed: string[] = [];
  const lists = await Promise.all(SOURCES.map(async s => {
    const prev = last.get(s.url);
    if (prev && Date.now() - prev.at < 60_000) return prev.items;
    try {
      const r = await fetch(s.url, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'paper-trader-news/1.0' } });
      if (!r.ok) throw new Error(String(r.status));
      const items = parseFeed(await r.text(), s.name);
      last.set(s.url, { at: Date.now(), items });
      return items;
    } catch { failed.push(s.name); return prev?.items ?? []; }
  }));
  // some publishers have several feeds: name each unreachable one once
  const down = [...new Set(failed)];
  const seen = new Set<string>();
  const items = lists.flat().sort((a, b) => b.ts - a.ts).filter(n => {
    const key = n.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
    return seen.has(key) ? false : (seen.add(key), true);
  });
  // at most 12 per category, so one busy topic does not push the others out
  const count: Record<string, number> = {};
  return { items: items.filter(n => (count[n.category] = (count[n.category] ?? 0) + 1) <= 12).slice(0, MAX_ITEMS), fetchedAt: Date.now(), failed: down };
}
