#!/usr/bin/env node
// Builds the viewer of embedded diagrams as ONE file, dist/v1/viewer.min.js, and a first page that shows it:
// a short report in dist-first-page/ with a copy of the file beside it, two files that open by a double click.
// Beside every copy of the file it writes one text file with the licences of what the file holds.
//
//   npm run build:viewer          after `vite build`, which empties dist/ first
//   buildViewer({ folder, firstPageIn, entry })   from a script: into other folders, or with another script of the frame
//
// The file is a production build whatever the environment of the caller says, and the same bytes from every
// folder: it names no folder of the machine that built it.

// The file begins with a comment that says whose it is. It holds a small loader and, as a text, the app's own stage. The stage is built as one classic script
// with every asset inside it; what a still drawing never uses is cut by the tables of src/embed/build, which
// also say what the file may not hold and how much it may weigh. The build fails where one of them is not met.
// The comment and the notices file are made by the tables of src/embed/build too: the build stops where a
// package inside the file is not in the kept list, or brings no licence text and its line does not say so.
// For such a package the notices file holds the text that src/embed/build/licenceTexts/ keeps for its version:
// lay the text in there before the line says so. The build stops at a kept text of any other package or version.
// For a pack inside whose names or pictures are of others, the notices file holds the paragraph that the page
// THIRD-PARTY-NOTICES.md says of it, as the page has it: the build stops where the page has no such paragraph.
// A package inside that offers a choice of licences is said with the line of that page on the licence taken,
// and the build stops where the page has no line of it.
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
import { NAME } from '../src/name.mjs'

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
const { packWordsLeftOut } = await sourceOf('src/embed/build/packWordsLeftOut.ts')
const { pictureInShort } = await sourceOf('src/embed/build/pictureInShort.ts')
const { sharedFont } = await sourceOf('src/embed/build/sharedFonts.ts')
const { woffOfWoff2 } = await sourceOf('src/embed/build/woffOfWoff2.ts')
const { styleModule } = await sourceOf('src/embed/build/styleText.ts')
const { weightsOf, weightLines, filesHead, WEIGHTS_HEAD } = await sourceOf('src/embed/build/weights.ts')
const { writtenForAScript, asciiWhole, singleQuoted, refusedIn, notForHandingOut, VIEWER_BUDGET } = await sourceOf('src/embed/build/stageText.ts')
const { firstPage, FIRST_PAGE_FOLDER, FIRST_PAGE_FILE } = await sourceOf('src/embed/build/firstPage.ts')
const { keptComment, licenceInShort } = await sourceOf('src/embed/build/keptComment.ts')
const { NOTICES_FILE } = await sourceOf('src/embed/build/viewerNotices.ts')
const { insideOf, declaredLicence, keptList, heldToTheList, KEPT_LIST } = await sourceOf('src/embed/build/packagesInside.ts')
const { noticesOfTheViewer } = await sourceOf('src/embed/build/licenceFiles.ts')
const { KEPT_TEXTS } = await sourceOf('src/embed/build/keptLicenceText.ts')

/** How many of the heaviest files the build prints under the table of the parts. */
const MOST_FILES = 30
const CUT = '\0not-in-the-viewer'
const LAID = '\0laid-style:'
const named = (id) => relative(ROOT, id.split('?')[0]).replaceAll('\\', '/')
const stop = (why) => {
  throw new Error(`The viewer was not built. ${why}`)
}
/** What a table of src/embed/build answers, or the stop of the build with the sentence that the table threw. */
const orStop = (answer) => {
  try {
    return answer()
  } catch (error) {
    return stop(error.message)
  }
}

/**
 * A file of a pack without the words that the viewer never says, as Vite answers it: a module of the text where the
 * text is asked for, and the JSON itself where the object is. Null for every file that is loaded as it is.
 */
function packLoaded(id) {
  const file = named(id)
  if (!file.startsWith('builtin/') || !file.endsWith('.json')) return null
  const asText = id.endsWith('?raw')
  const text = readFileSync(from(file), 'utf8')
  const shorter = packWordsLeftOut(file, text, asText ? 'text' : 'object')
  if (shorter === text) return null
  return asText ? { code: `export default ${JSON.stringify(shorter)}`, moduleType: 'js' } : shorter
}

