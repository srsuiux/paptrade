// Course 1, "What is trading?": a beginner course of short, interactive lessons.
// Education only: it explains how markets and trades work; it does not tell anyone what to buy or sell.

export interface Candle { o: number; h: number; l: number; c: number; label?: string }
export type Visual =
  | { kind: 'book'; asks: number[]; bids: number[]; mark?: 'spread' | 'ask' | 'bid' }
  | { kind: 'candles'; data: Candle[]; anatomy?: boolean; axis?: boolean }
  | { kind: 'flow'; items: string[] }
  | { kind: 'cards'; items: { title: string; text: string; tone: 'win' | 'loss' | 'neu' }[] }
  | { kind: 'live'; secs: number }
  | { kind: 'bigline'; dir: 'up' | 'down' | 'noise' }
  | { kind: 'contract'; yes: number };

interface Base { visual?: Visual }
export type Step =
  | (Base & { type: 'info'; title: string; body: string[]; bullets?: string[] })
  | (Base & { type: 'mc'; prompt: string; options: string[]; answer: number; explain: string })
  | (Base & { type: 'tf'; prompt: string; answer: boolean; explain: string })
  | (Base & { type: 'match'; prompt: string; pairs: [string, string][]; explain: string })
  | (Base & { type: 'order'; prompt: string; items: string[]; explain: string })           // items are listed in the right order; the player sees them shuffled
  | (Base & { type: 'pnl'; prompt: string; side: 'long' | 'short'; entry: number; size: number; min: number; max: number; step: number; target: number; explain: string })
  | (Base & { type: 'risk'; prompt: string; account: number; target: number; explain: string })
  | (Base & { type: 'live'; make: (price: number) => { prompt: string; options: string[]; answer: number; explain: string } })
  | (Base & { type: 'livedir'; secs: number; prompt: string; explain: string });

export interface CLesson { id: string; title: string; sub: string; mins: number; steps: Step[] }
export interface Course { id: string; title: string; level: string; blurb: string; lessons: CLesson[] }

