// Votes, star ratings and reviews. The Discord bot writes one feedback/<id>.json per plugin; the build adds the totals
// to the plugin's entry, ranks the plugins and publishes the reviews. Names are Discord display names, no user ids.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validId } from './manifest.mjs'

export const MAX_REVIEWS = 100
export const TOP = 30

const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0)
const clean = (v, max) => [...String(v ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim()].slice(0, max).join('')

/** Map of id to { up, down, reviews: [{ name, stars, text, date }] }, newest review first. */
export function readFeedback(root) {
  const dir = join(root, 'feedback')
  const out = new Map()
  if (!existsSync(dir)) return out
  for (const file of readdirSync(dir).sort()) {
    const id = file.replace(/\.json$/, '')
    if (!file.endsWith('.json') || !validId(id)) continue
    let raw
    try {
      raw = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    } catch {
      continue
    }
    const reviews = (Array.isArray(raw?.reviews) ? raw.reviews : [])
      .filter((r) => Number.isInteger(r?.stars) && r.stars >= 1 && r.stars <= 5)
      .map((r) => ({
        name: clean(r.name, 40) || 'Member',
        stars: r.stars,
        text: clean(r.text, 500),
        date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '',
      }))
      .sort((a, b) => b.date.localeCompare(a.date))
    out.set(id, { up: count(raw?.up), down: count(raw?.down), reviews })
  }
  return out
}

const starSum = (f) => f.reviews.reduce((sum, r) => sum + r.stars, 0)

/**
 * The rank of a plugin: stars and votes mixed. A vote weighs half a rating (up as 5 stars, down as 1), and five
 * ratings of 3 are added to everything, so that one vote or rating cannot take a plugin to the top.
 * The bot uses the same formula (feedback.go).
 */
export function score(f) {
  if (!f) return 3
  return (starSum(f) + 0.5 * (5 * f.up + f.down) + 15) / (f.reviews.length + 0.5 * (f.up + f.down) + 5)
}

/** The entry with its totals. Totals that are already in it are replaced; a plugin nobody rated has none. */
export function withFeedback(entry, f) {
  const { up, down, stars, ratings, ...rest } = entry
  if (!f) return rest
  if (f.up) rest.up = f.up
  if (f.down) rest.down = f.down
  if (f.reviews.length) {
    rest.stars = Math.round((starSum(f) / f.reviews.length) * 10) / 10
    rest.ratings = f.reviews.length
  }
  return rest
}