/** A picture of a pack that is asked for as a text, in fewer letters. Null for every other file. */
function pictureLoaded(id) {
  const file = named(id)
  if (!file.startsWith('builtin/') || !id.endsWith('.svg?raw')) return null
  return { code: `export default ${JSON.stringify(pictureInShort(readFileSync(from(file), 'utf8')))}`, moduleType: 'js' }
}

/** The address of the one file that the page and the stage share of a font, as the stage asks for it. */
const sharedFile = (font) => `${from(font)}.woff?url`

/** The one file of a shared font as the address that the stage reads it by. Null for every other file. */
function fontLoaded(id) {
  const font = id.endsWith('.woff?url') ? sharedFont(named(id)) : undefined
  if (font === undefined) return null
  const file = orStop(() => woffOfWoff2(readFileSync(from(`${font}.woff2`))))
  return { code: `export default ${JSON.stringify(`data:font/woff;base64,${file.toString('base64')}`)}`, moduleType: 'js' }
}

/** The file that a face of a style sheet names: the shared one, or its own bytes. */
function fileOfAFace(sheet, address) {
  const file = resolve(dirname(sheet), address)
  const font = sharedFont(named(file))
  return font === undefined ? { bytes: readFileSync(file).toString('base64') } : { module: sharedFile(font) }
}

/** Cuts the late parts, lays the stand-ins, leaves the words of the packs out, shortens their pictures, lays a shared font once and turns each style sheet into a module, by the tables of src/embed/build. */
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
    load: {
      // Before the step of the app's own build that loads the texts of the packs (vite.config.ts).
      order: 'pre',
      handler(id) {
        if (id === CUT) return CUT_PART
        if (!id.startsWith(LAID)) return packLoaded(id) ?? pictureLoaded(id) ?? fontLoaded(id)
        const sheet = id.slice(LAID.length, -'.js'.length)
        return styleModule(readFileSync(sheet, 'utf8'), (address) => fileOfAFace(sheet, address), from('src/embed/build/laidStyles.ts'))
      },
    },
  }
}

/**
 * One classic script of an entry, built in memory, with the modules that the bundler wrote into it, each by its
 * name and the length of its text there: a module of which it wrote no letter is not inside, and a style sheet
 * stands by its own path. It stops where
 * the build writes a second part that the text names.
 */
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
  const [{ code, modules }] = scripts
  const asked = parts.filter((part) => part.type === 'asset' && code.includes(basename(part.fileName))).map((part) => part.fileName)
  if (asked.length > 0) stop(`The script of ${entry} asks for a file beside it: ${asked.join(', ')}.`)
  return { code, modules: Object.entries(modules).filter(([, module]) => module.renderedLength !== 0).map(([id, module]) => ({ id: id.startsWith(LAID) ? id.slice(LAID.length, -'.js'.length) : id, length: module.renderedLength })) }
}

/** The stage as the one script of the frame's page, with its hash as a policy names it, and the modules inside it. */
async function stageLaid(entry) {
  // The frame's policy lets no blob address load: where the stage would make one it gets an address that holds nothing.
  const { code, modules } = await oneScript(entry, { plugins: [cutsOfTheViewer()], define: { 'URL.createObjectURL': '(() => "data:,")' } })
  const script = writtenForAScript(code)
  try {
    new Script(script)
  } catch (error) {
    stop(`The text of the stage does not parse (${error.message}).`)
  }
  const refused = refusedIn(script)
  if (refused.length > 0) stop(`The text of the stage holds ${refused.join(', ')}.`)
  return { laid: { script, hash: `sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}`, version: JSON.parse(readFileSync(from('package.json'), 'utf8')).version }, modules }
}

/**
 * What the modules of the built scripts show inside the file: the packages, each with its version and the
 * licence that it declares, and the files of the repository. It stops where the packages are not those of the
 * kept list, with the line to add, to take out or to turn.
 */
