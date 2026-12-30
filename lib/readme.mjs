// README.md keeps a count of the registered plugins and the five that were added last. Only the part between the two
// markers is written here; everything else in the file is for people to edit. No dates: the same records and lists
// always give the same bytes, so a rebuild with nothing new commits nothing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const START = '<!-- registry:start -->'
export const END = '<!-- registry:end -->'
export const RECENT = 5

const HEAD = `# WhatCode plugins

The list of plugins that WhatCode can find and install. Each one is a public GitHub repository with a \`plugin.json\`.
To list yours, [open a "List a plugin" issue](https://github.com/WhatCode-Foundation/whatcode-plugins/issues/new?template=add-plugin.yml). Pull requests are not accepted and are closed automatically.

## Listing your plugin

1. Your repository must be public, with a valid \`plugin.json\` and its main JavaScript file. Listing \`whatcode-plugin-sdk\` in \`package.json\` is recommended; without it you only get a \`no-sdk\` label.
2. If the repository is not under your own account, add a file called \`.whatcode-owner\` to its default branch with your GitHub username in it.
3. Open the issue and enter your repository's address.
4. A bot checks it once and replies with everything that would be listed: id, name, version, releases, commands, permissions with their reasons, build command and more. The reply also logs every check: passed, failed, warning or not run.
5. If a check fails, fix it and comment \`recheck\`. Editing the issue does not start a check by itself.
6. A maintainer accepts or rejects it. Once listed, new versions appear within about six hours, with no new issue.

To change or remove a listing, open a blank issue.

## Comments

| Comment | Who | What happens |
| --- | --- | --- |
| \`recheck\` | The issue's author or a maintainer | The checks run again |
| \`accept\` or \`approve\` | A maintainer | The checks run again and the plugin is listed. If it changed since the last report, the new report has to be accepted |
| \`reject: the reason\` | A maintainer | The reason is posted and the issue is closed |

Capital letters do not matter. A maintainer is anyone with write access to this repository.

The bot checks that the files are valid. It does not run the plugin, so it cannot tell whether it works or is safe.

`

const escape = (text) => String(text).replace(/[\\`*_{}[\]<>()#+!|~]/g, '\\$&').replace(/[\r\n]+/g, ' ')

/** The text between the markers. `records` are what is listed; `order` is every listed `owner/name`, oldest first. */
export function section(records, order) {
  const byRepo = new Map(records.map((r) => [r.entry.repo.toLowerCase(), r.entry]))
  const added = order.map((slug) => byRepo.get(slug.toLowerCase())).filter(Boolean)
  const count = added.length
  const lines = [`**${count}** ${count === 1 ? 'plugin is' : 'plugins are'} registered.`, '']
  if (count) {
    lines.push(`## Last ${RECENT} added`, '', '| Plugin | Version | Author | Repository |', '| --- | --- | --- | --- |')
    for (const e of added.slice(-RECENT).reverse()) {
      const name = e.stale ? `${escape(e.name)} (unavailable)` : escape(e.name)
      lines.push(`| ${name} | ${escape(e.version)} | ${escape(e.author || '-')} | [${escape(e.repo)}](https://github.com/${e.repo}) |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

const readme = (root) => join(root, 'README.md')

/** `text` with the part between the markers replaced by `body`, or null when the markers are not both there. */
function replace(text, body) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < start) return null
  return `${text.slice(0, start + START.length)}\n${body}${text.slice(end)}`
}

/** Makes the part between the markers right, starting a README when there is none. */
export function writeReadme(root, records, order) {
  const body = section(records, order)
  const file = readme(root)
  const old = existsSync(file) ? readFileSync(file, 'utf8') : null
  const text =
    old === null
      ? `${HEAD}${START}\n${body}${END}\n`
      : (replace(old, body) ?? `${old.replace(/\n*$/, '\n\n')}${START}\n${body}${END}\n`)
  if (text !== old) writeFileSync(file, text)
}

/** Why README.md is not as the records and lists say, or null. */
export function readmeProblem(root, records, order) {
  const fix = 'Run: node scripts/build.mjs --offline'
  const file = readme(root)
  if (!existsSync(file)) return `README.md is missing. ${fix}`
  const old = readFileSync(file, 'utf8')
  const wanted = replace(old, section(records, order))
  if (wanted === null) return `README.md has lost the ${START} and ${END} lines. ${fix}`
  return wanted === old ? null : `README.md is out of date or was edited by hand between its marker lines. ${fix}`
}
