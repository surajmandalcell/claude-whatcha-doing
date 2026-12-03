// Local models through llama.cpp's llama-server: Linux, Windows, and a Mac when the owner picks Qwen or Gemma.
// Get downloads the pinned llama.cpp build and the GGUF file with curl into the cache folder; nothing downloads on its own.
// One server per session, started on first use and stopped by the "Keep model loaded" timer.

/** llama.cpp release the band downloads; its assets are named llama-<tag>-bin-<platform>.<tar.gz|zip>. */
export const LLAMA_TAG = 'b12284'

export type Sampling = Record<string, number>
export type LocalModel = { id: string; name: string; family: 'qwen' | 'gemma'; url: string; bytes: number; sampling: Sampling }
const QWEN: Sampling = { temperature: 0.7, top_p: 0.8, top_k: 20 }
const GEMMA: Sampling = { temperature: 1.0, top_k: 64, top_p: 0.95, min_p: 0, repeat_penalty: 1.1 }
const hf = (repo: string, file: string) => `https://huggingface.co/${repo}/resolve/main/${file}`
/** The models Get offers, the recommended one first (best gists on the lin1 test: about 1 s each). */
export const MODELS: LocalModel[] = [
  { id: 'qwen3-0.6b-q4', name: 'Qwen3 0.6B Q4_K_M', family: 'qwen', url: hf('unsloth/Qwen3-0.6B-GGUF', 'Qwen3-0.6B-Q4_K_M.gguf'), bytes: 396_705_472, sampling: QWEN },
  { id: 'qwen3-0.6b-q8', name: 'Qwen3 0.6B Q8_0', family: 'qwen', url: hf('bartowski/Qwen_Qwen3-0.6B-GGUF', 'Qwen_Qwen3-0.6B-Q8_0.gguf'), bytes: 804_753_824, sampling: QWEN },
  { id: 'gemma3-270m-q8', name: 'Gemma 3 270M Q8_0', family: 'gemma', url: hf('bartowski/google_gemma-3-270m-it-GGUF', 'google_gemma-3-270m-it-Q8_0.gguf'), bytes: 291_545_888, sampling: GEMMA },
]
export const modelOf = (id: string) => MODELS.find(m => m.id === id)

export type Platform = { os: 'mac' | 'linux' | 'win'; arch: 'arm64' | 'x64'; cache: string }
export type Host = {
  run(argv: string[], opts?: { timeoutMs?: number }): Promise<{ exitCode: number; stdout: string }>
  /** A child for as long as the loop reads it; `return()` kills it. */
  spawn(argv: string[]): AsyncGenerator<{ stream: string; text: string }, unknown>
  fetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ ok: boolean; text: string }>
  size(path: string): Promise<number | undefined>
  sleep(ms: number): Promise<void>
}

const ASSET = { mac: 'macos', linux: 'ubuntu', win: 'win-cpu' } as const
const dir = (p: Platform) => `${p.cache}/llama-${LLAMA_TAG}`
export const serverBin = (p: Platform) => `${dir(p)}/llama-server${p.os === 'win' ? '.exe' : ''}`
export const modelPath = (p: Platform, m: LocalModel) => `${p.cache}/${m.url.split('/').at(-1)}`
export const llamaUrl = (p: Platform) =>
  `https://github.com/ggml-org/llama.cpp/releases/download/${LLAMA_TAG}/llama-${LLAMA_TAG}-bin-${ASSET[p.os]}-${p.arch}.${p.os === 'win' ? 'zip' : 'tar.gz'}`

/** A model counts as downloaded only at its full size, so a cut download is never loaded. */
export const isDownloaded = async (h: Host, p: Platform, m: LocalModel) => (await h.size(modelPath(p, m)).catch(() => undefined)) === m.bytes

/** curl with its progress bar; each "45.2%" it prints goes to `pct`. True when curl exits 0. */
async function curl(h: Host, url: string, to: string, pct?: (n: number) => void): Promise<boolean> {
  const child = h.spawn(['curl', '-L', '--fail', '--create-dirs', '-#', '-o', to, url])
  let r: IteratorResult<{ stream: string; text: string }, unknown>
  while (!(r = await child.next()).done) {
    const n = [...r.value.text.matchAll(/(\d+(?:\.\d)?)%/g)].at(-1)?.[1]
    if (n && pct) pct(Math.floor(+n))
  }
  return (r.value as { code?: number | null } | undefined)?.code === 0
}

