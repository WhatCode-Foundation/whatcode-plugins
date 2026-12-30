// Run by .github/workflows/submit.yml for issues and their comments. Reads the event from the file GitHub writes, so
// nothing from an issue ever reaches a shell.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../lib/build.mjs'
import { readConfig } from '../lib/config.mjs'
import { github } from '../lib/github.mjs'
import { HEADING, inspect, isAccept, isRecheck, MARK, rejectReason } from '../lib/submit.mjs'
import { openList, readLists, rollOver } from '../lib/urls.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const token = process.env.GITHUB_TOKEN
const repo = process.env.GITHUB_REPOSITORY
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
const { issue, comment } = event
const client = github({ token })
const OURS = ['submission', 'checks-passed', 'checks-failed', 'no-sdk', 'strong-permissions', 'builds-from-source', 'listed', 'rejected']

async function api(method, path, body) {
  const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'whatcode-plugins' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
  return response.status === 204 ? null : response.json()
}

const say = (body) => api('POST', `issues/${issue.number}/comments`, { body })

async function label(names) {
  const kept = issue.labels.map((l) => l.name).filter((n) => !OURS.includes(n))
  // Setting labels that do not exist yet creates them.
  await api('PUT', `issues/${issue.number}/labels`, { labels: [...kept, 'submission', ...names] })
}

/** The hash in the newest report of the bot. Only the bot's own comments count, so nobody can write one. */
async function shownHash() {
  let hash = null
  for (let page = 1; page <= 20; page++) {
    const found = await api('GET', `issues/${issue.number}/comments?per_page=100&page=${page}`)
    for (const c of found) {
      if (c.user?.login !== 'github-actions[bot]') continue
      const at = c.body.lastIndexOf(MARK)
      if (at >= 0) hash = c.body.slice(at + MARK.length).split(' ')[0]
    }
    if (found.length < 100) break
  }
  return hash
}

const git = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'inherit' })

/** Adds the address, rebuilds the lists and pushes. Starts again from main when someone else pushed first. */
async function list(slug) {
  git('config', 'user.name', 'github-actions[bot]')
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
  for (let attempt = 1; ; attempt++) {
    git('fetch', 'origin', 'main')
    git('reset', '--hard', 'origin/main')
    const config = readConfig(root)
    if (!readLists(root, config).repos.some((r) => r.toLowerCase() === slug.toLowerCase())) {
      rollOver(root, config)
      appendFileSync(join(root, 'urls', openList(root)), `https://github.com/${slug}\n`)
      await build(root, client, console.log)
      git('add', '-A', 'data', 'urls', 'README.md')
      git('commit', '-m', `List ${slug}.`)
    }
    try {
      git('push', 'origin', 'HEAD:main')
      return
    } catch (e) {
      if (attempt >= 5) throw e
    }
  }
}

async function reject(reason) {
  if (!reason) return say('Give a reason, like `reject: it sends private data to a server`.')
  await label(['rejected'])
  await say(`## Rejected\n\n${reason}`)
  await api('PATCH', `issues/${issue.number}`, { state: 'closed', state_reason: 'not_planned' })
}

const runLink = `[Full log of this run](${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID})`
let checkLog = ''

async function main() {
  if (issue.pull_request || issue.state !== 'open' || !issue.body?.includes(HEADING)) return
  if (comment) {
    const reason = rejectReason(comment.body)
    const decides = isAccept(comment.body) || reason !== null
    if (!decides && !isRecheck(comment.body)) return
    // Its author may ask for another check; only someone with write access may also accept or reject.
    if (decides || comment.user.login !== issue.user.login) {
      const { permission } = await api('GET', `collaborators/${encodeURIComponent(comment.user.login)}/permission`)
      if (!['admin', 'write'].includes(permission)) return
    }
    if (reason !== null) return reject(reason)
  }
  const result = await inspect(root, client, issue.body, issue.user.login)
  checkLog = result.checkLog
  console.log(checkLog)
  const accept = comment && isAccept(comment.body)
  if (accept && !result.errors.length && result.report.includes(`${MARK}${await shownHash()} -->`)) {
    await list(result.repo)
    await label([...result.labels, 'listed'])
    await say(`Listed. Thank you! It shows up in the app and on the website shortly.\n\n${checkLog}\n\n${runLink}`)
    await api('PATCH', `issues/${issue.number}`, { state: 'closed', state_reason: 'completed' })
    return
  }
  await label(result.labels)
  const changed = accept && !result.errors.length
  await say((changed ? '**Not listed yet:** the plugin changed since the last report. Read this one, then comment `accept` again.\n\n' : '') + `${result.report}\n\n${runLink}`)
}

try {
  await main()
} catch (e) {
  console.error(e)
  const failed = 'The check could not finish, so nothing was listed. Comment `recheck`, or `accept` again, in a few minutes.'
  await say([failed, e.checkLog ?? checkLog, runLink].filter(Boolean).join('\n\n'))
  process.exit(1)
}
