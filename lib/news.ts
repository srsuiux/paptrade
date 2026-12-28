// News pipeline: pull public feeds, keep only stories in categories that tend to move crypto, newest first.
// Categories are keyword matches on the headline, so expect the odd miss or misfile.

export const CATEGORIES = ['Macro', 'Regulation', 'ETF & big money', 'Hacks', 'Exchanges & stablecoins', 'Geopolitics', 'Big moves'] as const;
export type Category = (typeof CATEGORIES)[number];
/** The News page covers every market the app trades, not only crypto. */
export const MARKET_CATEGORIES = ['Economy & central banks', 'Stocks & earnings', 'Crypto', 'Energy & metals', 'Currencies & bonds', 'Geopolitics & trade', 'Regulation'] as const;
export type MarketCategory = (typeof MARKET_CATEGORIES)[number];
export type Scope = 'crypto' | 'markets';
export interface NewsItem<C = Category> { title: string; link: string; source: string; ts: number; category: C; high: boolean }
export interface NewsResult<C = Category> { items: NewsItem<C>[]; fetchedAt: number; failed: string[] }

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

const MARKET_SOURCES: typeof SOURCES = [
  ...SOURCES,
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839135' },
  { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19836768' },
  { name: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { name: 'OilPrice', url: 'https://oilprice.com/rss/main' },
  { name: 'FXStreet', url: 'https://www.fxstreet.com/rss/news' },
  { name: 'ECB', url: 'https://www.ecb.europa.eu/rss/press.html' },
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
// first match wins. A story that matches none of these is not about the markets, and is left out.
const MARKET_RULES: { category: MarketCategory; re: RegExp }[] = [
  { category: 'Crypto', re: CRYPTO },
  { category: 'Economy & central banks', re: /\b(fomc|federal reserve|fed|ecb|bank of (england|japan)|boj|boe|central banks?|powell|lagarde|interest rates?|rate (cuts?|hikes?|decision)|inflation|cpi|ppi|pce|jobs report|jobless|payrolls|unemployment|gdp|recession|econom(y|ic)|retail sales|consumer (confidence|spending)|pmi)\b/i },
  { category: 'Geopolitics & trade', re: /\b(tariffs?|sanctions?|war|invasion|missiles?|air ?strikes?|ceasefire|trade (deal|war|talks)|government shutdown|debt ceiling|export (ban|controls?))\b/i },
  { category: 'Energy & metals', re: /\b(oil|crude|brent|wti|opec|natural gas|lng|gold|silver|copper|platinum|commodit(y|ies)|corn|wheat)\b/i },
  { category: 'Currencies & bonds', re: /\b(dollar|euro|yen|sterling|forex|eur\/usd|usd\/jpy|gbp\/usd|aud\/usd|currenc(y|ies)|treasur(y|ies)|bond(s| market)?|yields?)\b/i },
  { category: 'Regulation', re: /\b(sec|cftc|doj|ftc|antitrust|regulat\w*|lawsuit|court ruling|indict\w*)\b/i },
  { category: 'Stocks & earnings', re: /\b(stocks?|shares?|earnings|revenue|profit|guidance|ipo|merger|acquisition|buyback|dividend|layoffs?|s&p ?500|nasdaq|dow( jones)?|wall street|futures|markets? (rally|fall|drop|rise|slide)|apple|nvidia|tesla|microsoft|amazon|alphabet|google|meta|chipmakers?|semiconductors?)\b/i },
];
// money stories about one person's finances, and lifestyle pieces, do not move a market
const OFF_TOPIC = /\b(my (husband|wife|mother|father|parents|son|daughter|kids?)|i['’]m \d\d|should i\b|retire(ment|es?)?|social security|mortgage|credit cards?|student loans?|savings account|best (stocks|etfs|deals|places)|horoscope|recipe|movie|celebrity)\b/i;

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

export function parseFeed<C extends string = Category>(xml: string, source: string, now = Date.now(), scope: Scope = 'crypto'): NewsItem<C>[] {
  const out: NewsItem<C>[] = [];
  for (const [block] of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)) {
    const title = tag(block, 'title');
    const link = tag(block, 'link') || decode(block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? '');
    const ts = Date.parse(tag(block, 'pubDate') || tag(block, 'updated') || tag(block, 'published') || tag(block, 'dc:date'));
    if (!title || !/^https?:\/\//i.test(link) || !ts || now - ts > MAX_AGE || ts > now + 3600e3 || NOISE.test(title)) continue;
    const isCrypto = CRYPTO.test(title);
    const rule = scope === 'crypto' ? RULES.find(r => (isCrypto || !r.crypto) && r.re.test(title))
      : OFF_TOPIC.test(title) ? undefined : MARKET_RULES.find(r => r.re.test(title));
    if (rule) out.push({ title, link, source, ts, category: rule.category as C, high: HIGH.test(title) });
  }
  return out;
}

// Each source is asked at most once a minute (publishers block rapid repeats), and its last good
// answer stands in when a request fails.
const last = new Map<string, { at: number; items: NewsItem<string>[] }>();

export async function fetchNews<C extends string = Category>(scope: Scope = 'crypto'): Promise<NewsResult<C>> {
  const perCategory = scope === 'crypto' ? 12 : 16, most = scope === 'crypto' ? MAX_ITEMS : 90;
  const failed: string[] = [];
  const lists = await Promise.all((scope === 'crypto' ? SOURCES : MARKET_SOURCES).map(async s => {
    const key = scope + s.url, prev = last.get(key) as { at: number; items: NewsItem<C>[] } | undefined;
    if (prev && Date.now() - prev.at < 60_000) return prev.items;
    try {
      const r = await fetch(s.url, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'paper-trader-news/1.0' } });
      if (!r.ok) throw new Error(String(r.status));
      const items = parseFeed<C>(await r.text(), s.name, Date.now(), scope);
      last.set(key, { at: Date.now(), items });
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
  return { items: items.filter(n => (count[n.category] = (count[n.category] ?? 0) + 1) <= perCategory).slice(0, most), fetchedAt: Date.now(), failed: down };
}
