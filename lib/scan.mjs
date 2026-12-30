// Reads a plugin's files without running them. Findings are hints: code can hide what it does.
const NEEDS = {
  'fs.read': 'fs.read', 'fs.list': 'fs.read', 'fs.write': 'fs.write', 'fs.delete': 'fs.write',
  'net.fetch': 'net.fetch', 'terminal.run': 'terminal.run',
  'clipboard.readText': 'clipboard.read', 'clipboard.writeText': 'clipboard.write',
  'git.status': 'git.read', 'git.branches': 'git.read', 'git.log': 'git.read', 'git.diff': 'git.read',
  'git.stage': 'git.write', 'git.commit': 'git.write', 'git.push': 'git.write',
  secrets: 'secrets', 'settings.list': 'settings.read', 'settings.get': 'settings.read', 'settings.set': 'settings.write',
  'editor.getActiveFile': 'editor.read', 'editor.getOpenFiles': 'editor.read', 'editor.getText': 'editor.read', 'editor.getSelection': 'editor.read',
  'editor.edit': 'editor.edit', 'editor.replaceSelection': 'editor.edit', 'audio.record': 'audio.record',
}
const PRIVATE = ['fs.read', 'clipboard.read', 'secrets', 'editor.read', 'git.read', 'settings.read', 'audio.record']
const OUT = ['net.fetch', 'terminal.run', 'git.write']
const HIDDEN = [
  ['eval', /\beval\s*\(/],
  ['code built from text', /\bFunction\s*\(\s*['"`]|\bconstructor\s*\(\s*['"`]/],
  ['decoded or assembled text', /\batob\s*\(|fromCharCode|(\\x[0-9a-fA-F]{2}){8}/],
  ['minified or very long lines', /^.{1000,}$/m],
  ['the API used under another name', /[=:]\s*(?:(?:window|globalThis)\.)?whatcode\b(?!\s*[.?\w])|(?<!\bif\s*)\(\s*whatcode\s*[,)]|\bwhatcode\s*\[/],
]

const uniq = (a) => [...new Set(a)].sort()

/** `files` maps a path to its text; `permissions` are the names the manifest asks for. */
export function scan(files, permissions = []) {
  const urls = [], calls = [], hidden = []
  for (const [path, text] of Object.entries(files)) {
    for (const m of text.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s'"`<>\\)]+/g)) urls.push(m[0].slice(0, 200))
    for (const m of text.matchAll(/\bwhatcode\s*\??\.\s*([a-zA-Z]+)(?:\s*\??\.\s*([a-zA-Z]+))?/g)) calls.push(m[2] ? `${m[1]}.${m[2]}` : m[1])
    for (const [what, pattern] of HIDDEN) if (pattern.test(text)) hidden.push(`${what} in ${path}`)
  }
  const used = uniq(calls.map((c) => NEEDS[c] ?? NEEDS[c.split('.')[0]]).filter(Boolean))
  const has = new Set([...permissions, ...used])
  const reads = PRIVATE.filter((p) => has.has(p))
  const sends = OUT.filter((p) => has.has(p))
  return {
    urls: uniq(urls),
    calls: uniq(calls),
    undeclared: used.filter((p) => !permissions.includes(p)),
    unused: uniq(permissions.filter((p) => Object.values(NEEDS).includes(p) && !used.includes(p))),
    risky: reads.length && sends.length ? [`can read (${reads.join(', ')}) and send (${sends.join(', ')})`] : [],
    hidden: uniq(hidden),
  }
}

/** What `now` has that `before` did not. */
export function added(before, now) {
  const out = {}
  for (const key of ['urls', 'calls', 'permissions', 'undeclared', 'risky', 'hidden']) {
    const fresh = (now[key] ?? []).filter((x) => !(before[key] ?? []).includes(x))
    if (fresh.length) out[key] = fresh
  }
  return out
}
