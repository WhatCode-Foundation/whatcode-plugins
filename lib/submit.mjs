// The checks of a "List a plugin" issue and the report about it. Everything from the issue and the plugin's repository
// is untrusted: it is only read, never run, and is shown inside code spans so that it cannot mention or link anyone.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { look } from './build.mjs'
import { readConfig } from './config.mjs'
import { readRecords } from './data.mjs'
import { Gone } from './github.mjs'
import { PERMISSIONS } from './permissions.mjs'
import { readLists, slugOf } from './urls.mjs'

export const PROOF = '.whatcode-owner'
export const HEADING = '### Repository URL'
export const MARK = '<!-- whatcode-submission '

export const isAccept = (body) => /^\s*(accept|accepted|approve|approved)[\s.!]*$/i.test(body ?? '')
export const isRecheck = (body) => /^\s*(recheck|check again)[\s.!]*$/i.test(body ?? '')

/** The reason in "reject: why", '' when none is given, or null when the comment does not reject. */
export function rejectReason(body) {
  const m = /^\s*reject(?:ed)?\s*(?::([\s\S]*))?$/i.exec(body ?? '')
  return m ? (m[1] ?? '').trim() : null
}

/** `owner/name` from the body of an issue made with the form, or null. */
export function repoOf(body) {
  const after = (body ?? '').split(HEADING)[1]
  const line = after?.trim().split('\n')[0].trim().replace(/\/+$/, '').replace(/\.git$/i, '')
  return line ? slugOf(line) : null
}

