#!/usr/bin/env node
// Writes the tile the app makes at run time for a concept no theme has drawn, one file for each concept that gets
// one, so that the tiles can be checked and looked at.
//
//   node scripts/gen-tiles.mjs --out <folder> [--only id,id,…]
//
// The drawing is the app's own: `fallbackTile` of src/art/tile.ts, loaded through Vite with the concept
// catalogue, for every concept it answers (the ones with a glyph that are not zones). Nothing is drawn here.
// Then:
//
//   node scripts/art-check.mjs <folder>                          the files against the artwork format
//   node scripts/art-sheet.mjs <folder> --out <file.png>         a contact sheet, as the app draws them
//
// The folder is never one under src/ or builtin/: the packs of builtin/ hold pictures drawn by hand, under these
// same names.
// Exit code 2 for a wrong call, 1 when a tile could not be written.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const USAGE = 'Usage: node scripts/gen-tiles.mjs --out <folder> [--only id,id,…]'

function refuse(message) {
  console.error(message)
  process.exit(2)
}

const args = process.argv.slice(2)
let out
let only
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1] !== undefined) out = args[++i]
  else if (args[i] === '--only' && args[i + 1] !== undefined) only = args[++i].split(',').map((id) => id.trim()).filter(Boolean)
  else refuse(`${USAGE}\nNot understood: ${args[i]}`)
}
if (!out) refuse(USAGE)
if (only && only.length === 0) refuse(`${USAGE}\n--only names no concept.`)

/** A path as the disk has it: links followed and letters in their true case, for as much of it as exists. */
function trueName(file) {
  const rest = []
  let known = path.resolve(file)
  while (!fs.existsSync(known)) {
    const parent = path.dirname(known)
    if (parent === known) break
    rest.unshift(path.basename(known))
    known = parent
  }
  return path.join(fs.realpathSync.native(known), ...rest)
}

const folder = trueName(out)
for (const kept of ['src', 'builtin']) {
  const within = path.relative(trueName(path.join(ROOT, kept)), folder)
  if (within === '' || (!within.startsWith('..') && !path.isAbsolute(within))) {
    refuse(`${out} is under ${kept}/. The tiles made here are for checking and looking at: they are not written where the app keeps its code and its pictures. Give a folder under tmp/.`)
  }
}

// The app's own modules, through Vite: as scripts/lib/art.mjs loads the parser. Vite itself is loaded only now, so
// that a wrong call is refused before anything of the app is read.
const { createServer } = await import('vite')
const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
})
let failures = 0
try {
  const { fallbackTile } = await server.ssrLoadModule('/src/art/tile.ts')
  const { CONCEPTS } = await server.ssrLoadModule('/src/model/defaults.ts')

  const tiles = []
  for (const concept of CONCEPTS) {
    const text = fallbackTile(concept)
    if (text !== null) tiles.push({ id: concept.id, text })
  }
  const unknown = (only ?? []).filter((id) => !tiles.some((tile) => tile.id === id))
  if (unknown.length) {
    console.error(`No tile is made for: ${unknown.join(', ')}. A tile is made for a concept that has a glyph and is not a zone (${tiles.length} of them).`)
    failures++
  } else {
    const wanted = only ? tiles.filter((tile) => only.includes(tile.id)) : tiles
    try {
      fs.mkdirSync(folder, { recursive: true })
      for (const { id, text } of wanted) fs.writeFileSync(path.join(folder, `${id}.svg`), text)
      console.log(`wrote ${wanted.length} tile${wanted.length === 1 ? '' : 's'} to ${path.relative(process.cwd(), folder) || '.'}`)
    } catch (error) {
      console.error(`The tiles could not be written to ${out}: ${error instanceof Error ? error.message : String(error)}`)
      failures++
    }
  }
} finally {
  await server.close()
}
process.exit(failures ? 1 : 0)
