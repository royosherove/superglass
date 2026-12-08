#!/usr/bin/env node
// Checks scripts/themes/glyphs.json: the glyph of every concept in the generated shape themes.
//
//   node scripts/themes/check-glyphs.mjs [<another table.json>]
//
// The table has one entry for each concept that has a picture (a file in builtin/tiles/iconSet/), in the order of
// the catalogue (CONCEPTS in src/model/defaults.ts), family by family:
//
//   { "<concept id>": { "glyph": "<lucide name>", "why": "<six words>" } }
//
// This prints one line for each thing that is wrong and nothing when the table is sound (exit code 1 and 0):
//
//   - a concept with a picture that has no entry, an entry that is no such concept, an entry written twice, and
//     entries out of the catalogue's order;
//   - a glyph that does not load. The elements are read from node_modules/lucide-react/dist/esm/icons/<name>.mjs
//     the way scripts/gen-glyphs.mjs reads them; some three hundred lucide names are only another icon's old name
//     and have no data of their own (`history`, `building-2`), and the line says which icon to write instead;
//   - a glyph used twice in one family: a family shares its container and its colour, so the glyph is all that
//     tells two neighbours apart;
//   - a concept whose glyph the catalogue names (`ConceptSpec.glyph`) drawn with a different one. The catalogue's
//     is kept unless it does not load, and then the icon it is another name for is the one to use;
//   - a lucide icon that is itself the mark of a company or a product;
//   - a reason ("why") that is missing or longer than six words.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadArt } from '../lib/art.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const iconsDir = path.join(root, 'node_modules/lucide-react/dist/esm/icons')
const tilesDir = path.join(root, 'builtin/tiles/iconSet')
const tableFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'src/art/signs.json')
const tableName = path.basename(tableFile)

// Lucide icons that are a company's or a product's mark, in this version of the set or in an earlier one. A
// product of the catalogue (Slack, GitHub, Claude Code…) gets a glyph for what it does, never one of these.
const BRANDS = new Set([
  'apple', 'bitcoin', 'bluetooth', 'bluetooth-connected', 'bluetooth-off', 'bluetooth-searching', 'chrome',
  'chromium', 'codepen', 'codesandbox', 'creative-commons', 'dribbble', 'facebook', 'figma', 'framer', 'github',
  'gitlab', 'instagram', 'linkedin', 'nfc', 'pocket', 'rail-symbol', 'slack', 'trello', 'twitch', 'twitter',
  'usb', 'youtube',
])

let said = 0
const say = (line) => {
  said++
  console.log(line)
}

const fileOf = (name) => path.join(iconsDir, `${name}.mjs`)
const isName = (name) => typeof name === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)

/** The elements of a lucide icon, as scripts/gen-glyphs.mjs reads them; null when the name does not load. */
async function iconNodes(name) {
  if (!isName(name) || !fs.existsSync(fileOf(name))) return null
  try {
    const nodes = (await import(pathToFileURL(fileOf(name)).href)).__iconData?.node
    return Array.isArray(nodes) && nodes.length > 0 ? nodes : null
  } catch {
    return null
  }
}

/** The icon a name is only another name for: such a file re-exports the icon and has no data of its own. */
function aliasOf(name) {
  if (!isName(name) || !fs.existsSync(fileOf(name))) return null
  return /export \{ default \} from '\.\/([a-z0-9-]+)\.mjs'/.exec(fs.readFileSync(fileOf(name), 'utf8'))?.[1] ?? null
}

/** The name to write for a glyph: itself when it loads, the icon it is another name for when that one loads. */
async function loadable(name) {
  if (await iconNodes(name)) return name
  const other = aliasOf(name)
  return other && (await iconNodes(other)) ? other : null
}

let text = ''
let table = null
try {
  text = fs.readFileSync(tableFile, 'utf8')
  table = JSON.parse(text)
} catch (error) {
  say(`${tableName} cannot be read: ${error.message}`)
}
if (table !== null && (typeof table !== 'object' || Array.isArray(table))) {
  say(`${tableName} is not an object of concept ids`)
  table = null
}

if (table) {
  const { defaults, close } = await loadArt()
  const concepts = defaults.CONCEPTS
  await close()

  const pictured = new Set(fs.readdirSync(tilesDir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)))
  const wanted = concepts.filter((c) => pictured.has(c.id))
  const wantedIds = new Set(wanted.map((c) => c.id))
  const ids = Object.keys(table)

  // JSON.parse keeps the last of two entries with one id without a word: count them in the text.
  const written = new Map()
  for (const m of text.matchAll(/^\s*"([^"]+)"\s*:\s*\{/gm)) written.set(m[1], (written.get(m[1]) ?? 0) + 1)
  for (const [id, n] of written) if (n > 1) say(`written ${n} times: ${id}`)

  for (const c of wanted) if (!(c.id in table)) say(`missing: ${c.id} (${c.group}: ${c.name})`)
  for (const id of ids) if (!wantedIds.has(id)) say(`not a concept with a picture: ${id}`)

  const inTable = ids.filter((id) => wantedIds.has(id))
  const inCatalogue = wanted.map((c) => c.id).filter((id) => id in table)
  const at = inTable.findIndex((id, i) => id !== inCatalogue[i])
  if (at >= 0) say(`out of the catalogue's order: ${inTable[at]} is where ${inCatalogue[at]} belongs`)

  const families = new Map()
  for (const c of wanted) {
    const entry = table[c.id]
    if (entry === undefined) continue
    const glyph = entry?.glyph
    if (!isName(glyph)) {
      say(`no glyph: ${c.id}`)
      continue
    }
    if (!(await iconNodes(glyph))) {
      const other = aliasOf(glyph)
      const hint = other && (await iconNodes(other)) ? ` (another name for "${other}", which loads: write that)` : ''
      say(`does not load: ${c.id} → ${glyph}${hint}`)
    }
    if (BRANDS.has(glyph)) say(`a brand's own mark: ${c.id} → ${glyph}`)
    if (c.glyph) {
      const kept = await loadable(c.glyph)
      if (kept && glyph !== kept) {
        const as = kept === c.glyph ? `"${kept}"` : `"${c.glyph}", which loads as "${kept}"`
        say(`not the catalogue's glyph: ${c.id} → ${glyph} (the catalogue names ${as})`)
      }
    }
    const why = typeof entry.why === 'string' ? entry.why.trim() : ''
    const words = why === '' ? 0 : why.split(/\s+/).length
    if (words === 0) say(`no reason: ${c.id}`)
    else if (words > 6) say(`a reason of ${words} words (six at most): ${c.id}`)

    const family = families.get(c.group) ?? families.set(c.group, new Map()).get(c.group)
    family.set(glyph, [...(family.get(glyph) ?? []), c.id])
  }
  for (const [group, glyphs] of families) {
    for (const [glyph, users] of glyphs) if (users.length > 1) say(`twice in ${group}: ${glyph} (${users.join(', ')})`)
  }
}

process.exit(said ? 1 : 0)
