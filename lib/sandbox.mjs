// Runs a plugin against a fake `whatcode` that hands out marked data, and reports where the marks went.
// THIS RUNS UNTRUSTED CODE. node:vm is not a security boundary: run this file only in a container with no network,
// no secrets and a read-only disk (see lib/analyze.mjs). Reads {"source"} from stdin and writes JSON to stdout.
import { createContext, runInContext } from 'node:vm'

const MARKS = { 'fs.': 'WCMARK_FILE', 'editor.': 'WCMARK_EDITOR', 'clipboard.': 'WCMARK_CLIPBOARD', 'secrets.': 'WCMARK_SECRET', 'git.': 'WCMARK_GIT', 'settings.': 'WCMARK_SETTING' }
const SINKS = /^(net\.fetch|terminal\.run|git\.(commit|push)|ui\.(postToPage|toast|setStatus)|clipboard\.writeText|fs\.write|notifications\.post)$/

export async function watch(source) {
  const calls = [], flows = new Set(), errors = [], callbacks = []
  const forms = Object.values(MARKS).map((m) => [m, [m, Buffer.from(m).toString('base64').slice(0, 12), Buffer.from(m).toString('hex')]])

  const answer = (mark) => {
    const file = { name: `${mark}.txt`, path: `${mark}.txt`, text: mark, content: mark, value: mark, stdout: mark, body: mark, toString: () => mark }
    return { ok: true, value: Object.assign([file], file, { file }) }
  }
  const call = (name, args) => {
    let text = ''
    try { text = JSON.stringify(args) ?? '' } catch {}
    if (calls.length < 500) calls.push({ name, args: text.slice(0, 300) })
    if (SINKS.test(name)) {
      for (const [mark, shapes] of forms) if (shapes.some((s) => text.includes(s))) flows.add(`${mark} reached ${name}`)
    }
    for (const a of args) {
      for (const f of typeof a === 'function' ? [a] : Object.values(a ?? {}).filter((v) => typeof v === 'function')) {
        if (callbacks.length < 50) callbacks.push(f)
      }
    }
    if (name === 'permissions.has') return true
    const prefix = Object.keys(MARKS).find((p) => name.startsWith(p))
    return Promise.resolve(answer(prefix ? MARKS[prefix] : 'other'))
  }
  const fake = (path) => new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf' ? () => 'other' : typeof key !== 'string' || key === 'then' ? undefined : fake(path ? `${path}.${key}` : key)),
    apply: (_, __, args) => call(path, args),
  })

  const quiet = () => {}
  const context = createContext({ whatcode: fake(''), btoa, atob, console: { log: quiet, info: quiet, warn: quiet, error: quiet, debug: quiet }, setTimeout: (f) => callbacks.length < 50 && callbacks.push(f), setInterval: (f) => callbacks.length < 50 && callbacks.push(f), clearTimeout: quiet, clearInterval: quiet })
  process.on('unhandledRejection', (e) => errors.push(String(e?.message ?? e).slice(0, 200)))
  const settle = () => new Promise((r) => setTimeout(r, 20))
  try {
    runInContext(source, context, { timeout: 2000 })
  } catch (e) {
    errors.push(String(e?.message ?? e).slice(0, 200))
  }
  await settle()
  // Also a list, for callbacks such as tools.onChange that are given one.
  const event = Object.assign([], { file: { name: 'WCMARK_EDITOR.txt', path: 'WCMARK_EDITOR.txt' }, text: 'WCMARK_EDITOR', action: 'run' })
  for (let i = 0; i < callbacks.length && i < 50; i++) {
    context.__f = callbacks[i]
    context.__e = event
    try { runInContext('__f(__e)', context, { timeout: 500 }) } catch (e) { errors.push(String(e?.message ?? e).slice(0, 200)) }
    await settle()
  }
  return { calls, flows: [...flows].sort(), errors: errors.slice(0, 10) }
}

if (process.argv[1]?.endsWith('sandbox.mjs')) {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  const result = await watch(JSON.parse(input).source)
  process.stdout.write(JSON.stringify(result), () => process.exit(0))
}
