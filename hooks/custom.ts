// Your own API models (OpenRouter, Cloudflare Workers AI) for Summary and Gists, read from models.jsonc.
// Pure: the engine's fetch, sleep and environment come in from register.tsx.
import { short } from './observe'

export type Provider = 'openrouter' | 'cloudflare'
export const PROVIDERS: Record<Provider, string> = { openrouter: 'OpenRouter', cloudflare: 'Cloudflare' }
/** One entry of the file; `error` says in a few words why it cannot be used. */
export type CustomModel = {
  name: string
  provider: string
  model: string
  key?: string
  accountId?: string
  baseUrl?: string
  maxTokens?: number
  temperature?: number
  timeoutSec?: number
  error?: string
}
/** The file read: its models (valid or not), or the error that stopped the whole file. */
export type CustomConfig = { models: CustomModel[]; error?: string }

export const FILE = 'models.jsonc'
/** Where the file lives: $XDG_CONFIG_HOME or ~/.config on Mac and Linux, %APPDATA% on Windows; undefined with no home. */
export function configPath(os: 'mac' | 'linux' | 'win', env: { xdg?: string; home?: string; appData?: string }): string | undefined {
  const root = os === 'win' ? env.appData?.replace(/\\/g, '/') : // The XDG spec says a relative XDG_CONFIG_HOME is invalid: ignore it, never write under the session's folder.
    (env.xdg?.startsWith('/') && env.xdg) || (env.home && `${env.home}/.config`)
  return root ? `${root}/whatcha-doing/${FILE}` : undefined
}

// Notes sit on their own lines, never inside a block: one Cmd+/ over a block gives a working entry.
export const TEMPLATE = `// whatcha-doing: your own API models for Summary and Gists (Threads).
// To turn one on: select its lines from { to }, press Cmd+/ (Ctrl+/ on Windows and Linux),
// paste your key, save. The Models list in Settings updates by itself.
// Keep this file private: it holds your keys.
{
  "models": [
    // OpenRouter
    // REQUIRED: provider, model, key. OPTIONAL: name, and the lines at the bottom.
    // Key: https://openrouter.ai/keys
    // Model ids: https://openrouter.ai/models
    // {
    //   "provider": "openrouter",
    //   "model": "openai/gpt-4o-mini",
    //   "key": "sk-or-v1-PASTE-YOUR-KEY",
    //   "name": "GPT-4o mini",
    // },

    // Cloudflare Workers AI
    // REQUIRED: provider, model, accountId, key. OPTIONAL: name, and the lines at the bottom.
    // Account id and API token: dash.cloudflare.com > AI > Workers AI > Use REST API
    // Model ids: https://developers.cloudflare.com/workers-ai/models (the free plan runs @cf/ models only, not all)
    // {
    //   "provider": "cloudflare",
    //   "model": "@cf/meta/llama-3.2-3b-instruct",
    //   "accountId": "PASTE-YOUR-ACCOUNT-ID",
    //   "key": "PASTE-YOUR-API-TOKEN",
    //   "name": "Llama 3.2 3B",
    // },
  ],
}

// OPTIONAL lines. To use one, copy it into a block (before its }) and press Cmd+/ on it.
//
// Read the key from an environment variable, in place of "key":
//   "keyEnv": "OPENROUTER_API_KEY",
// Longest reply, in tokens. Default: 120 for gists, 250 for Summary:
//   "maxTokens": 300,
// 0 to 2, lower is steadier. Default: the provider's:
//   "temperature": 0.3,
// Give up after this many seconds. Default: 30:
//   "timeoutSec": 30,
// Another OpenAI-style endpoint, such as a Cloudflare AI Gateway (then accountId is not needed):
//   "baseUrl": "https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/workers-ai/v1",
`

/** A JSONC parse failure: what went wrong and on which line (from 1). */
export class JsoncError extends Error {
  constructor(msg: string, readonly line: number) {
    super(msg)
  }
}

