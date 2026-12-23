#!/usr/bin/env node
// Writes every shape that comes with the app as a file of a pack, `builtin/<pack>/shapes/<id>.json`, in the one
// form those files are kept in (scripts/lib/shape-file-form.mjs).
//
//   node scripts/shape-files.mjs                    over builtin/
//   node scripts/shape-files.mjs --into <folder>    into a folder of yours, in the same tree; builtin/ is not written
//
// The shapes are the app's own: `CONCEPTS` and `SHIPPED_PACKS` of src/model/defaults.ts, loaded through Vite, so
// a file is written from what the app holds and not from a second reading of it. One thing is read from the
// file that stands under builtin/: where it says `like`, which of kind, group, size and sim it says itself. What
// it leaves to the shape that it is like stays left to it.
//
// - A shape that came from a file stays in its pack, with the `order` its file says.
// - A shape that came from anywhere else gets a file: in the pack of the product its id begins with where there
//   is one (`kiro-…` in builtin/kiro), else in the pack of its family, which is made with its small file where
//   it is not there yet. Its `order` is ten times its place in the catalogue.
//
// A file is written only where its text would differ. Over builtin/ each one written is named, and with nothing
// to change the run writes nothing. Run it after a shape's file was written by hand to put it in the form of the
// others. With `--into` the run names each file that differs from the one under builtin/, and removes nothing.
// `npx vitest run src/model/shapeFileForm.test.ts` holds every file under builtin/ to what a run writes.
// Exit code 1 when a file could not be written, 2 when the arguments are not understood.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { shapeFiles } from './lib/shape-file-form.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUILTIN = path.join(ROOT, 'builtin')
const INTO = '--into'

/** The folder that the run writes under: builtin/, or the folder that `--into` names. A folder inside builtin/ is refused. */
function folderAsked(args) {
  if (args.length === 0) return BUILTIN
  const folder = args.length === 2 && args[0] === INTO && args[1] !== '' ? path.resolve(args[1]) : undefined
  if (folder !== undefined && folder !== BUILTIN && !folder.startsWith(BUILTIN + path.sep)) return folder
  console.error(`usage: node scripts/shape-files.mjs [${INTO} <a folder outside builtin/>]`)
  process.exit(2)
}

/** The text of a file under builtin/ as it stands; undefined where there is none. */
function standing(file) {
  const at = path.join(BUILTIN, file)
  return fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : undefined
}

/** Writes `text` where the file does not hold it already; answers whether it wrote. */
function write(file, text) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return true
}

const folder = folderAsked(process.argv.slice(2))

// The app's own modules, through Vite, as scripts/gen-tiles.mjs loads them; no socket is opened.
const { createServer } = await import('vite')
const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
})
let failed = false
try {
  const { CONCEPTS, CONCEPT_GROUPS, SHIPPED_PACKS } = await server.ssrLoadModule('/src/model/defaults.ts')
  const files = shapeFiles({ shapes: CONCEPTS, groups: CONCEPT_GROUPS, packs: SHIPPED_PACKS }, standing)
  const written = files.filter(({ file, text }) => write(path.join(folder, file), text)).map(({ file }) => file)
  if (folder === BUILTIN) {
    for (const file of written) console.log(`wrote builtin/${file}`)
    console.log(`${CONCEPTS.length} shapes in builtin/: ${written.length === 0 ? 'every file is as the app reads it, nothing was written' : `${written.length} files written`}`)
  } else {
    const differ = files.filter(({ file, text }) => standing(file) !== text).map(({ file }) => file)
    for (const file of differ) console.log(`differs from builtin/${file}`)
    console.log(`${CONCEPTS.length} shapes under ${folder}: ${written.length} files written, ${differ.length} differ from builtin/`)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  failed = true
} finally {
  await server.close()
}
process.exit(failed ? 1 : 0)
