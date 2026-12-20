#!/usr/bin/env node
// Builds the viewer of embedded diagrams as ONE file, dist/v1/viewer.min.js, and a first page that shows it:
// a short report in dist-first-page/ with a copy of the file beside it, two files that open by a double click.
//
//   npm run build:viewer          after `vite build`, which empties dist/ first
//   buildViewer({ folder, firstPageIn, entry })   from a script: into other folders, or with another script of the frame
//
// The file is a production build whatever the environment of the caller says, and the same bytes from every
// folder: it names no folder of the machine that built it.

// The file holds a small loader and, as a text, the app's own stage. The stage is built as one classic script
// with every asset inside it; what a still drawing never uses is cut by the tables of src/embed/build, which
// also say what the file may not hold and how much it may weigh. The build fails where one of them is not met.
// The files that `vite build` wrote are not touched: this build writes dist/v1/ and dist-first-page/ and nothing
// else. The first page stands outside dist/, so the package and the server of the app, which hand out what is
// in dist/, hold the viewer's file and no page.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { build, runnerImport } from 'vite'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const from = (file) => resolve(ROOT, file)
const FOLDER = `dist/${BLOCK_CONTRACT}`
/**
 * The build is one for production. Reading a source below sets a development build where the environment says
 * nothing, so this stands before the first of them, and again where the build begins.
 */
const forProduction = () => {
  process.env.NODE_ENV = 'production'
}
forProduction()
/** A module of the sources, read as the build reads them. */
const sourceOf = async (file) => (await runnerImport(from(file), { root: ROOT, configFile: false, logLevel: 'error' })).module

const { latePart, CUT_PART, SWAPPED_OUT } = await sourceOf('src/embed/build/viewerCuts.ts')
const { styleModule } = await sourceOf('src/embed/build/styleText.ts')
const { writtenForAScript, asciiWhole, refusedIn, notForHandingOut, VIEWER_BUDGET } = await sourceOf('src/embed/build/stageText.ts')
const { firstPage, FIRST_PAGE_FOLDER, FIRST_PAGE_FILE } = await sourceOf('src/embed/build/firstPage.ts')

const CUT = '\0not-in-the-viewer'
const LAID = '\0laid-style:'
const named = (id) => relative(ROOT, id.split('?')[0]).replaceAll('\\', '/')
const stop = (why) => {
  throw new Error(`The viewer was not built. ${why}`)
}

/** Cuts the late parts, lays the stand-ins and turns each style sheet into a module, by the tables of src/embed/build. */
function cutsOfTheViewer() {
  return {
    name: 'cuts-of-the-viewer',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source === CUT || source.startsWith(LAID)) return source
      if (Object.hasOwn(SWAPPED_OUT, source)) return from(SWAPPED_OUT[source])
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found || found.external) return null
      const file = named(found.id)
      if (Object.hasOwn(SWAPPED_OUT, file)) return from(SWAPPED_OUT[file])
      return file.endsWith('.css') && found.id === from(file) ? `${LAID}${found.id}.js` : null
    },
    resolveDynamicImport(part, asks) {
      const kept = typeof part === 'string' ? latePart(named(asks), part) : undefined
      if (kept === undefined) this.error(`${named(asks)} asks late for ${typeof part === 'string' ? part : 'a part that it works out'}, which src/embed/build/viewerCuts.ts does not name.`)
      return kept === 'cut' ? CUT : null
    },
    load(id) {
      if (id === CUT) return CUT_PART
      if (!id.startsWith(LAID)) return null
      const sheet = id.slice(LAID.length, -'.js'.length)
      return styleModule(readFileSync(sheet, 'utf8'), (address) => readFileSync(resolve(dirname(sheet), address)).toString('base64'), from('src/embed/build/laidStyles.ts'))
    },
  }
}

/** One classic script of an entry, built in memory. It stops where the build writes a second part that the text names. */
async function oneScript(entry, more = {}) {
  const built = await build({
    root: ROOT,
    logLevel: 'error',
    ...more,
    build: { write: false, minify: true, modulePreload: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER, rollupOptions: { input: from(entry), output: { format: 'iife' } } },
  })
  const parts = (Array.isArray(built) ? built : [built]).flatMap((one) => one.output)
  const scripts = parts.filter((part) => part.type === 'chunk')
  if (scripts.length !== 1) stop(`${entry} was built as ${scripts.length} scripts.`)
  const [{ code }] = scripts
  const asked = parts.filter((part) => part.type === 'asset' && code.includes(basename(part.fileName))).map((part) => part.fileName)
  if (asked.length > 0) stop(`The script of ${entry} asks for a file beside it: ${asked.join(', ')}.`)
  return code
}

/** The stage as the one script of the frame's page, with its hash as a policy names it. */
async function stageLaid(entry) {
  // The frame's policy lets no blob address load: where the stage would make one it gets an address that holds nothing.
  const built = await oneScript(entry, { plugins: [cutsOfTheViewer()], define: { 'URL.createObjectURL': '(() => "data:,")' } })
  const script = writtenForAScript(built)
  try {
    new Script(script)
  } catch (error) {
    stop(`The text of the stage does not parse (${error.message}).`)
  }
  const refused = refusedIn(script)
  if (refused.length > 0) stop(`The text of the stage holds ${refused.join(', ')}.`)
  return { script, hash: `sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}`, version: JSON.parse(readFileSync(from('package.json'), 'utf8')).version }
}

/**
 * Builds the viewer's file into a folder, and the first page with a copy of the file beside it into another
 * (or into the same). `entry` is the script of the frame; a browser case hands over one of its own that begins
 * with the viewer's. It answers what the file weighs.
 */
export async function buildViewer({ folder = from(FOLDER), firstPageIn = from(FIRST_PAGE_FOLDER), entry = 'src/embed/viewer/viewerFrame.tsx' } = {}) {
  forProduction()
  const laid = await stageLaid(entry)
  const loader = await oneScript('src/embed/build/viewerStart.ts')
  const viewer = `(function(){var __STAGE_LAID__=${asciiWhole(JSON.stringify(laid))};\n${loader.trim()}\n})();\n`
  const weighs = { written: Buffer.byteLength(viewer), packed: gzipSync(viewer, { level: 6 }).length }
  for (const how of ['written', 'packed']) if (weighs[how] > VIEWER_BUDGET[how]) stop(`The file weighs ${weighs[how]} bytes as ${how}, over its budget of ${VIEWER_BUDGET[how]} (src/embed/build/stageText.ts).`)
  const notFor = notForHandingOut(viewer, ROOT)
  if (notFor.length > 0) stop(`The file holds ${notFor.join(', ')}.`)
  for (const into of new Set([folder, firstPageIn])) {
    mkdirSync(into, { recursive: true })
    writeFileSync(resolve(into, VIEWER_FILE), viewer)
  }
  writeFileSync(resolve(firstPageIn, FIRST_PAGE_FILE), firstPage(JSON.parse(readFileSync(from('src/embed/build/firstPageDiagram.json'), 'utf8'))))
  return { ...weighs, stage: Buffer.byteLength(laid.script), hash: laid.hash }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = await buildViewer()
  console.log(`${FOLDER}/${VIEWER_FILE}: ${built.written} bytes as written, ${built.packed} packed (the stage ${built.stage}, ${built.hash}); ${FIRST_PAGE_FOLDER}/${FIRST_PAGE_FILE} shows it.`)
}
