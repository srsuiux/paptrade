// The fit takes a few seconds, so it runs off the page's thread and the chart stays smooth.
import { studyBot } from './bot';
import type { Candle } from './types';

onmessage = (e: MessageEvent<{ candles: Candle[]; sec: number }>) => {
  try { postMessage({ study: studyBot(e.data.candles, e.data.sec) }); }
  catch (err) { postMessage({ error: err instanceof Error ? err.message : 'failed' }); }
};