const remove = (h: Host, p: Platform, path: string) =>
  h.run(p.os === 'win' ? ['cmd', '/c', 'del', '/f', '/q', path.replace(/\//g, '\\')] : ['rm', '-f', path]).catch(() => undefined)

/** Get: llama-server first (once), then the model, checked against its size. False on any failure, with no half file left. */
export async function getModel(h: Host, p: Platform, m: LocalModel, pct: (n: number) => void): Promise<boolean> {
  if (!(await h.size(serverBin(p)).catch(() => undefined))) {
    const zip = `${dir(p)}/llama.${p.os === 'win' ? 'zip' : 'tar.gz'}`
    if (!(await curl(h, llamaUrl(p), zip))) return false
    // The Mac and Linux archives hold one llama-<tag>/ folder; the Windows zip holds the files at its root.
    const untar = await h.run(['tar', '-xf', zip, '-C', dir(p), ...(p.os === 'win' ? [] : ['--strip-components=1'])], { timeoutMs: 120_000 })
    await remove(h, p, zip)
    if (untar.exitCode !== 0) return false
  }
  const ok = (await curl(h, m.url, modelPath(p, m), pct)) && (await isDownloaded(h, p, m))
  if (!ok) await remove(h, p, modelPath(p, m))
  return ok
}

export const deleteModel = (h: Host, p: Platform, m: LocalModel) => remove(h, p, modelPath(p, m))

/** A running server: its port, its API key, and the call that kills it. */
export type Up = { port: number; key: string; stop(): void; isAlive?(): boolean }
const auth = (key: string) => ({ authorization: `Bearer ${key}` })

/**
 * Starts llama-server on a free-looking port and waits up to 60 s for it; undefined when it never comes up or exits.
 * A fresh key per start: another process already on that port answers /v1/models with 401 or 404, so it never gets a prompt.
 */
export async function startServer(h: Host, p: Platform, m: LocalModel): Promise<Up | undefined> {
  const port = 39000 + Math.floor(Math.random() * 1000)
  const key = crypto.randomUUID()
  const child = h.spawn([serverBin(p), '-m', modelPath(p, m), '--host', '127.0.0.1', '--port', String(port), '--api-key', key, '--jinja', '-c', '4096'])
  let isOver = false
  // The loop is the child's life: drain it in the background until it ends or stop() returns it.
  void (async () => {
    try {
      while (!(await child.next()).done);
    } catch {}
    isOver = true
  })()
  const stop = () => void child.return(undefined).catch(() => {})
  const isOk = (path: string) => h.fetch(`http://127.0.0.1:${port}${path}`, { headers: auth(key) }).then(r => r.ok, () => false)
  // /health checks the key only in newer builds; /v1/models always does.
  for (let i = 0; i < 120 && !isOver; i++) {
    if ((await isOk('/health')) && (await isOk('/v1/models')) && !isOver) return { port, key, stop, isAlive: () => !isOver }
    await h.sleep(500)
  }
  stop()
  return undefined
}

/** One chat call; Qwen3 with thinking off. The reply without any <think> block, or undefined on any failure. */
export async function complete(h: Host, { port, key }: Up, m: LocalModel, system: string, text: string, maxTokens = 120): Promise<string | undefined> {
  const body = {
    messages: [{ role: 'system', content: system }, { role: 'user', content: text }],
    max_tokens: maxTokens,
    ...m.sampling,
    ...(m.family === 'qwen' ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  }
  try {
    const r = await h.fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...auth(key) }, body: JSON.stringify(body) })
    if (!r.ok) return undefined
    const s = (JSON.parse(r.text) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content
    return typeof s === 'string' ? s.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() || undefined : undefined
  } catch {
    return undefined
  }
}

/**
 * The keep-hot rule: one server for the session, for one model at a time. `keepMs` after the last call it stops:
 * 0 at once (on demand), Infinity never (always, until the session ends).
 */
export type KeepIo = { start(id: string): Promise<Up | undefined>; after(ms: number, f: () => void): { cancel(): void } }
export function keeper() {
  let srv: { id: string; up: Promise<Up | undefined>; isUp?: boolean } | undefined
  let timer: { cancel(): void } | undefined
  let busy = 0
  const stop = () => {
    timer?.cancel()
    timer = undefined
    const s = srv
    srv = undefined
    return s?.up.then(u => u?.stop())
  }
  return {
    /** io comes with each call: the caller's own clock and process, since a hook's `$` ends with the hook. */
    async use<T>(id: string, keepMs: number, io: KeepIo, f: (up: Up) => Promise<T>): Promise<T | undefined> {
      timer?.cancel()
      timer = undefined
      // Another model: the old server goes first, so two never hold memory at once.
      if (srv && srv.id !== id) await stop()
      let s = (srv ??= { id, up: io.start(id) })
      let up = await s.up
      // The server died since (a crash, killed outside): start a new one.
      if (up && up.isAlive?.() === false && srv === s) {
        s = srv = { id, up: io.start(id) }
        up = await s.up
      }
      if (!up) {
        if (srv === s) srv = undefined
        return undefined
      }
      s.isUp = true
      busy++
      try {
        return await f(up)
      } finally {
        busy--
        if (!busy && srv === s) {
          if (keepMs <= 0) stop()
          else if (keepMs !== Infinity) timer = io.after(keepMs, stop)
        }
      }
    },
    /** The model the server holds now, for the memory column. */
    loaded: () => (srv?.isUp ? srv.id : undefined),
    stop,
  }
}