/** JSON with // and /* *\/ comments and trailing commas. Throws JsoncError with the line, which JSON.parse cannot give on every engine. */
export function parseJsonc(src: string): unknown {
  let i = 0
  const fail = (msg: string): never => {
    throw new JsoncError(msg, src.slice(0, i).split('\n').length)
  }
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i]!)) i++
      if (src.startsWith('//', i)) {
        const n = src.indexOf('\n', i)
        i = n < 0 ? src.length : n
      } else if (src.startsWith('/*', i)) {
        const n = src.indexOf('*/', i + 2)
        if (n < 0) fail('a /* comment is never closed')
        i = n + 2
      } else return
    }
  }
  const token = (re: RegExp, what: string) => {
    re.lastIndex = i
    const m = re.exec(src)
    if (!m) fail(what)
    i += m![0].length
    return m![0]
  }
  const str = () => JSON.parse(token(/"(?:[^"\\\n]|\\.)*"/y, 'a string is not closed on its line')) as string
  const value = (): unknown => {
    ws()
    const c = src[i]
    if (c === undefined) return fail('the file ends too soon')
    if (c === '{' || c === '[') {
      const isObj = c === '{'
      const end = isObj ? '}' : ']'
      const out: unknown[] = []
      const obj: Record<string, unknown> = {}
      i++
      for (ws(); src[i] !== end; ws()) {
        if (i >= src.length) fail(`missing ${end}`)
        if (isObj) {
          if (src[i] !== '"') fail('expected a "name" in quotes')
          const k = str()
          ws()
          if (src[i] !== ':') fail(`expected : after "${short(k, 20)}"`)
          i++
          obj[k] = value()
        } else out.push(value())
        ws()
        if (src[i] === ',') i++
        else if (src[i] !== end) fail(`expected , or ${end}`)
      }
      i++
      return isObj ? obj : out
    }
    if (c === '"') return str()
    const word = token(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y, `unexpected ${JSON.stringify(c)}`)
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : Number(word)
  }
  const v = value()
  ws()
  if (i < src.length) fail('extra text after the end')
  return v
}

/** Keys and ids still set to the template's text count as missing. */
const isPlaceholder = (s: string) => /PASTE|YOUR[-_ ]/i.test(s)
/** An unknown provider: name the right one when the model id or key gives it away ("nvidia/x:free" and sk-or- keys are OpenRouter's). */
const providerHint = (model: string, key?: string) =>
  model.startsWith('@cf/') ? 'provider: use cloudflare'
  : key?.startsWith('sk-or-') || /^[\w.-]+\/[\w.:-]+$/.test(model) ? 'provider: use openrouter'
  : 'provider: openrouter or cloudflare'
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const num = (v: unknown, lo: number, hi: number) => v === undefined || (typeof v === 'number' && v >= lo && v <= hi)

/**
 * The file's text to its models. `env` reads a variable by name, for "keyEnv". An untouched template is no
 * models and no error; a broken file is one error with its line.
 */
export async function readConfig(text: string, env: (name: string) => Promise<string | undefined>): Promise<CustomConfig> {
  if (!text.trim()) return { models: [] }
  let root: unknown
  try {
    root = parseJsonc(text)
  } catch (e) {
    return { models: [], error: e instanceof JsoncError ? `${FILE} line ${e.line}: ${e.message}` : `${FILE}: could not read it` }
  }
  const list = (root as { models?: unknown } | null)?.models
  if (!Array.isArray(list)) return { models: [], error: `${FILE}: needs a "models": [ ... ] list` }
  const seen = new Set<string>()
  const out: CustomModel[] = []
  for (const [n, raw] of list.entries()) {
    const e = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
    const s = (k: string) => (typeof e[k] === 'string' ? (e[k] as string).trim() || undefined : undefined)
    const provider = s('provider') ?? ''
    const model = s('model') ?? ''
    const name = short(s('name') ?? model, 40) || `entry ${n + 1}`
    const keyEnv = s('keyEnv')
    let key = s('key')
    if (key && isPlaceholder(key)) key = undefined
    if (!key && keyEnv && ENV_NAME.test(keyEnv)) key = (await env(keyEnv).catch(() => undefined))?.trim() || undefined
    const accountId = s('accountId') && !isPlaceholder(s('accountId')!) ? s('accountId') : undefined
    const baseUrl = s('baseUrl')?.replace(/\/+$/, '')
    const error =
      raw === null || typeof raw !== 'object' || Array.isArray(raw) ? 'not a { } block'
      : !(provider in PROVIDERS) ? providerHint(model, key)
      : !model ? 'needs model'
      : !key ? (keyEnv ? (ENV_NAME.test(keyEnv) ? `env ${keyEnv} unset` : 'bad keyEnv') : 'needs key')
      : provider === 'cloudflare' && !accountId && !baseUrl ? 'needs accountId'
      : baseUrl && !/^https?:\/\/[^\s/]+/.test(baseUrl) ? 'bad baseUrl'
      : !num(e.maxTokens, 1, 100_000) ? 'bad maxTokens'
      : !num(e.temperature, 0, 2) ? 'bad temperature'
      : !num(e.timeoutSec, 1, 600) ? 'bad timeoutSec'
      : seen.has(name) ? 'same name twice'
      : undefined
    seen.add(name)
    out.push({
      name, provider, model, key, accountId, baseUrl, error,
      maxTokens: e.maxTokens as number | undefined, temperature: e.temperature as number | undefined, timeoutSec: e.timeoutSec as number | undefined,
    })
  }
  return { models: out }
}

/** A usable model by name; with no name or a gone one, `orFirst` gives the first usable one. */
export const customOf = (c: CustomConfig, name?: string, orFirst = false) =>
  c.models.find(m => !m.error && m.name === name) ?? (orFirst ? c.models.find(m => !m.error) : undefined)

