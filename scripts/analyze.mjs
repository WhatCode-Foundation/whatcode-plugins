// Run by .github/workflows/analyze.yml: comments on a submission, or looks at new versions of listed plugins.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze, code } from '../lib/analyze.mjs'
import { look } from '../lib/build.mjs'
import { readRecords } from '../lib/data.mjs'
import { github } from '../lib/github.mjs'
import { added } from '../lib/scan.mjs'
import { repoOf } from '../lib/submit.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const token = process.env.GITHUB_TOKEN
const client = github({ token })

async function api(path, body) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'whatcode-plugins' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`POST ${path}: ${response.status}`)
}

const manifestOf = async (slug, tag) => JSON.parse((await client.manifest(slug, tag ?? null)).replace(/^\uFEFF/, ''))

async function submission(issue) {
  const slug = repoOf(issue.body)
  if (!slug) return
  const { entry } = await look(client, slug)
  const { report } = await analyze(client, slug, entry, await manifestOf(slug, entry.tag), token)
  await api(`issues/${issue.number}/comments`, { body: report })
}

async function updates() {
  mkdirSync(join(root, 'analysis'), { recursive: true })
  for (const { entry } of readRecords(root)) {
    try {
      const file = join(root, 'analysis', `${entry.id}.json`)
      let before = null
      try { before = JSON.parse(readFileSync(file, 'utf8')) } catch {}
      // A release or tag is looked at once. The default branch can change at any time, so every time.
      if (before && entry.tag && before.tag === entry.tag) continue
      const result = await analyze(client, entry.repo, entry, await manifestOf(entry.repo, entry.tag), token)
      const fresh = before ? added(before.found, result.found) : null
      if (fresh && Object.keys(fresh).length) {
        const list = Object.entries(fresh).map(([k, v]) => `- New ${k}: ${v.slice(0, 30).map(code).join(', ')}`).join('\n')
        await api('issues', { title: `Review an update of ${entry.id}`, body: `${code(entry.repo)} changed (${code(before.tag ?? 'default branch')} to ${code(entry.tag ?? 'default branch')}).\n\n${list}\n\n${result.report}`.slice(0, 65_000) })
      }
      writeFileSync(file, `${JSON.stringify({ tag: entry.tag ?? null, found: result.found }, null, 1)}\n`)
    } catch (e) {
      console.error(`${entry.repo}: ${e.message}`)
    }
  }
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'inherit' })
  git('add', '-A', 'analysis')
  try {
    git('diff', '--cached', '--quiet')
  } catch {
    git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', 'Record what listed plugins do.')
    git('pull', '--rebase', 'origin', 'main')
    git('push', 'origin', 'HEAD:main')
  }
}

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
if (event.issue) await submission(event.issue)
else await updates()