const code = (value) => {
  const clean = String(value).replace(/[`\r\n|\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim()
  return clean ? `\`${clean.slice(0, 500)}\`` : '(none)'
}

/** Whether the file parses as a script or as a module. `node --check` reads it without running it. */
export function parses(source) {
  const dir = mkdtempSync(join(tmpdir(), 'main-'))
  try {
    return ['main.cjs', 'main.mjs'].some((name) => {
      writeFileSync(join(dir, name), source)
      return spawnSync(process.execPath, ['--check', join(dir, name)], { timeout: 30_000 }).status === 0
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A file of the repository, or null when it is not there. */
async function optional(client, slug, ref, path) {
  try {
    return await client.file(slug, ref, path)
  } catch (e) {
    if (e instanceof Gone) return null
    throw e
  }
}

function sdkIn(source) {
  try {
    const p = JSON.parse(source)
    return Boolean(p?.dependencies?.['whatcode-plugin-sdk'] ?? p?.devDependencies?.['whatcode-plugin-sdk'])
  } catch {
    return false
  }
}

/** Every check of a submission, in the order they are made. The report has a line for each, run or not. */
export const CHECKS = [
  'Repository address',
  'Not listed yet',
  'Releases, tags and plugin.json',
  'Plugin id is free',
  'Ownership',
  'Main file is there',
  'Main file is valid JavaScript',
  '`whatcode-plugin-sdk` in package.json',
  'Release or tag',
]
const [ADDRESS, NEW, MANIFEST, ID, OWNER, MAIN, SYNTAX, SDK, TAG] = CHECKS

/** `{ errors, warnings, labels, report, checkLog, repo }` for the issue that [author] wrote. Throws Unavailable when GitHub cannot answer; the error then has the `checkLog` so far. */
export async function inspect(root, client, body, author) {
  const results = new Map()
  let current = ADDRESS
  const note = (icon, name, text) => results.set(name, `${icon} **${name}**: ${text}`)
  const pass = (name, text) => note('✅', name, text)
  const fail = (name, text) => {
    errors.push(text)
    note('❌', name, text)
  }
  const warn = (name, text) => {
    warnings.push(text)
    note('⚠️', name, text)
  }
  const checkLog = () => `### Check log\n\n${CHECKS.map((n) => `- ${results.get(n) ?? `⏭️ **${n}**: not run`}`).join('\n')}`
  const errors = []
  const warnings = []
  const labels = []
  const slug = repoOf(body)
  const done = (details = '', hash = '') => {
    labels.push(errors.length ? 'checks-failed' : 'checks-passed')
    const report = [
      errors.length ? '## ❌ The checks failed' : '## ✅ The checks passed',
      checkLog(),
      details,
      errors.length
        ? 'Fix these, then comment `recheck`.'
        : 'A maintainer can now comment `accept` to list it. If anything here is wrong, fix it in your repository and comment `recheck`.',
      `${MARK}${errors.length ? 'failed' : hash} -->`,
    ]
    return { errors, warnings, labels, report: report.filter(Boolean).join('\n\n'), checkLog: checkLog(), repo: slug }
  }

  async function run() {
    if (!slug) {
      fail(ADDRESS, 'The repository URL must look like `https://github.com/owner/name`.')
      return done()
    }
    pass(ADDRESS, code(slug))

    current = NEW
    const { repos } = readLists(root, readConfig(root))
    if (repos.some((r) => r.toLowerCase() === slug.toLowerCase())) fail(NEW, `${code(slug)} is already listed.`)
    else pass(NEW, 'it is not in the list.')

    current = MANIFEST
    let record
    try {
      record = await look(client, slug)
    } catch (e) {
      if (!(e instanceof Gone)) throw e
      fail(MANIFEST, code(e.message))
      return done()
    }
    const { entry, versions } = record
    const ref = entry.tag ?? null
    pass(MANIFEST, `${versions.length} found; plugin.json ${ref ? `at ${code(ref)}` : 'on the default branch'} is valid.`)

    current = ID
    const holder = readRecords(root).find((r) => r.entry.id === entry.id && r.entry.repo.toLowerCase() !== slug.toLowerCase())
    if (holder) fail(ID, `The id ${code(entry.id)} already belongs to ${code(holder.entry.repo)}.`)
    else pass(ID, `no other repository has ${code(entry.id)}.`)

    current = OWNER
    if (slug.split('/')[0].toLowerCase() === author.toLowerCase()) pass(OWNER, 'the repository is under your account.')
    else {
      const proof = await optional(client, slug, null, PROOF)
      const names = (proof ?? '').split('\n').map((l) => l.trim().replace(/^@/, '').toLowerCase())
      if (names.includes(author.toLowerCase())) pass(OWNER, `\`${PROOF}\` names you.`)
      else fail(OWNER, `You are not the owner of this repository. Add a file \`${PROOF}\` with your username, ${code(author)}, to its default branch.`)
    }

    // The manifest was just read and checked, so this is JSON.
    current = MAIN
    const raw = JSON.parse((await client.manifest(slug, ref)).replace(/^\uFEFF/, ''))
    const main = raw.main.trim().replace(/^\.\//, '')
    const source = await optional(client, slug, ref, main)
    if (source === null) {
      if (entry.build) warn(MAIN, `${code(main)} is not in the repository; it is expected from the build, so it was not checked.`)
      else fail(MAIN, `The main file ${code(main)} is not there${ref ? ` at the tag ${code(ref)}` : ''}.`)
    } else {
      pass(MAIN, code(main))
      current = SYNTAX
      if (parses(source)) pass(SYNTAX, 'it parses. It was not run.')
      else fail(SYNTAX, `The main file ${code(main)} is not valid JavaScript.`)
    }

    current = SDK
    const pkg = await optional(client, slug, ref, 'package.json')
    if (pkg === null || !sdkIn(pkg)) {
      warn(SDK, '`package.json` does not list `whatcode-plugin-sdk`.')
      labels.push('no-sdk')
    } else pass(SDK, 'it is listed.')

    current = TAG
    if (ref) pass(TAG, `${code(ref)} is listed.`)
    else warn(TAG, 'There is no release or tag, so the default branch is listed and can change at any time.')
    if (entry.permissions.some((p) => p.strong)) labels.push('strong-permissions')
    if (entry.build) labels.push('builds-from-source')

    const reasons = new Map((raw.permissions ?? []).map((p) => [String(p.name).trim(), p.reason]))
    const rows = [
      ['Repository', code(slug)],
      ['Id', code(entry.id)],
      ['Name', code(entry.name)],
      ['Version in plugin.json', code(entry.version)],
      ['Listed tag', ref ? code(ref) : 'default branch'],
      ['All releases and tags', versions.length ? code(versions.map((v) => v.tag).join(', ')) : '(none)'],
      ['Author', code(entry.author)],
      ['Description', code(entry.description)],
      ['Tags', code(entry.tags.join(', '))],
      ['API', code(raw.api)],
      ['Main file', code(main)],
      ['Starts on', code((raw.activation ?? []).join(', '))],
      ['Commands', code((raw.commands ?? []).map((c) => `${c.title} (${c.id})`).join(', '))],
      ['Contributes', code(Object.keys(raw.contributes ?? {}).join(', '))],
      ['Needs other plugins', code((raw.prerequisites ?? []).join?.(', ') ?? '')],
      ['Changes screens', code((raw.alters ?? []).join?.(', ') ?? '')],
      ['Build command', entry.build ? code(raw.source.build) : '(none)'],
    ]
    const permissions = entry.permissions.map(
      (p) => `| ${PERMISSIONS[p.name].title} (\`${p.name}\`)${p.strong ? ' ⚠️' : ''} | ${code(p.scope.join(', '))} | ${p.mode} | ${code(reasons.get(p.name) ?? '')} |`,
    )
    const details = [
      '### What will be listed',
      `| | |\n|---|---|\n${rows.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}`,
      '### Permissions',
      permissions.length ? `| Permission | Scope | Mode | Reason |\n|---|---|---|---|\n${permissions.join('\n')}` : 'None.',
      'The list re-reads the repository every six hours, so later versions appear without a new issue.',
    ].join('\n\n')
    // A maintainer accepts what the report showed. A different hash means it changed since.
    const hash = createHash('sha256').update(details).digest('hex').slice(0, 16)
    return done(details, hash)
  }

  try {
    return await run()
  } catch (e) {
    note('❌', current, `could not finish. ${code(e.message)}`)
    e.checkLog = checkLog()
    throw e
  }
}

