// The analyst's AI chat. Each person picks a provider and uses their own API key: the request goes straight
// from their browser to that provider, so this app's server never sees a key and nobody else pays for it.
//
// Keys are deliberately NOT saved under `papertrader.*`: those are copied into the account database and into
// its exported backup file.

export type ProviderId = 'anthropic' | 'openai' | 'google' | 'openrouter';
export const PROVIDERS: { id: ProviderId; label: string; model: string; keys: string }[] = [
  { id: 'anthropic', label: 'Claude (Anthropic)', model: 'claude-fable-5-2', keys: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', label: 'OpenAI', model: '', keys: 'https://platform.openai.com/api-keys' },
  { id: 'google', label: 'Google Gemini', model: '', keys: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', label: 'OpenRouter', model: '', keys: 'https://openrouter.ai/keys' },
];
export const providerOf = (id: ProviderId) => PROVIDERS.find(p => p.id === id) ?? PROVIDERS[0];

export interface AiConfig { provider: ProviderId; model: string; key: string; remember: boolean }
export interface Turn { role: 'user' | 'assistant'; content: string }

const PREF = 'paptrade.ai';                              // provider and model
const keyName = (p: ProviderId) => `paptrade.ai.key.${p}`;

export function loadAi(provider?: ProviderId): AiConfig {
  let pref: { provider?: ProviderId; models?: Record<string, string> } = {};
  try { pref = JSON.parse(localStorage.getItem(PREF) ?? '{}'); } catch { /* defaults */ }
  const p = providerOf(provider ?? pref.provider ?? 'anthropic'), kept = localStorage.getItem(keyName(p.id));
  return { provider: p.id, model: pref.models?.[p.id] ?? p.model, key: kept ?? sessionStorage.getItem(keyName(p.id)) ?? '', remember: kept != null };
}
/** A key is kept only for this tab unless the person asks for it to be remembered. */
export function saveAi(c: AiConfig) {
  let pref: { models?: Record<string, string> } = {};
  try { pref = JSON.parse(localStorage.getItem(PREF) ?? '{}'); } catch { /* defaults */ }
  localStorage.setItem(PREF, JSON.stringify({ provider: c.provider, models: { ...pref.models, [c.provider]: c.model } }));
  localStorage.removeItem(keyName(c.provider)); sessionStorage.removeItem(keyName(c.provider));
  if (c.key) (c.remember ? localStorage : sessionStorage).setItem(keyName(c.provider), c.key);
}
export function forgetKeys() {
  for (const p of PROVIDERS) { localStorage.removeItem(keyName(p.id)); sessionStorage.removeItem(keyName(p.id)); }
}

/* ---------------- talking to a provider ---------------- */
const SITE: Record<Exclude<ProviderId, 'anthropic'>, string> = {
  openai: 'https://api.openai.com/v1', openrouter: 'https://openrouter.ai/api/v1', google: 'https://generativelanguage.googleapis.com/v1beta',
};
const headersFor = (c: AiConfig): Record<string, string> =>
  c.provider === 'google' ? { 'x-goog-api-key': c.key, 'content-type': 'application/json' } : { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' };

class HttpError extends Error { constructor(public status: number, detail: string) { super(detail); } }
async function ok(r: Response): Promise<Response> {
  if (r.ok) return r;
  const body = await r.json().catch(() => null);
  throw new HttpError(r.status, body?.error?.message ?? r.statusText);
}

/** Read a server-sent event stream, one `data:` payload at a time. */
async function events(r: Response, on: (data: any) => void) {
  const reader = r.body!.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? '\n' : dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let parsed: any; try { parsed = JSON.parse(data); } catch { continue; }
      if (parsed.error) throw new HttpError(parsed.error.code ?? 500, parsed.error.message ?? 'The provider reported an error');
      on(parsed);
    }
    if (done) return;
  }
}

async function claude(c: AiConfig) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // the person's own key, used from their own browser
  return new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true });
}

/** The strongest reasoning model among those the key can use: what is chosen unless the person picks another. */
export function bestModel(provider: ProviderId, ids: string[]): string {
  const version = (id: string, re: RegExp) => parseFloat(re.exec(id)?.[1] ?? '0');
  const newest = (re: RegExp) => ids.filter(id => re.test(id)).sort((a, b) => version(b, re) - version(a, re) || a.length - b.length)[0];
  const pick = provider === 'anthropic' ? ['claude-fable-5-2', 'claude-opus-5-6'].find(m => ids.includes(m))
    : provider === 'openai' ? newest(/^gpt-(\d+(?:\.\d+)?)(?:-\d{4}-\d{2}-\d{2})?$/) ?? newest(/^o(\d+)(?:-\d{4}-\d{2}-\d{2})?$/)
    : provider === 'google' ? newest(/^gemini-(\d+(?:\.\d+)?)-pro/)
    : newest(/^anthropic\/claude-fable-([\d.]+)$/) ?? newest(/^anthropic\/claude-opus-([\d.]+)$/);
  return pick ?? ids[0] ?? '';
}

