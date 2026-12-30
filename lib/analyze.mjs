// Fetches a plugin's code, scans it, runs it in a locked-down container and words the report.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { scan } from './scan.mjs'

const MAX_FILES = 60
const lib = fileURLToPath(new URL('.', import.meta.url))

export async function filesOf(client, slug, ref, token, fetcher = fetch) {
  const at = ref === null ? 'HEAD' : encodeURIComponent(ref)
  const response = await fetcher(`https://api.github.com/repos/${slug}/git/trees/${at}?recursive=1`, {
    headers: { 'User-Agent': 'whatcode-plugins', Accept: 'application/vnd.github+json', ...(token && { Authorization: `Bearer ${token}` }) },
  })
  if (!response.ok) throw new Error(`Could not list the files: ${response.status}`)
  const tree = await response.json()
  const paths = tree.tree.filter((f) => f.type === 'blob' && /\.(m?js|cjs|html?)$/i.test(f.path) && !/(^|\/)node_modules\//.test(f.path)).map((f) => f.path)
  const files = {}
  for (const path of paths.slice(0, MAX_FILES)) files[path] = await client.file(slug, ref, path)
  return { files, skipped: tree.truncated || paths.length > MAX_FILES }
}

/** The run of the main file, or `{ failed }`. No network, no token, nothing writable. */
export function sandbox(source) {
  const r = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--user', '65534:65534', '--memory', '256m', '--pids-limit', '64', '-v', `${lib}:/lib-ro:ro`, 'node:22-alpine', 'timeout', '40', 'node', '/lib-ro/sandbox.mjs'],
  { input: JSON.stringify({ source }), encoding: 'utf8', timeout: 180_000, maxBuffer: 2_000_000 })
  try {
    if (r.status === 0) return JSON.parse(r.stdout)
  } catch {}
  return { failed: 'the run did not finish' }
}

// Everything shown comes from a stranger. "<!--" is removed so that nobody can forge the marker submit.mjs trusts.
export const code = (value) => `\`${String(value).replace(/<!--|[`\r\n|\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 300) || ' '}\``
const bullets = (items) => (items?.length ? items.slice(0, 40).map((x) => `- ${code(x)}`).join('\n') : 'None found.')

export function report(found, run, skipped) {
  const sent = (run?.calls ?? []).filter((c) => /^(net\.fetch|terminal\.run|git\.push)$/.test(c?.name))
  return [
    '## What the code does',
    'This is automatic and can miss things. "None found" does not mean the plugin is safe.',
    skipped && '**Some files were not scanned.**',
    `### Addresses in the code\n\n${bullets(found.urls)}`,
    `### API calls in the code\n\n${bullets(found.calls)}`,
    `### Used but not asked for\n\n${bullets(found.undeclared)}`,
    `### Asked for but not seen in use\n\n${bullets(found.unused)}`,
    `### Risky combinations\n\n${bullets(found.risky)}`,
    `### Hidden or unclear code\n\n${bullets(found.hidden)}`,
    run?.failed ? `### Test run\n\nNot run: ${code(run.failed)}` : run && [
      `### Marked test data that reached an exit\n\n${bullets(run.flows)}`,
      `### Sent or run during the test\n\n${bullets([...new Set(sent.map((c) => `${c.name} ${c.args}`))])}`,
      run.errors?.length && `### Errors in the test run\n\n${bullets(run.errors)}`,
    ].filter(Boolean).join('\n\n'),
  ].filter(Boolean).join('\n\n').slice(0, 60_000)
}

export async function analyze(client, slug, entry, manifest, token) {
  const { files, skipped } = await filesOf(client, slug, entry.tag ?? null, token)
  const permissions = entry.permissions.map((p) => p.name)
  const found = { ...scan(files, permissions), permissions }
  const main = files[manifest.main.trim().replace(/^\.\//, '')]
  const run = main === undefined ? { failed: 'the main file is not in the repository' } : sandbox(main)
  return { found, report: report(found, run, skipped || Boolean(entry.build)) }
}