const usd = (v: number, d = 2) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export const COURSE: Course = {
  id: 'c1', title: 'What is trading?', level: 'Beginner',
  blurb: 'Markets, prices, charts, long and short, risk, and the contracts used in this game. Start here.',
  lessons: [
    /* ---------------- 1 ---------------- */
    {
      id: 'c1-1', title: 'Markets and prices', sub: 'Where a price comes from', mins: 4,
      steps: [
        { type: 'info', title: 'Trading is buying and selling', body: [
          'Trading means buying something and later selling it, or selling first and buying back later, hoping the price moves your way.',
          'People trade company shares, currencies, gold, oil, and crypto like Bitcoin (BTC) and Ether (ETH). In this course we use BTC and ETH.'],
          visual: { kind: 'cards', items: [
            { title: 'Buy low', text: 'Buy at $100', tone: 'neu' },
            { title: 'Sell high', text: 'Sell at $110', tone: 'win' },
            { title: 'Result', text: '+$10 profit', tone: 'win' }] } },
        { type: 'info', title: 'A market is buyers meeting sellers', body: [
          'Buyers post how much they would pay: these are bids. Sellers post how much they want: these are asks.',
          'When a buyer and a seller agree, a trade happens. The price you see on a chart is simply the price of the latest trade.'],
          visual: { kind: 'book', asks: [100_030, 100_020, 100_010], bids: [99_990, 99_980, 99_970] } },
        { type: 'mc', prompt: 'What sets the price of Bitcoin you see right now?', options: [
          'The government decides it each morning', 'The latest price a buyer and a seller agreed on', 'The company that makes Bitcoin', 'It is fixed and never changes'],
          answer: 1, explain: 'Prices come from trades. Each trade is a buyer and a seller agreeing, and the last one is the price you see.' },
        { type: 'info', title: 'The spread', body: [
          'The best bid (highest buyer) and the best ask (lowest seller) are usually a little apart. That gap is the spread.',
          'Buy right now and you pay the best ask. Sell right now and you get the best bid. A busy market like BTC has a tiny spread.'],
          visual: { kind: 'book', asks: [100_030, 100_020, 100_010], bids: [99_990, 99_980, 99_970], mark: 'spread' } },
        { type: 'mc', prompt: 'You want to buy straight away. Which price do you pay?', options: ['$99,990', '$100,000', '$100,010', '$100,030'],
          answer: 2, explain: 'Buying straight away takes the cheapest seller: the best ask, $100,010.', visual: { kind: 'book', asks: [100_030, 100_020, 100_010], bids: [99_990, 99_980, 99_970] } },
        { type: 'tf', prompt: 'Every trade has someone on the other side.', answer: true,
          explain: 'True. You can only buy if someone sells to you, and only sell if someone buys from you.' },
        { type: 'match', prompt: 'Match each word to its meaning.', pairs: [
          ['Bid', 'What a buyer will pay'], ['Ask', 'What a seller wants'], ['Spread', 'Gap between bid and ask'], ['Trade', 'A buyer and seller agree']],
          explain: 'Bids and asks wait in the market; a trade happens when they meet.' },
        { type: 'live', make: p => {
          const cost = p * 0.001, opts = [cost, cost * 10, cost / 10, p];
          return { prompt: `BTC-PERP is trading at ${usd(p)} right now. Roughly how much does 0.001 BTC cost?`, options: opts.map(v => usd(v)), answer: 0,
            explain: `You do not need a whole bitcoin. 0.001 BTC costs price × 0.001 = ${usd(cost)}.` };
        } },
        { type: 'info', title: 'Recap', body: ['Nice work. You now know where a price comes from.'], bullets: [
          'A market is buyers (bids) and sellers (asks).', 'A trade happens when they agree; the price is the last trade.',
          'Buying now pays the ask, selling now gets the bid; the gap is the spread.', 'You can trade a small slice, like 0.001 BTC.'] },
      ],
    },
    /* ---------------- 2 ---------------- */
    {
      id: 'c1-2', title: 'Why prices move', sub: 'Supply, demand and noise', mins: 4,
      steps: [
        { type: 'info', title: 'Supply and demand', body: [
          'If more people want to buy than sell, buyers have to offer more to get filled, so the price rises.',
          'If more people want to sell than buy, sellers have to accept less, so the price falls.'],
          visual: { kind: 'cards', items: [
            { title: 'More buyers', text: 'Price goes up', tone: 'win' },
            { title: 'Balanced', text: 'Price drifts', tone: 'neu' },
            { title: 'More sellers', text: 'Price goes down', tone: 'loss' }] } },
        { type: 'mc', prompt: 'Many people suddenly want to buy BTC and few want to sell. What usually happens?', options: [
          'The price rises', 'The price falls', 'Nothing: prices are fixed', 'The market closes'], answer: 0,
          explain: 'Eager buyers bid higher to get filled, which pushes the price up.' },
        { type: 'info', title: 'What changes people’s minds', body: [
          'News, economic data, big holders buying or selling, and plain fear or greed all change how many buyers and sellers there are.',
          'Crypto trades all day, every day, so prices react within seconds.'] },
        { type: 'tf', prompt: 'Good news always makes the price go up.', answer: false,
          explain: 'False. If traders already expected the news, it may be “priced in”. Markets move on surprises, and sometimes do the opposite of what you would guess.' },
        { type: 'info', title: 'Trend and noise', body: [
          'Over seconds, prices wiggle up and down almost at random: that is noise.',
          'Over hours or days there may be a direction: a trend. Short calls in this game are mostly noise, so treat them as practice, not prediction.'],
          visual: { kind: 'bigline', dir: 'noise' } },
        { type: 'livedir', secs: 60, prompt: 'Look at the live BTC-PERP chart. Is the price higher or lower than 60 seconds ago?',
          explain: 'Compare the right end of the line with the left end. Reading direction quickly is the first chart skill.' },
        { type: 'mc', prompt: 'Over the next 15 seconds, BTC’s moves are mostly…', options: [
          'Random noise that is hard to predict', 'Guaranteed to follow the news', 'Always up', 'Set by the exchange'], answer: 0,
          explain: 'Very short moves are mostly noise. That is why the game focuses on learning, not on being right every time.' },
        { type: 'order', prompt: 'Put this chain of events in order.', items: [
          'Surprising news comes out', 'Traders decide to buy', 'Buy orders outnumber sell orders', 'The price rises'],
          explain: 'News changes minds, minds change orders, orders move the price.' },
        { type: 'info', title: 'Recap', body: ['Prices move because the balance of buyers and sellers changes.'], bullets: [
          'More buyers → up. More sellers → down.', 'News matters most when it is a surprise.', 'Seconds are mostly noise; trends show over longer times.'] },
      ],
    },
    /* ---------------- 3 ---------------- */
    {
      id: 'c1-3', title: 'Reading a chart', sub: 'Lines, candles and timeframes', mins: 5,
      steps: [
        { type: 'info', title: 'The line chart', body: [
          'A chart shows price over time. Time runs left to right; price runs bottom to top.',
          'If the line ends higher than it started, the price went up over that time.'],
          visual: { kind: 'bigline', dir: 'up' } },
        { type: 'info', title: 'Candles hold four prices', body: [
          'A candle shows one slice of time, like one minute or one hour, with four prices: Open (first), High (highest), Low (lowest), Close (last).',
          'The thick part is the body, from open to close. The thin lines are wicks, reaching the high and the low.'],
          visual: { kind: 'candles', data: [{ o: 100, h: 108, l: 97, c: 105 }], anatomy: true } },
        { type: 'mc', prompt: 'This candle is green. What does that tell you?', options: [
          'It closed higher than it opened', 'It closed lower than it opened', 'The market was closed', 'Volume was high'], answer: 0,
          explain: 'Green means the close is above the open: the price rose during that slice. Red means it fell.',
          visual: { kind: 'candles', data: [{ o: 100, h: 106, l: 98, c: 104 }] } },
        { type: 'match', prompt: 'Match each candle price to what it means.', pairs: [
          ['Open', 'First price of the slice'], ['Close', 'Last price of the slice'], ['High', 'Highest price reached'], ['Low', 'Lowest price reached']],
          explain: 'Open and close make the body; high and low are the tips of the wicks.' },
        { type: 'mc', prompt: 'Read the scale. What was the close of this candle?', options: ['$97', '$100', '$104', '$108'], answer: 2,
          explain: 'It is green, so the close is the top of the body: $104. The open is the bottom of the body, $100.',
          visual: { kind: 'candles', data: [{ o: 100, h: 108, l: 97, c: 104 }], axis: true } },
        { type: 'tf', prompt: 'A long wick on top means the price went up, then came back down.', answer: true,
          explain: 'True. The high was reached at some point, but sellers pushed the price back down before the close.' },
        { type: 'mc', prompt: 'Which candle fell the most?', options: ['A', 'B', 'C', 'D'], answer: 2,
          explain: 'C is red with the longest body: the biggest drop from open to close.',
          visual: { kind: 'candles', data: [{ o: 100, h: 104, l: 99, c: 103, label: 'A' }, { o: 103, h: 104, l: 100, c: 101, label: 'B' }, { o: 101, h: 102, l: 93, c: 94, label: 'C' }, { o: 94, h: 98, l: 93, c: 97, label: 'D' }] } },
        { type: 'info', title: 'Timeframes are zoom levels', body: [
          'The same market can be drawn with 1-second, 1-minute or 1-hour candles. Short candles show the wiggles; long candles show the bigger picture.',
          'That is why a lesson in this game shows your live call next to a Chart history with 1m, 5m, 15m and 1h candles.'],
          visual: { kind: 'live', secs: 120 } },
        { type: 'info', title: 'Recap', body: ['You can read a chart now.'], bullets: [
          'Time goes left to right, price bottom to top.', 'A candle = open, high, low, close for one slice of time.',
          'Green closed higher, red closed lower.', 'Switch timeframes to zoom in or out.'] },
      ],
    },
    /* ---------------- 4 ---------------- */
    {
      id: 'c1-4', title: 'Long and short', sub: 'Making money up or down', mins: 5,
      steps: [
        { type: 'info', title: 'Going long', body: [
          'Going long means buying first and selling later. You profit if the price rises.',
          'Profit or loss = (exit price − entry price) × size.'],
          visual: { kind: 'cards', items: [
            { title: 'Buy', text: '0.01 BTC at $100,000', tone: 'neu' },
            { title: 'Sell', text: '0.01 BTC at $101,000', tone: 'neu' },
            { title: 'Result', text: '$1,000 × 0.01 = +$10', tone: 'win' }] } },
        { type: 'pnl', prompt: 'You are long 0.01 BTC from $100,000. Drag the exit price to make exactly +$10.', side: 'long', entry: 100_000, size: 0.01, min: 98_000, max: 102_000, step: 100, target: 10,
          explain: '+$10 ÷ 0.01 BTC = a $1,000 rise, so the exit is $101,000.' },
        { type: 'info', title: 'Going short', body: [
          'Going short means selling first and buying back later. You profit if the price falls.',
          'Profit or loss = (entry price − exit price) × size. Futures like BTC-PERP make shorting as easy as going long.'],
          visual: { kind: 'cards', items: [
            { title: 'Sell first', text: '0.01 BTC at $100,000', tone: 'neu' },
            { title: 'Buy back', text: '0.01 BTC at $99,000', tone: 'neu' },
            { title: 'Result', text: '$1,000 × 0.01 = +$10', tone: 'win' }] } },
        { type: 'mc', prompt: 'You think ETH will fall. Which trade profits if you are right?', options: ['Go long', 'Go short', 'Neither', 'Both'], answer: 1,
          explain: 'A short gains when the price falls.' },
        { type: 'mc', prompt: 'You go long 0.1 ETH at $3,000 and sell at $3,200. What is your profit?', options: ['$2', '$20', '$200', '$320'], answer: 1,
          explain: '($3,200 − $3,000) × 0.1 = $200 × 0.1 = $20.' },
        { type: 'mc', prompt: 'You short 0.01 BTC at $100,000, and the price rises to $101,000. What happens?', options: ['+$10 profit', '−$10 loss', 'No change', '−$1,000 loss'], answer: 1,
          explain: 'A short loses when the price rises: ($100,000 − $101,000) × 0.01 = −$10.' },
        { type: 'tf', prompt: 'With a short, your loss grows as the price keeps rising.', answer: true,
          explain: 'True. Every dollar up costs a short money, which is why shorts need a plan for when they are wrong.' },
        { type: 'pnl', prompt: 'Now you are short 0.01 BTC from $100,000. Drag the exit price to make +$5.', side: 'short', entry: 100_000, size: 0.01, min: 98_000, max: 102_000, step: 100, target: 5,
          explain: 'A short gains when the price falls: +$5 ÷ 0.01 = $500 lower, so the exit is $99,500.' },
        { type: 'info', title: 'Recap', body: ['You can make or lose money in either direction.'], bullets: [
          'Long: buy then sell. Gains when the price rises.', 'Short: sell then buy back. Gains when the price falls.',
          'Profit = price change × size.'] },
      ],
    },
    /* ---------------- 5 ---------------- */
    {
      id: 'c1-5', title: 'Risk first', sub: 'Stops, size and leverage', mins: 6,
      steps: [
        { type: 'info', title: 'Every trade can lose', body: [
          'No one is right all the time. Experienced traders decide how much they are willing to lose before they think about how much they could win.'] },
        { type: 'info', title: 'Stop loss and take profit', body: [
          'A stop loss closes your trade automatically at a price you choose, capping the loss.',
          'A take profit closes it at a price you choose on the winning side, locking the gain.'],
          visual: { kind: 'cards', items: [
            { title: 'Take profit', text: '$102,000: lock +$20', tone: 'win' },
            { title: 'Entry', text: 'Long at $100,000', tone: 'neu' },
            { title: 'Stop loss', text: '$99,000: cap at −$10', tone: 'loss' }] } },
        { type: 'mc', prompt: 'You are long 0.01 BTC at $100,000 with a stop at $99,000. What is the most you plan to lose?', options: ['$1', '$10', '$100', '$1,000'], answer: 1,
          explain: '($100,000 − $99,000) × 0.01 = $10. (In fast markets a stop can fill a little worse, but this is the plan.)' },
        { type: 'info', title: 'Position size', body: [
          'Many traders risk only a small slice of their account on each trade, often 1–2%, so a losing streak cannot wipe them out.',
          'Size is chosen from the stop: risk ÷ distance to the stop = size.'] },
        { type: 'risk', prompt: 'Your practice account is $1,000. Set the risk per trade to 1% and see what it means.', account: 1000, target: 1,
          explain: '1% of $1,000 is $10 per trade. Even ten losses in a row leave about $900.' },
        { type: 'info', title: 'Leverage', body: [
          'Futures let you open a position bigger than your deposit (the margin). With 10× leverage, $100 controls $1,000 of BTC.',
          'Gains and losses are multiplied too: a 1% move is 10% of your margin. Lose all the margin and the exchange closes the trade: liquidation.'],
          visual: { kind: 'cards', items: [
            { title: '1×', text: '1% move = 1%', tone: 'neu' },
            { title: '10×', text: '1% move = 10%', tone: 'neu' },
            { title: '50×', text: '2% move = gone', tone: 'loss' }] } },
        { type: 'mc', prompt: 'With 10× leverage, the price moves 2% against you. Roughly how much of your margin is lost?', options: ['2%', '10%', '20%', '200%'], answer: 2,
          explain: '2% × 10 = 20% of the margin.' },
        { type: 'tf', prompt: 'Higher leverage makes a trade safer.', answer: false,
          explain: 'False. Higher leverage means a smaller move can liquidate you. It raises risk, it does not lower it.' },
        { type: 'order', prompt: 'Put the steps of planning a trade in order.', items: [
          'Pick the market', 'Decide where you are wrong (the stop)', 'Size the trade so that loss is small', 'Place the trade'],
          explain: 'Decide the exit for being wrong first, then size, then trade.' },
        { type: 'info', title: 'Recap', body: ['Protecting your account comes first.'], bullets: [
          'Use a stop loss to cap a loss.', 'Risk a small slice per trade.', 'Leverage multiplies losses as well as gains.'] },
      ],
    },
    /* ---------------- 6 ---------------- */
    {
      id: 'c1-6', title: 'Perps and price contracts', sub: 'The tools in this game', mins: 5,
      steps: [
        { type: 'info', title: 'BTC-PERP and ETH-PERP', body: [
          'A perpetual future (perp) follows the price of BTC or ETH, never expires, and lets you go long or short, often with leverage.',
          'A small payment between longs and shorts, called funding, keeps the perp’s price close to the real coin.'] },
        { type: 'mc', prompt: 'What does “PERP” in BTC-PERP stand for?', options: ['Personal', 'Perpetual', 'Percentage', 'Period'], answer: 1,
          explain: 'Perpetual: it has no expiry date, unlike a classic futures contract.' },
        { type: 'info', title: 'YES / NO price contracts', body: [
          'This game asks short questions like “Will BTC-PERP be above $X in 30 seconds?”. A contract pays 100 points if it is right and 0 if it is wrong.',
          'Its price in cents works like a chance: 70¢ means the market thinks it is about 70% likely.'],
          visual: { kind: 'contract', yes: 70 } },
        { type: 'mc', prompt: 'A YES contract costs 30¢. What chance does the market give it?', options: ['About 3%', 'About 30%', 'About 70%', 'About 100%'], answer: 1,
          explain: 'The price in cents ≈ the chance in percent.', visual: { kind: 'contract', yes: 30 } },
        { type: 'mc', prompt: 'You buy YES at 30¢ and it wins. What is your profit per contract?', options: ['30', '70', '100', '130'], answer: 1,
          explain: 'It pays 100 and you paid 30, so you make 70.' },
        { type: 'tf', prompt: 'Buying NO at 70¢ wins less per contract, but more often, than buying YES at 30¢.', answer: true,
          explain: 'True. NO at 70¢ wins 30 if right (about 70% of the time); YES at 30¢ wins 70 if right (about 30% of the time).' },
        { type: 'mc', prompt: 'You buy 5 YES contracts at 40¢ and the call loses. How many points do you lose?', options: ['40', '100', '200', '500'], answer: 2,
          explain: '5 × 40 = 200 points paid, and a losing contract pays 0.' },
        { type: 'info', title: 'Cash out', body: [
          'Before the finish line you can sell at the live price: lock in a gain, or cut a loss before it reaches zero.',
          'Watch the green and red zones on the live chart: green is the winning side of your line.'],
          visual: { kind: 'live', secs: 60 } },
        { type: 'info', title: 'You are ready', body: [
          'You know what a market is, why prices move, how to read candles, long and short, risk, and how the game’s contracts work.',
          'Next: Unit 1 on the Practice path. Remember, it is all practice points; nothing here is a real trade or advice.'], bullets: [
          'Price = last trade between a buyer and a seller.', 'Candles: open, high, low, close.', 'Long gains up, short gains down.', 'Risk small, use stops, respect leverage.', 'Contract price ≈ chance.'] },
      ],
    },
  ],
};

export const C_LESSONS = COURSE.lessons.length;
export const cLessonIndex = (id: string) => COURSE.lessons.findIndex(x => x.id === id);
export const courseUnlocked = (done: Record<string, number>, i: number) => i === 0 || (done[COURSE.lessons[i - 1].id] ?? 0) > 0;
