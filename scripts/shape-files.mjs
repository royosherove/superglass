#!/usr/bin/env node
// Writes every shape that comes with the app as a file of a pack, `builtin/<pack>/shapes/<id>.json`, in the one
// form those files are kept in.
//
//   node scripts/shape-files.mjs
//
// The shapes are the app's own: `CONCEPTS` and `SHIPPED_PACKS` of src/model/defaults.ts, loaded through Vite, so
// a file is written from what the app holds and not from a second reading of it.
//
// - A shape that came from a file stays in its pack, with the `order` its file says.
// - A shape that came from anywhere else gets a file: in the pack of the product its id begins with where there
//   is one (`kiro-…` in builtin/kiro), else in the pack of its family, which is made with its small file where
//   it is not there yet. Its `order` is ten times its place in the catalogue.
//
// A file is written only where its text would differ, and each one written is named. With nothing to change the
// run writes nothing, which shows that the files say what the app reads from them, field for field. Run it after
// a shape's file was written by hand to put it in the form of the others.
// Exit code 1 when a file could not be written.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TECH } from '../src/name.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUILTIN = path.join(ROOT, 'builtin')

/** The properties of an object inside a shape's file, in the order they are written; a run and its outcomes keep the order they have. */
const INSIDE = {
  style: ['fill', 'opacity', 'strokeWidth', 'fontSize', 'bold'],
  size: ['width', 'depth', 'height'],
  sim: ['role', 'rate', 'delay', 'routing'],
  aws: ['category', 'short'],
}

/** The folder of a family's pack: its name in small letters, with a hyphen for whatever is no letter or digit. */
const folderOf = (family) => family.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** A value of a shape's file as its text: an object on one line, anything else as JSON writes it. */
function textOf(key, value) {
  return typeof value === 'object' && value !== null ? oneLine(key, value) : JSON.stringify(value)
}

/** An object of a shape's file on one line, its properties in their written order, and an object inside it likewise. */
function oneLine(key, value) {
  const names = INSIDE[key] ? INSIDE[key].filter((name) => value[name] !== undefined) : Object.keys(value)
  return names.length === 0 ? '{}' : `{ ${names.map((name) => `${JSON.stringify(name)}: ${textOf(name, value[name])}`).join(', ')} }`
}

/** The text of a shape's file: a property a line, in one order; what the shape does not say is left out. */
function fileOf(shape, order) {
  const said = {
    name: shape.name,
    label: shape.label === shape.name ? undefined : shape.label,
    hint: shape.hint,
    group: shape.group,
    kind: shape.kind,
    plain: shape.plain,
    like: shape.like,
    glyph: shape.glyph,
    style: shape.style,
    size: shape.size,
    sim: shape.sim,
    words: shape.words,
    run: shape.run,
    aws: shape.aws,
    order,
  }
  const lines = Object.entries(said)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${textOf(key, value)}`)
  return `{\n${lines.join(',\n')}\n}\n`
}

/** The small file of a family's pack. */
function smallFileOf(family) {
  const said = { format: `${TECH.fileMark.written}-pack`, version: 1, name: family, about: `The shapes of the Library's section ${family}.`, release: '1.0.0' }
  const lines = Object.entries(said).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  return `{\n${lines.join(',\n')},\n  "brings": { "shapes": { "contract": 1 } }\n}\n`
}

/** Writes `text` where the file does not hold it already; answers whether it wrote. */
function write(file, text) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  console.log(`wrote ${path.relative(ROOT, file)}`)
  return true
}

// The app's own modules, through Vite, as scripts/gen-tiles.mjs loads them.
const { createServer } = await import('vite')
const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
})
let failed = false
try {
  const { CONCEPTS, CONCEPT_GROUPS, SHIPPED_PACKS } = await server.ssrLoadModule('/src/model/defaults.ts')

  const families = new Map(CONCEPT_GROUPS.map((family) => [family, folderOf(family)]))
  const products = SHIPPED_PACKS.filter((pack) => pack.brings.includes('shapes') && ![...families.values()].includes(pack.id)).map((pack) => pack.id)
  const fromFile = new Map(SHIPPED_PACKS.flatMap((pack) => pack.shapes.map((shape) => [shape.id, { pack: pack.id, order: pack.orders.get(shape.id) }])))

  let written = 0
  for (const [at, shape] of CONCEPTS.entries()) {
    const file = fromFile.get(shape.id)
    const pack = file?.pack ?? products.find((product) => shape.id.startsWith(`${product}-`)) ?? families.get(shape.group)
    if (!file && families.get(shape.group) === pack && write(path.join(BUILTIN, pack, TECH.packFile.written), smallFileOf(shape.group))) written += 1
    if (write(path.join(BUILTIN, pack, 'shapes', `${shape.id}.json`), fileOf(shape, file ? file.order : (at + 1) * 10))) written += 1
  }
  console.log(`${CONCEPTS.length} shapes in builtin/: ${written === 0 ? 'every file is as the app reads it, nothing was written' : `${written} files written`}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  failed = true
} finally {
  await server.close()
}
process.exit(failed ? 1 : 0)
