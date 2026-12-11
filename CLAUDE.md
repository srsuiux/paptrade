# Paper Trader

A practice futures trading app (Next.js, React, TypeScript, canvas chart). All money is simulated and nothing places a real order.

@AGENTS.md
@git-skills.md

## Commands

```bash
npm run dev               # http://localhost:3000
npx tsc --noEmit -p .     # type check
npm run build             # production build
```

## Layout

- `app/`: page, styles and the `/api/news` route
- `components/`: React UI; `Chart.tsx` holds the canvas drawing and pointer handling
- `lib/`: logic with no UI (market data, indicators, signal, model, news, watch, store)

## Working rules

- Follow `git-skills.md` for every branch, commit and push. Commit or push only when asked.
- Saved data lives in the browser's `localStorage` (`papertrader.*`). Do not change its shape without handling old data, and do not overwrite a user's balance, drawings or watch session while testing.
- Signals, model calls and news sentiment are unproven. Keep their test results and warnings visible, and never present them as advice.
- Use public market data only. No API keys belong in this repository.
