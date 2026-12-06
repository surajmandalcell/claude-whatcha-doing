import { expect, test } from 'claude-code/testing'

import { callCustom, configPath, customOf, endpoint, parseJsonc, readConfig, TEMPLATE, type CustomModel } from '../hooks/custom'

const noEnv = async () => undefined
// The template with one block uncommented the way an editor's Cmd+/ does it: drop the first "// " of each line, { to }.
const uncomment = (from: string) => {
  const ls = TEMPLATE.split('\n')
  let i = ls.findIndex(l => l.includes(from))
  while (ls[i]!.trim() !== '// {') i++
  for (; !ls[i]!.includes('// },'); i++) ls[i] = ls[i]!.replace('// ', '')
  ls[i] = ls[i]!.replace('// ', '')
  return ls.join('\n')
}

test('template: no note sits inside a block, so an uncommented block has no comments left', () => {
  for (const from of ['OpenRouter', 'Cloudflare']) {
    const text = uncomment(from)
    const block = text.slice(text.indexOf('    {'), text.indexOf('    },') + 6)
    expect(block).not.toContain('//')
  }
  // Each optional line, uncommented, is one valid field.
  for (const l of TEMPLATE.split('\n').filter(l => l.startsWith('//   "'))) expect(Object.keys(parseJsonc(`{${l.replace("// ", "")}}`) as object)).toHaveLength(1)
})

test('jsonc: comments, trailing commas and // inside a URL string', () => {
  expect(parseJsonc('{ /* a */ "u": "https://x.ai/v1", // b\n "n": [1, 2,], }')).toEqual({ u: 'https://x.ai/v1', n: [1, 2] })
  expect(() => parseJsonc('{\n  "a": 1\n  "b": 2\n}')).toThrow('expected , or }')
  try { parseJsonc('{\n  "a": 1\n  "b": 2\n}') } catch (e) { expect((e as { line: number }).line).toBe(3) }
})

test('config: untouched template is no models and no error; a broken file names its line', async () => {
  expect(await readConfig(TEMPLATE, noEnv)).toEqual({ models: [] })
  expect(await readConfig('', noEnv)).toEqual({ models: [] })
  expect((await readConfig('{\n "models": [\n  { "provider": "openrouter" \n  "model": "x" }\n ]\n}', noEnv)).error).toBe('models.jsonc line 4: expected , or }')
  expect((await readConfig('{}', noEnv)).error).toBe('models.jsonc: needs a "models": [ ... ] list')
  expect((await readConfig('{ "models": {} }', noEnv)).error).toBe('models.jsonc: needs a "models": [ ... ] list')
})

test('config: an uncommented block with the template key still needs a key; the cloudflare one also needs its account', async () => {
  expect((await readConfig(uncomment('OpenRouter'), noEnv)).models.map(m => [m.name, m.error])).toEqual([['GPT-4o mini', 'needs key']])
  const cf = uncomment('Cloudflare').replace('PASTE-YOUR-API-TOKEN', 'tok')
  expect((await readConfig(cf, noEnv)).models[0]!.error).toBe('needs accountId')
})

test('config: each entry checked on its own, with a short reason', async () => {
  const entries = [
    { provider: 'openrouter', model: 'a', key: 'k' },
    { provider: 'cloudflare', model: 'b', key: 'k', baseUrl: 'https://gateway.ai.cloudflare.com/v1/acc/gw/workers-ai/v1/' },
    { provider: 'cloudflare', model: 'c', keyEnv: 'CF_TOKEN', accountId: 'acc' },
    { provider: 'openrouter', model: 'd', keyEnv: 'UNSET_ONE' },
    { provider: 'openai', model: 'e', key: 'k' },
    { provider: 'openrouter', key: 'k' },
    { provider: 'openrouter', model: 'a', key: 'k' },
    { provider: 'openrouter', model: 'f', key: 'k', temperature: 3 },
    'oops',
  ]
  const env = async (n: string) => (n === 'CF_TOKEN' ? 'secret' : undefined)
  const c = await readConfig(JSON.stringify({ models: entries }), env)
  expect(c.models.map(m => m.error ?? 'ok')).toEqual(['ok', 'ok', 'ok', 'env UNSET_ONE unset', 'provider: openrouter or cloudflare', 'needs model', 'same name twice', 'bad temperature', 'not a { } block'])
  // A wrong provider names the right one when the model id or key gives it away.
  const hints = await readConfig(JSON.stringify({ models: [
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning:free', key: 'sk-or-v1-x' },
    { provider: 'workers', model: '@cf/meta/llama-3.1-8b-instruct', key: 'k' },
  ] }), env)
  expect(hints.models.map(m => m.error)).toEqual(['provider: use openrouter', 'provider: use cloudflare'])
  expect(c.models[2]!.key).toBe('secret')
  expect(endpoint(c.models[1]!)).toBe('https://gateway.ai.cloudflare.com/v1/acc/gw/workers-ai/v1/chat/completions')
  expect(endpoint(c.models[2]!)).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/v1/chat/completions')
  expect(endpoint(c.models[0]!)).toBe('https://openrouter.ai/api/v1/chat/completions')
  // A picked name that is gone: nothing, unless the caller asked for the first usable one.
  expect(customOf(c, 'gone')).toBeUndefined()
  expect(customOf(c, 'gone', true)?.name).toBe('a')
  expect(configPath('linux', { home: '/home/me' })).toBe('/home/me/.config/whatcha-doing/models.jsonc')
  expect(configPath('win', { appData: 'C:\\Users\\me\\AppData\\Roaming' })).toBe('C:/Users/me/AppData/Roaming/whatcha-doing/models.jsonc')
  expect(configPath('mac', {})).toBeUndefined()
  expect(configPath('linux', { xdg: 'rel/cfg', home: '/home/me' })).toBe('/home/me/.config/whatcha-doing/models.jsonc')
})

