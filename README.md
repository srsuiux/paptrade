# Paper Trader

A browser app for practising crypto futures and spot trading with simulated money and live market prices. No real orders are placed and no API keys are needed.

![Futures chart with drawings and an open practice trade](assets/screenshots/futures-chart.jpg)

## Features

**Chart**
- BTC, ETH, SOL, XRP and DOGE on 1m to 1D, with candles, bars, line, area and Heikin Ashi
- Indicators: EMA, moving average, VWAP, Bollinger Bands, RSI, MACD, Stochastic, Supertrend, volume profile, support and resistance
- Drawing tools with TradingView-style shortcuts (hold `Shift` for straight lines)
- Inside-candle view on 5m and 15m: bought and sold at each price, plus the live order book
- Resizable panels, light and dark themes

**Practice trading**
- One-click Long and Short, quick-trade templates and market orders with leverage
- Drag take profit and stop loss directly on the chart
- Spot portfolio, trade history and activity log

**Analysis**
- A rules-based long/short signal and a statistical model fitted to past candles, both with test results
- Indicator watch: records every call and scores it, without trading
- News feed of market-moving headlines with a rough up/down sentiment reading

## Screenshots

| Model from history | Inside candle |
|---|---|
| ![Model analysis](assets/screenshots/model-from-history.jpg) | ![Inside candle view](assets/screenshots/inside-candle.jpg) |

| News feed | Indicator watch |
|---|---|
| ![News feed with sentiment](assets/screenshots/news-feed.jpg) | ![Indicator watch results](assets/screenshots/indicator-watch.jpg) |

| Portfolio |
|---|
| ![Spot portfolio](assets/screenshots/portfolio.jpg) |

## Getting started

Requires [Node.js](https://nodejs.org) 20.9 or later.

```bash
git clone https://github.com/srsuiux/paptrade.git
cd paptrade
npm install
npm run dev
```

Open http://localhost:3000.

## Built with

Next.js, React, TypeScript and an HTML canvas chart. Market data comes from the public Deribit and Coinbase APIs, and headlines from publishers' public feeds.

```
app/          pages, styles and the news API route
components/   user interface
lib/          market data, indicators, models and storage
```

Your balance, trades and drawings are stored in your own browser.

## Contributing

See [git-skills.md](git-skills.md) for branch, commit and pull request conventions.

## Disclaimer

This is a learning tool, not financial advice. The signals, model and news sentiment have no proven ability to predict prices.
