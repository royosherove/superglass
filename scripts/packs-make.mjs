#!/usr/bin/env node
// Makes every file that is made from the files of the packs, in one run, and says what changed.
//
//   npm run packs:make                     writes the pages of the packs, the kept lists, the texts of the examples and the contracts of docs/extensions.md
//   npm run packs:make -- --maxWorkers=4   what stands after `--` goes to vitest
//
// The files are made by the tests that hold them (MAKERS), run once with the flag that writes. The command reads
// each made file before and after, and ends with one sentence: how many files it wrote, how many lines the kept
// lists gained, and each line that a new shape must not turn. Its exit code says the same:
//   0  nothing changed, or lines were added and no line of an older shape turned
//   1  a kept line of an older shape changed, went or moved, or a text of the examples changed outside the
//      example that holds every shape; the files are written all the same, so that the difference can be read
//   2  a test that makes the files failed: its words stand above the sentence
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The tests that hold a made file: run with the flag that writes, each writes its files anew. */
export const MAKERS = [
  'src/api/packPages.test.ts',
  'src/api/extensions.test.ts',
  'src/model/kept.test.ts',
  'src/art/kept.test.ts',
  'src/extend/packs/shippedSmallFiles.test.ts',
  'src/samples/loopsAsTheyWere.test.ts',
  'src/samples/textOnShapesAsItWas.test.ts',
  'src/export/examplesAsTheyWere.test.ts',
  'src/export/glb.examples.test.ts',
  'src/api/document/examplesAsTheyWere.test.ts',
]

const whole = (line) => line
const firstWord = (line) => line.split(' ')[0]

/** The kept lists that a shape has a line in, each with how a line names its shape or its picture. */
export const KEPT_LISTS = [
  { file: 'src/model/kept/shape-ids.txt', idOf: whole },
  { file: 'src/model/kept/shape-names.txt', idOf: (line) => line.split('\t')[1] ?? line },
  { file: 'src/model/kept/shape-rows.txt', idOf: firstWord },
  // The first line of the runs is the run of a shape that says nothing of its own.
  { file: 'src/model/kept/shape-runs.txt', idOf: (line) => (line.startsWith('{') ? 'the first line' : firstWord(line)) },
  { file: 'src/art/kept/art-ids.txt', idOf: whole },
]

/** The texts that hold every example as it was: a line begins with the id of its example and a slash. */
export const EXAMPLE_TEXTS = [
  'src/samples/loopsAsTheyWere.txt',
  'src/samples/textOnShapesAsItWas.txt',
  'src/export/examplesAsTheyWere.txt',
  'src/export/glb.examples.txt',
  'src/api/document/examplesAsTheyWere.txt',
]

/** The example that holds every shape of a family of the factory: a new shape may turn its lines and no others. */
export const EVERY_SHAPE_EXAMPLE = 'factory-pack'

/** Made files that are neither a list of shapes nor a text of the examples: written and counted. Of docs/extensions.md the contracts between its marks are made. */
const OTHER_MADE = ['builtin/README.md', 'docs/extensions.md', 'src/art/kept/icon-sets.json', 'src/extend/packs/shippedSmallFiles.kept.txt']

/** Every made file of a checkout, as paths from its root: the page of each folder of builtin/ among them. */
export function madeFiles(root = ROOT) {
  const folders = readdirSync(join(root, 'builtin'), { withFileTypes: true }).filter((entry) => entry.isDirectory())
  const pages = folders.map((folder) => `builtin/${folder.name}/README.md`)
  return [...OTHER_MADE, ...pages, ...KEPT_LISTS.map((list) => list.file), ...EXAMPLE_TEXTS]
}

const linesOf = (text) => text.split('\n').filter((line) => line !== '')

/** The lines that kept their order: the longest run of `places` that only rises, as positions in `places`. */
function longestRising(places) {
  const ends = []
  const before = places.map(() => -1)
  places.forEach((place, at) => {
    let low = 0
    let high = ends.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (places[ends[middle]] < place) low = middle + 1
      else high = middle
    }
    if (low > 0) before[at] = ends[low - 1]
    ends[low] = at
  })
  const kept = new Set()
  for (let at = ends.at(-1) ?? -1; at >= 0; at = before[at]) kept.add(at)
  return kept
}

/**
 * What a kept list gained and what it must not have lost, by the ids of its lines: how many lines are new, and
 * the ids of older lines that changed (the id stands, its line is another), went (no line names the id any more)
 * or moved (the line stands at another place among the lines that stayed).
 */
