# paptrade

A browser app for practising futures trading with simulated money and live market prices. Trade crypto, index futures, gold, oil, forex and stocks on one chart screen, with no real orders and no API keys.

**Live app: [paptrade.vercel.app](https://paptrade.vercel.app/)**

![The workspace: chart, markets watchlist, price details and the trade panel](assets/screenshots/workspace.jpg)

## Contents

- [What you can do](#what-you-can-do)
- [Starting out](#starting-out)
- [A tour of the screen](#a-tour-of-the-screen)
- [Markets and data](#markets-and-data)
- [Practice trading](#practice-trading)
- [Charts](#charts)
- [Price alerts](#price-alerts)
- [Notes](#notes)
- [Layout and settings](#layout-and-settings)
- [Using two windows](#using-two-windows)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Getting started](#getting-started)
- [Deploying to Vercel](#deploying-to-vercel)
- [Built with](#built-with)
- [Your data](#your-data)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)

## What you can do

- Practise long and short trades with leverage on **31 markets**, starting from a simulated balance.
- Watch **one market at four timeframes at once** in a 2×2 grid.
- Draw on the chart, add indicators and drag take profit and stop loss lines.
- Set **price alerts that play a sound** when the price crosses a level.
- Keep a **trade journal** of rich notes with checklists, a trade plan template and a review template.
- Show or hide every part of the screen, and use two browser windows side by side.

## Starting out

1. Open the [live app](https://paptrade.vercel.app/). The landing page shows what is inside, in dark mode by default. Use the round button at the bottom right to switch between Light, Dark and System.
2. Press **Start practising**, then choose a username (2 to 20 letters, numbers, spaces, dots, dashes or underscores). There is no password and no sign-up.
3. Read the short note on what practice trading is for, and what it is not, and confirm it.
4. You arrive at `/practice-trade`, and a getting-started tour walks through the markets, chart, drawing tools, order panel, positions and dock. Replay it from **Settings → Take the tour**.

Your name is kept in a cookie, so opening the site again takes you straight to `/practice-trade`. **Settings → Sign out** returns you to the landing page. Your balance, trades, drawings and notes stay in this browser and are shared by every name used on it, because the name is a label and not a separate account.

## A tour of the screen

| Area | What it holds |
|---|---|
| **Top toolbar** | Layout (one chart or 2×2), timeframe, chart type, price scale, indicator presets, reset view, centre on trade and chart settings |
| **Left bar** | Drawing tools: trend lines, rays, arrows, horizontal and vertical lines, channels, Fibonacci, rectangles, brush, text, long and short position boxes, measure, alerts, magnet and lock |
| **Chart** | Candles with volume and indicators. Your balance shows in the header, beside Trade Quest |
| **Right column** | Watchlist of markets, price details, quick trades, market order and the news feed |
| **Bottom strip** | Positions, History and Log |
| **Dock** (bottom centre) | Alerts, Notes and Settings |

## Markets and data

![Gold selected in the watchlist, in the light theme](assets/screenshots/markets-gold.jpg)

The watchlist groups every market, and each group folds away. Click a row to switch the chart and the practice trading to that market. You can hold trades on several markets at once: every open trade keeps live prices, so its stop, target and liquidation still work while you look at another chart or the dashboard (the app must be open in a tab).

| Group | Markets |
|---|---|
| Crypto | BTC, ETH, SOL, XRP, DOGE |
| Futures | ES, NQ, YM, RTY, ZN, ZB, 6E, 6J, 6B, ZC |
| Metals | Gold, silver, copper, platinum |
| Energy | WTI crude, Brent crude, natural gas |
| Forex | EUR/USD, GBP/USD, USD/JPY, AUD/USD |
| Stocks | AAPL, NVDA, TSLA, MSFT, AMZN |

Under the list, a price panel shows the selected market's last price, change, day range, previous close and open. Drag the watchlist's left edge to resize it. It stops at 35% of the page, and at the smallest width where the text still fits.

**Where the prices come from**

- **Crypto** is live, from Deribit perpetuals, with Coinbase spot as a fallback.
- **Futures, metals, energy, forex and stocks** come from Yahoo Finance's public data, through this app's own `/api/market` and `/api/quotes` routes. Prices refresh every few seconds and some markets are delayed by up to 15 minutes. The app says so under the chart and in the price panel.
- If no live connection works, the app switches to **simulated prices** and says so.

## Practice trading

- **Balance:** you start with $100 of practice money. Click the balance in the header, beside Trade Quest, for the account details, to add practice money, or to reset the balance to $0.
- **Long and Short:** one click at market, from the chart's quick bar or the Market order section.
- **Quick trades:** four ready-made templates (Scalp, Standard, Swing, Runner) with a set stop distance and reward-to-risk ratio.
- **Market order:** pick leverage (2x to 50x), margin in dollars, and a take profit and stop loss as an automatic ratio, manual prices or none.
- **Drag to manage:** drag the take profit and stop loss lines on the chart. The liquidation price is shown for each trade.
- **Book part of a trade:** close 25%, 50% or 75% at market and let the rest run, or set the take profit to close only part of the trade. The rest keeps its entry, stop and liquidation price. A trade counts once in your win rate, when its last part closes. After a partial take profit the rest has no target until you set one.
- **Tracking:** the Positions tab shows open trades, History shows closed ones, and Log records every action (trades, level changes, money moves, alerts).

## Charts

![Chart settings drawer with indicators](assets/screenshots/chart-settings.jpg)

- **Timeframes:** 1m, 3m, 5m, 15m, 30m, 1h, 4h, 6h and 1D, with candles, hollow candles, bars, line, area and Heikin Ashi.
- **Indicators:** EMA, moving average (SMA or EMA), VWAP, Bollinger Bands, RSI, MACD, Stochastic, Supertrend, volume profile, EMA cross marks, auto support and resistance, and prior day high, low and close.
- **History:** at least a week is loaded on every timeframe. Scroll left on crypto to load older candles. The **1D, 3D, 1W and 1M** buttons fit that much time on screen.
- **Watchlist button:** the round button at the bottom right closes the whole right column and brings it back.
- **Markets dashboard:** `/practice-trade` shows your balance, open P&L and win rate, the day's top gainers and losers, and a price card for every market. Pick one to open its chart, and use **← Markets** to come back. An open trade is still watched from the dashboard.
- **Trade analyst:** on a chart screen, the round chat button opens the analyst as the right half of the screen (drag its left edge to resize it, double-click the edge to reset). It works on the market on that chart only, its open trade and its closed trades: swing structure, RSI and divergence, price action, support and resistance, Fibonacci pullbacks, other indicators, position sizing and checks on your stop, target and size. It also explains trading basics, lists what moves each market with recent headlines, and reviews the habits in your closed trades. Each market keeps its own chat history. **Long or short?** asks the model to pick a side with an estimated win chance, shown beside how often that setup won on past candles; neither is a proven probability. Asking again reports only what changed since last time, with what to do, what to avoid and one habit to practise. It can open a practice Long or Short in one click (stop past the last swing but no more than 3 ATR away, target at twice the risk) or close the open one. The chat is answered by an AI model you set up in the chart's **Settings** menu, the gear in the left sidebar (Claude, OpenAI, Google Gemini or OpenRouter), where the key is checked before it is saved and the strongest reasoning model your key offers is chosen for you: your key stays in your browser, requests go straight to that provider and are billed to you, and signing out removes the key. The candle readings the model is given, the previews and the one-click orders work without it. It is not advice and does not predict.
- **A link for every asset and timeframe:** the address follows what is on screen, for example `/practice-trade/btc/15m`, so a reload or a shared link opens the same chart. With no market in the address, the newest open trade's chart opens.
- **Own tab:** **↗ New tab** (or **↗** on a 2×2 cell) opens that chart full width in a new browser tab, with the same market, timeframe, zoom, indicators, drawings and alerts.
- **Bar replay:** press **⏪ Replay** to step or play through past candles and practise trades on them (`Space` plays, `.` steps, `L` / `S` trade). Replay trades and drawings are kept only until you leave, and your balance is not touched.
- **Scales:** auto, logarithmic and percent.
- **Chart settings** opens as a drawer from the right. It also holds the model, signal and technicals sections, the list of drawings and alerts, PNG and CSV export.
- **No grid lines:** the chart is kept clean. Light, dark and system themes are available.

### Four timeframes at once

![The same market at 1m, 5m, 15m and 1h](assets/screenshots/grid-2x2.jpg)

Switch the layout to **2×2** from the toolbar or from Settings. The same market is shown at four timeframes (1m, 5m, 15m and 1h by default). Each cell has its own timeframe picker, and your choice is remembered. Drawings and alerts appear in all four cells. Trading follows the top-left cell, and only the cell you last clicked answers keyboard shortcuts.

### Crypto analysis tools

These work on crypto markets only, because they read Deribit and Coinbase history directly.

| Model from history | Inside candle |
|---|---|
| ![Probability model fitted to past candles](assets/screenshots/model-from-history.jpg) | ![Inside-candle view with the order book](assets/screenshots/inside-candle.jpg) |

- **Model from history:** fits a probability model to up to 15,000 past candles and tests it on candles it did not learn from. Test results are always shown.
- **Long / Short signal:** a rules-based call with its own test results.
- **Inside candle** (5m and 15m): the price levels where buyers and sellers traded, plus the live order book.

### News feed

![Market news with a rough sentiment reading](assets/screenshots/news-feed.jpg)

The Feed section lists market-moving headlines from publishers' public feeds, filtered by category and by the last 3, 6 or 12 hours, each with a rough up or down sentiment reading.

## Price alerts

![The alerts menu with sound options](assets/screenshots/alerts.jpg)

Open **Alerts** in the dock.

- Type a price and press **Add alert**, or use the quick buttons for −1%, −0.5%, +0.5% and +1% from the current price.
- You can also use the bell tool on the left bar, right-click a price on the chart and choose "Alert at", or click an existing alert line on the chart to delete it.
- When the price crosses an alert you get a toast, a **sound** and a log entry.
- Choose the sound (Chime, Bell, Beeps or Siren), set the volume and press Test. The sounds are generated in your browser.
- The list shows every alert across all markets and how far each is from the current price. Alerts on markets other than the open one are checked every 10 seconds.

Browsers only allow sound after you have clicked something on the page, and alerts only fire while the page is open.

## Notes

![A trade plan note in the split pane, next to the chart](assets/screenshots/notes.jpg)

**Notes** in the dock opens a pane on the left half of the chart area, and the chart makes room beside it. Drag the divider to resize it.

- **Many notes:** a list of past notes sorted by last edit, with search. Delete a note from the list or from the page, and undo for a few seconds if you change your mind.
- **New note:** start from a blank page, a **Trade plan** (setup, why now, entry, stop, target, risk, a checklist and "I am wrong if") or a **Trade review** (what happened, what went well, mistakes, lesson).
- **Block editor:** type `/` for a menu of blocks, or use shortcuts such as `[] ` for a to-do, `# ` for a heading and `- ` for a bullet. It supports headings, to-do checkboxes, bullet and numbered lists, quotes, dividers, code blocks, bold, italic, strikethrough and highlight.
- Notes are general and are not tied to a market. They save as you type.

## Layout and settings

![The Settings menu with the View section](assets/screenshots/settings.jpg)

**Settings** in the dock is the master switch for the screen.

- **Charts:** one chart or the 2×2 grid.
- **View:** show or hide the markets list, price details, trade and news, positions strip, drawing tools and notes.
- **Reset layout** puts everything back to the default.
- **Appearance:** Light, Dark (matt black) or System.
- **Full screen.**

Panel sizes and the open or closed state of sections are remembered.

## Using two windows

You can open the app in two browser windows or tabs, for example on two screens.

- **Shared between windows:** your account and trades, drawings, alerts and notes. A change in one window appears in the other.
- **Separate in each window:** the layout, the 2×2 grid, which panels are shown and the chart settings, so one window cannot overwrite the other's layout. A new window starts from the last layout you chose.
- If both windows are open on the same market, an alert may sound in both. Editing the same note in two windows at the same moment will conflict.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `P` | Chart settings |
| `F` | Full screen |
| `C` | Centre on your trade |
| `R` | Reset the chart view |
| `L` / `S` | Open a long or a short |
| `Esc` | Close the open drawer or exit full screen |
| `Alt+T`, `Alt+H`, `Alt+V`, `Alt+F` | Trend line, horizontal line, vertical line, Fibonacci |
| `Shift` while drawing | Straight lines |
| `Shift` + drag | Measure |
| `Del`, `Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+D` | Delete, undo, redo and duplicate a drawing |

Shortcuts are ignored while you type in a note or a text box.

## Getting started

Requires [Node.js](https://nodejs.org) 20.9 or later.

```bash
git clone https://github.com/srsuiux/paptrade.git
cd paptrade
npm install
npm run dev
```

Open http://localhost:3000, pick a username, and you land on `/practice-trade`.

Other commands:

```bash
npx tsc --noEmit -p .   # type check
npm run build           # production build
```

## Deploying to Vercel

The live app runs on Vercel. To host your own copy:

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Keep the detected Next.js settings and deploy. No environment variables are needed.

Each push to `main` redeploys the site. The `/api/market`, `/api/quotes` and `/api/news` routes run as serverless functions, which is how the app reads Yahoo Finance and news feeds that browsers cannot fetch directly.

## Built with

Next.js, React, TypeScript, an HTML canvas chart and the TipTap editor for notes. Market data comes from the public Deribit, Coinbase and Yahoo Finance APIs, and headlines from publishers' public feeds.

```
app/          landing page (/), trading screen (/practice-trade), styles and the API routes (news, market, quotes)
components/   user interface: chart, grid, watchlist, notes, alerts, dock
lib/          market data, indicators, models, alerts, notes and storage
```

## Your data

Everything is stored in your own browser (`localStorage`), and nothing is sent to a server except the requests for prices and news, and, if you connect an AI model, your questions to the analyst with the chart data and practice account they are about, sent to the provider you chose. That covers your balance and trades, drawings, alerts, notes, layout and settings. Past prices are also kept, in a separate database that is not part of your backup. Clearing your browser data removes them.

## Contributing

See [git-skills.md](git-skills.md) for branch, commit and pull request conventions.

## Disclaimer

This is a learning tool, not financial advice. All money is simulated and nothing places a real order. The signals, model and news sentiment have no proven ability to predict prices. Prices for non-crypto markets can be delayed.