/** The models this key can use, newest names first where the provider gives no order. */
export async function listModels(c: AiConfig): Promise<string[]> {
  if (c.provider === 'anthropic') {
    const out: string[] = [];
    for await (const m of (await claude(c)).models.list()) out.push(m.id);
    return out;
  }
  if (c.provider === 'google') {
    const d = await (await ok(await fetch(`${SITE.google}/models?pageSize=200`, { headers: headersFor(c) }))).json();
    return (d.models as { name: string; supportedGenerationMethods?: string[] }[]).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  }
  const d = await (await ok(await fetch(`${SITE[c.provider]}/models`, { headers: headersFor(c) }))).json();
  const ids = (d.data as { id: string }[]).map(m => m.id);
  return (c.provider === 'openai' ? ids.filter(id => /^(gpt|o\d|chatgpt)/.test(id) && !/audio|realtime|image|tts|transcribe|embedding|search/.test(id)) : ids).sort().reverse();
}

/** Stream one reply. `onText` gets each new piece; the promise ends when the reply does. */
export async function streamReply(c: AiConfig, system: string, turns: Turn[], signal: AbortSignal, onText: (delta: string) => void): Promise<void> {
  if (c.provider === 'anthropic') {
    const client = await claude(c);
    // these models can decline a request; the fallback lets another model answer it in the same call
    const fallback = /^claude-(fable-5-2|opus-5-6|sonnet-5-6)/.test(c.model) ? { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const } : {};
    // think hard before answering (older models do not take this setting)
    const effort = /^claude-(fable|opus|sonnet)-5/.test(c.model) ? { output_config: { effort: 'high' as const } } : {};
    const stream = client.beta.messages.stream({ model: c.model, max_tokens: 64000, system, messages: turns, ...effort, ...fallback }, { signal });
    stream.on('text', onText);
    const done = await stream.finalMessage();
    if (done.stop_reason === 'refusal') onText('\n\n_The model declined to answer that._');
    if (done.stop_reason === 'max_tokens') onText('\n\n_The answer was cut off at the length limit._');
    return;
  }
  if (c.provider === 'google') {
    const r = await ok(await fetch(`${SITE.google}/models/${encodeURIComponent(c.model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', headers: headersFor(c), signal,
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: turns.map(t => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })) }),
    }));
    return events(r, d => { for (const p of d.candidates?.[0]?.content?.parts ?? []) if (p.text && !p.thought) onText(p.text); });
  }
  const think: Record<string, unknown> = c.provider === 'openrouter' ? { reasoning: { effort: 'high' } } : /^(o\d|gpt-[5-9])/.test(c.model) ? { reasoning_effort: 'high' } : {};
  const send = (extra: Record<string, unknown>) => fetch(`${SITE[c.provider as 'openai' | 'openrouter']}/chat/completions`, {
    method: 'POST', headers: headersFor(c), signal,
    body: JSON.stringify({ model: c.model, stream: true, messages: [{ role: 'system', content: system }, ...turns], ...extra }),
  });
  let res = await send(think);
  if (res.status === 400 && Object.keys(think).length) res = await send({});   // a model that does not take the setting
  const r = await ok(res);
  return events(r, d => { const t = d.choices?.[0]?.delta?.content; if (t) onText(t); });
}

/** Say what went wrong in words a person can act on. Anything that looks like a key is masked. */
export function explain(e: unknown): string {
  const status = (e as { status?: number } | null)?.status;
  const detail = (e instanceof Error ? e.message : '').replace(/(sk-|AIza)[\w*.-]+/g, '$1…').slice(0, 300);
  if (status === 401 || status === 403) return `The provider rejected the key (${status}). It said: “${detail}” Check it under the gear, AI model and key.`;
  if (status === 429) return 'The provider says you have hit a rate or spending limit. Wait a moment, or check your account.';
  if (status === 404) return 'That model was not found for this key. Pick another under the gear, AI model and key.';
  if (status) return `The provider returned an error (${status}). ${detail}`;
  return 'I could not reach the provider. Check your connection and try again.';
}