const M: CustomModel = { name: 'mini', provider: 'openrouter', model: 'openai/gpt-4o-mini', key: 'sk-or-v1-abc' }
const reply = (status: number, text: string, headers: Record<string, string> = {}) => ({
  fetch: async () => ({ status, ok: status < 300, headers, text }),
  sleep: () => new Promise<void>(() => {}),
})
const call = (io: Parameters<typeof callCustom>[4]) => callCustom(M, 'sys', 'hi', 120, io)

test('calls: a model that must think gets asked again with thoughts hidden', async () => {
  const sent: unknown[] = []
  const io = {
    fetch: async (_: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as { reasoning: unknown }
      sent.push(b.reasoning)
      return 'exclude' in (b.reasoning as object)
        ? { status: 200, ok: true, headers: {}, text: JSON.stringify({ choices: [{ message: { content: 'Fixing login.' } }] }) }
        : { status: 400, ok: false, headers: {}, text: '{"error":{"message":"Reasoning is mandatory for this endpoint and cannot be disabled."}}' }
    },
    sleep: () => new Promise<void>(() => {}),
  }
  expect(await call(io)).toEqual({ text: 'Fixing login.' })
  expect(sent).toEqual([{ enabled: false }, { exclude: true }])
})

test('calls: the reply text, or a plain reason for every way it fails, never the key', async () => {
  const ok = (content: unknown, extra = {}) => JSON.stringify({ choices: [{ message: { content, ...extra } }] })
  expect(await call(reply(200, ok('<think>hmm</think> Fixing login.')))).toEqual({ text: 'Fixing login.' })
  expect(await call(reply(200, ok([{ text: 'a' }, { text: 'b' }])))).toEqual({ text: 'ab' })
  expect(await call(reply(200, ok('  ')))).toEqual({ error: 'the reply was empty' })
  const thinking = { error: 'the model used all its tokens thinking; raise maxTokens or pick another model' }
  expect(await call(reply(200, ok(null, { reasoning: 'thinking…' })))).toEqual(thinking)
  // OpenRouter's nemotron :free, thoughts hidden: content null, cut at the limit.
  expect(await call(reply(200, JSON.stringify({ choices: [{ message: { content: null }, finish_reason: 'length' }] })))).toEqual(thinking)
  const cf = { ...M, provider: 'cloudflare', model: '@cf/deepseek-ai/deepseek-v4.1-flash-1017' }
  expect(await callCustom(cf, 's', 'h', 1, reply(403, '{"errors":[{"message":"AiError: Model is not available on the Workers Free plan"}]}'))).toEqual({ error: 'Cloudflare said no (403): Model is not available on the Workers Free plan' })
  expect(await callCustom({ ...cf, model: 'deepseek-ai/deepseek-v4.1-flash-1017' }, 's', 'h', 1, reply(402, '{"errors":[{"message":"Insufficient unified billing credits."}]}'))).toEqual({ error: 'Cloudflare: paid model, no credits (402): free models start with @cf/' })
  expect(await call(reply(200, JSON.stringify({ choices: [] })))).toEqual({ error: 'the reply had no answer in it' })
  expect(await call(reply(200, '<html>'))).toEqual({ error: 'the reply was not JSON' })
  expect(await call(reply(401, JSON.stringify({ error: { message: 'No auth for sk-or-v1-abc' } })))).toEqual({ error: 'OpenRouter refused the key (401): No auth for ***' })
  expect(await call(reply(402, '{"error":{"message":"Insufficient credits"}}'))).toEqual({ error: 'OpenRouter: no credits left (402): Insufficient credits' })
  expect(await call(reply(404, ''))).toEqual({ error: 'model not found (404): openai/gpt-4o-mini' })
  expect(await call(reply(429, '', { 'retry-after': '60' }))).toEqual({ error: 'rate limited, try again in 60 s (429)' })
  expect(await callCustom({ ...M, provider: 'cloudflare' }, 's', 'h', 1, reply(500, '{"errors":[{"message":"Internal"}]}'))).toEqual({ error: 'Cloudflare error (500): Internal' })
  expect(await call({ fetch: () => Promise.reject(new Error('ENOTFOUND')), sleep: () => new Promise<void>(() => {}) })).toEqual({ error: 'no network' })
  expect(await call({ fetch: () => new Promise(() => {}), sleep: async () => {} })).toEqual({ error: 'timed out after 30 s' })
  expect(await callCustom({ ...M, error: 'needs key' }, 's', 'h', 1, reply(200, ''))).toEqual({ error: 'models.jsonc: mini: needs key' })
})
