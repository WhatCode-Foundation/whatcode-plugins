// node scripts/publish.mjs <folder>  write <folder>/data: the lists on main with the votes and reviews of
// <folder>/feedback added. The folder becomes the `data` branch (.github/workflows/publish.yml).
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readConfig } from '../lib/config.mjs'
import { readRecords, writeData } from '../lib/data.mjs'
import { readFeedback } from '../lib/feedback.mjs'
import { render } from '../lib/render.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(process.argv[2])
writeData(out, render(readRecords(root), readConfig(root), readFeedback(out)))