export const endpoint = (m: CustomModel) => {
  const base = m.baseUrl ?? (m.provider === 'cloudflare' ? `https://api.cloudflare.com/client/v4/accounts/${m.accountId}/ai/v1` : 'https://openrouter.ai/api/v1')
  return /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; ok: boolean; headers: Record<string, string>; text: string }>
export type CallIo = { fetch: Fetch; sleep(ms: number): Promise<void> }
export type CallResult = { text: string } | { error: string }

/** The provider's own words from an error body: OpenAI-style error.message, Cloudflare's errors[0].message, else the text. */
function said(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: { message?: unknown } | string; errors?: { message?: unknown }[]; message?: unknown }
    const m = typeof j.error === 'string' ? j.error : j.error?.message ?? j.errors?.[0]?.message ?? j.message
    if (typeof m === 'string') return short(m.replace(/^AiError: /, ''), 80)
  } catch {}
  return short(text, 80)
}

/** A failed reply in plain words, with the provider's message cut short. */
export function errorOf(m: CustomModel, status: number, text: string, retryAfter?: string): string {
  const p = PROVIDERS[m.provider as Provider] ?? m.provider
  const why = said(text)
  const tail = why ? `: ${why}` : ''
  if (status === 401) return `${p} refused the key (401)${tail}`
  // 403 is often a good key asking for a model its plan does not run (Cloudflare's free plan), so say what the provider said.
  if (status === 403) return `${p} said no (403)${tail}`
  // A Cloudflare id without @cf/ or @hf/ is a paid partner model billed in credits.
  if (status === 402 && m.provider === 'cloudflare' && !m.model.startsWith('@')) return `${p}: paid model, no credits (402): free models start with @cf/`
  if (status === 402) return `${p}: no credits left (402)${tail}`
  if (status === 404) return `model not found (404): ${short(m.model, 40)}${tail}`
  if (status === 429) return `rate limited, try again${retryAfter && /^\d+$/.test(retryAfter) ? ` in ${retryAfter} s` : ' later'} (429)${tail}`
  return `${p} error (${status})${tail}`
}

/** The reply's text: content as a string or as parts, any <think> block removed. */
export function replyOf(text: string): CallResult {
  let j: { choices?: { message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown }; finish_reason?: unknown }[]; error?: unknown }
  try {
    j = JSON.parse(text)
  } catch {
    return { error: 'the reply was not JSON' }
  }
  // OpenRouter can answer 200 with an error inside.
  if (j?.error) return { error: said(text) || 'the provider sent an error' }
  const msg = j?.choices?.[0]?.message
  if (!msg) return { error: 'the reply had no answer in it' }
  const c = msg.content
  const raw = typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => (typeof x === 'string' ? x : (x as { text?: unknown })?.text ?? '')).join('') : ''
  const out = raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim()
  if (out) return { text: out }
  // Hidden thoughts still use tokens: an empty reply cut at the length limit is a model that thought too long.
  const thought = msg.reasoning || msg.reasoning_content || /<think>/.test(raw) || j.choices![0]!.finish_reason === 'length'
  return { error: thought ? 'the model used all its tokens thinking; raise maxTokens or pick another model' : 'the reply was empty' }
}

/** One chat call, never longer than timeoutSec; the key never shows in an error. */
export async function callCustom(m: CustomModel, system: string, text: string, maxTokens: number, io: CallIo): Promise<CallResult> {
  if (m.error) return { error: `${FILE}: ${m.name}: ${m.error}` }
  const body = {
    model: m.model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: text }],
    max_tokens: m.maxTokens ?? maxTokens,
    ...(m.temperature !== undefined ? { temperature: m.temperature } : {}),
    // A thinking model spends a short reply's tokens on thoughts and answers nothing: turn thinking off where the model allows it.
    ...(m.provider === 'openrouter' ? { reasoning: { enabled: false } } : {}),
  }
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${m.key}`, ...(m.provider === 'openrouter' ? { 'x-title': 'whatcha-doing' } : {}) }
  const secs = m.timeoutSec ?? 30
  // $.http.fetch has no timeout: race it, and let the late reply go.
  const late = io.sleep(secs * 1000).then(() => 'late' as const)
  const send = (b: object) => Promise.race([io.fetch(endpoint(m), { method: 'POST', headers, body: JSON.stringify(b) }), late]).catch(() => 'down' as const)
  let r = await send(body)
  // Some OpenRouter models must think and answer 400 to "off": ask again with the thoughts only hidden.
  if (typeof r === 'object' && r.status === 400 && /reasoning is mandatory/i.test(r.text)) r = await send({ ...body, reasoning: { exclude: true } })
  const hide = (s: string) => (m.key ? s.split(m.key).join('***') : s)
  if (r === 'late') return { error: `timed out after ${secs} s` }
  if (r === 'down') return { error: 'no network' }
  if (!r.ok) return { error: hide(errorOf(m, r.status, r.text, r.headers['retry-after'])) }
  const out = replyOf(r.text)
  return 'error' in out ? { error: hide(out.error) } : out
}