export function keptDiffers(before, after, idOf) {
  const [was, is] = [linesOf(before), linesOf(after)]
  const [wasSet, isSet] = [new Set(was), new Set(is)]
  const gone = new Set(was.filter((line) => !isSet.has(line)).map(idOf))
  const fresh = is.filter((line) => !wasSet.has(line)).map(idOf)
  const changed = [...gone].filter((id) => fresh.includes(id))
  const placeBefore = new Map(was.map((line, at) => [line, at]))
  const stayed = is.filter((line) => wasSet.has(line))
  const inOrder = longestRising(stayed.map((line) => placeBefore.get(line)))
  return {
    added: fresh.filter((id) => !gone.has(id)).length,
    changed,
    went: [...gone].filter((id) => !changed.includes(id)),
    moved: stayed.filter((_, at) => !inOrder.has(at)).map(idOf),
  }
}

/** The lines of a text of the examples that differ and are not of the example that holds every shape, each by its first word. */
export function strayExampleLines(before, after) {
  const [was, is] = [new Set(linesOf(before)), new Set(linesOf(after))]
  const differing = [...linesOf(before).filter((line) => !is.has(line)), ...linesOf(after).filter((line) => !was.has(line))]
  return [...new Set(differing.map(firstWord).filter((name) => !name.startsWith(`${EVERY_SHAPE_EXAMPLE}/`)))]
}

/**
 * What a run of the command changed. `before` and `after` hold the text of each made file by its path; a file
 * that was not there is the empty text.
 */
export function whatChanged(before, after) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  const text = (texts, path) => texts[path] ?? ''
  const turned = { changed: [], went: [], moved: [], strays: [] }
  let added = 0
  for (const { file, idOf } of KEPT_LISTS) {
    const differs = keptDiffers(text(before, file), text(after, file), idOf)
    added += differs.added
    for (const kind of ['changed', 'went', 'moved']) turned[kind].push(...differs[kind].map((id) => ({ id, file })))
  }
  for (const file of EXAMPLE_TEXTS) turned.strays.push(...strayExampleLines(text(before, file), text(after, file)).map((id) => ({ id, file })))
  return { written: paths.filter((path) => text(before, path) !== text(after, path)), added, ...turned }
}

/** Whether a change turned a line that a new shape must not turn. */
const turnedAnOldLine = (change) => change.changed.length + change.went.length + change.moved.length + change.strays.length > 0

const count = (many, one) => `${many} ${one}${many === 1 ? '' : 's'}`

/** Lines by their id, each id once with every file that holds such a line: "a (x.txt, y.txt), b (x.txt)". */
function byId(lines) {
  const files = new Map()
  for (const { id, file } of lines) files.set(id, [...(files.get(id) ?? []), file])
  return [...files].map(([id, of]) => `${id} (${of.join(', ')})`).join(', ')
}

/** The clauses that name the lines a new shape must not turn; none where no such line turned. */
function redClauses(change) {
  const kinds = [
    ['CHANGED', change.changed],
    ['WENT', change.went],
    ['MOVED', change.moved],
    [`NOT OF "${EVERY_SHAPE_EXAMPLE}"`, change.strays],
  ]
  return kinds.filter(([, lines]) => lines.length > 0).map(([word, lines]) => `${word}: ${byId(lines)}`)
}

/** Whether a made file is a text of the examples. */
const isExampleText = (path) => EXAMPLE_TEXTS.includes(path)

/** The one sentence at the end of a run. `inRed` marks the clauses that name a turned line. */
export function sentenceOf(change, { failed = false, inRed = (words) => words } = {}) {
  const red = redClauses(change).map(inRed)
  const clauses = [
    ...(failed ? ['a test that makes the files failed, read its words above'] : []),
    ...(change.written.length === 0 ? ['no made file changed'] : [`wrote ${count(change.written.length, 'made file')} again`, `${count(change.added, 'line')} added to the kept lists`]),
    ...red,
    ...(red.length > 0 ? ['read the difference before you commit it'] : []),
    ...(red.length === 0 && change.written.length > 0 ? ['no kept line of an older shape changed, went or moved', `no example changed${change.written.some(isExampleText) ? ` but "${EVERY_SHAPE_EXAMPLE}"` : ''}`] : []),
  ]
  const said = clauses.join('; ')
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}.`
}

/** The exit code of a run: 2 where a test failed, 1 where an older line turned, else 0. */
export const exitCodeOf = (change, failed) => (failed ? 2 : turnedAnOldLine(change) ? 1 : 0)

/** The text of each made file that is there, by its path. */
function read(root) {
  const there = madeFiles(root).filter((path) => existsSync(join(root, path)))
  return Object.fromEntries(there.map((path) => [path, readFileSync(join(root, path), 'utf8')]))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const before = read(ROOT)
  const run = spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', ...MAKERS, '-u', ...process.argv.slice(2)], { cwd: ROOT, stdio: 'inherit' })
  const failed = run.status !== 0
  const change = whatChanged(before, read(ROOT))
  const coloured = process.stdout.isTTY && !process.env.NO_COLOR
  console.log(sentenceOf(change, { failed, inRed: coloured ? (words) => `\u001b[31m${words}\u001b[39m` : undefined }))
  process.exit(exitCodeOf(change, failed))
}