function insideTheFile(modules) {
  const { packages, files } = insideOf(modules, ROOT)
  const told = packages.map(({ name, folder }) => {
    const says = JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf8'))
    return { name, folder, version: String(says.version), declares: declaredLicence(says) }
  })
  const list = orStop(() => keptList(readFileSync(from(KEPT_LIST), 'utf8')))
  const differs = heldToTheList(list, told)
  if (differs.length > 0) stop(differs.join(' '))
  return { packages: told, files, list }
}

/**
 * Builds the viewer's file into a folder, and the first page with a copy of the file beside it into another
 * (or into the same), each copy with the notices file beside it. `entry` is the script of the frame; a browser case hands over one of its own that begins
 * with the viewer's. It answers what the file weighs, the table of what weighs in it and the lines of its heaviest
 * files (src/embed/build/weights.ts).
 */
export async function buildViewer({ folder = from(FOLDER), firstPageIn = from(FIRST_PAGE_FOLDER), entry = 'src/embed/viewer/viewerFrame.tsx' } = {}) {
  forProduction()
  const { laid, modules: ofTheStage } = await stageLaid(entry)
  const { code: loader, modules: ofTheLoader } = await oneScript('src/embed/build/viewerStart.ts')
  const inside = [...ofTheStage, ...ofTheLoader]
  const { packages, files, list } = insideTheFile(inside.map(({ id }) => id))
  const weights = orStop(() => weightsOf(inside, ROOT))
  const byFile = orStop(() => weightsOf(inside, ROOT, 'file'))
  const notices = orStop(() => noticesOfTheViewer({ top: ROOT, name: NAME.display, version: laid.version, kept: from(KEPT_TEXTS) }, packages, files, list))
  if (notices.includes(ROOT)) stop('The notices file names the folder that it was built in.')
  const whose = orStop(() => keptComment({ name: NAME.display, version: laid.version, licence: licenceInShort(readFileSync(from('LICENSE'), 'utf8')), notices: NOTICES_FILE }))
  const viewer = `${whose}(function(){var __STAGE_LAID__=${asciiWhole(`{script:${singleQuoted(laid.script)},hash:${JSON.stringify(laid.hash)},version:${JSON.stringify(laid.version)}}`)};\n${loader.trim()}\n})();\n`
  try {
    new Script(viewer)
  } catch (error) {
    stop(`The file does not parse (${error.message}).`)
  }
  const weighs = { written: Buffer.byteLength(viewer), packed: gzipSync(viewer, { level: 6 }).length }
  for (const how of ['written', 'packed']) if (weighs[how] > VIEWER_BUDGET[how]) stop(`The file weighs ${weighs[how]} bytes as ${how}, over its budget of ${VIEWER_BUDGET[how]} (src/embed/build/stageText.ts). The heaviest of it:\n${weightLines(weights, 5).slice(0, 5).join('\n')}`)
  const notFor = notForHandingOut(viewer, ROOT)
  if (notFor.length > 0) stop(`The file holds ${notFor.join(', ')}.`)
  for (const into of new Set([folder, firstPageIn])) {
    mkdirSync(into, { recursive: true })
    writeFileSync(resolve(into, VIEWER_FILE), viewer)
    writeFileSync(resolve(into, NOTICES_FILE), notices)
  }
  writeFileSync(resolve(firstPageIn, FIRST_PAGE_FILE), firstPage(JSON.parse(readFileSync(from('src/embed/build/firstPageDiagram.json'), 'utf8'))))
  return { ...weighs, stage: Buffer.byteLength(laid.script), hash: laid.hash, weights: [WEIGHTS_HEAD, ...weightLines(weights, 20)], files: [filesHead(MOST_FILES), ...weightLines(byFile, MOST_FILES)] }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = await buildViewer()
  console.log(`${FOLDER}/${VIEWER_FILE}: ${built.written} bytes as written, ${built.packed} packed (the stage ${built.stage}, ${built.hash}); ${FIRST_PAGE_FOLDER}/${FIRST_PAGE_FILE} shows it.`)
  console.log([...built.weights, ...built.files].join('\n'))
}
