import type { ParseArgsOptionsConfig } from 'node:util'
import { show } from '../../src/api/fields'
import { summarize } from '../../src/api/outline'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from '../../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_FILE, VIEWER_IS_PUBLISHED } from '../../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../../src/embed/block/blockForm'
import { BLOCK_OPTIONS } from '../../src/embed/block/blockOptions'
import type { BlockOption, BlockOptions } from '../../src/embed/block/blockOptions'
import { AS_WIDE_AS_THE_SCREEN } from '../../src/embed/block/blockPage'
import { lettersOfText } from '../../src/look/brandFiles'
import { brandFontFiles } from '../brandFontFiles'
import { fontOfBlockSaid, notYetSaid } from '../../src/embed/block/blockSaid'
import { htmlText } from '../../src/embed/block/blockText'
import { makeBlock, SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { isPicture } from '../../src/files/kinds'
import { everyDiagram, usedFiles } from '../../src/files/refs'
import { entryOf } from '../../src/files/table'
import type { ArchDocument } from '../../src/model/types'
import { serializeDocument } from '../../src/model/validate'
import { NAME as PRODUCT_NAME, TECH } from '../../src/name.mjs'
import { bodyModel } from '../../src/solid/body'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { bytes, plural } from '../format'
import { asksSeveral, MOST_NAMED, oneAsked, SEVERAL_OPTIONS } from '../many'
import { pathSaid } from '../pathSaid'
import { openDiagram } from '../where'
import { besideSaid, drawingTaken, pageAt, pageWritten, partsLeftSaid, refusePageOverDrawing } from './embedPage'
import { MOST_OF_MANY, severalSaid } from './embedSeveral'
import { laidThenPage, lookedBeside, PARTS_NAMED, partsLeftBeside, thisCopy } from './viewerBesidePage'
import type { AppCopy, PartsLeft } from './viewerBesidePage'

/**
 * `superglass embed`: the block of HTML that shows a diagram in a page of a person's own, printed from the
 * drawing alone. The block is made by the one maker (src/embed/block) of the drawing as the validator took
 * it, written anew as its file is written: this command reads the drawing, hands it over and prints what
 * comes back. It starts no browser, asks no network and writes nothing but the page that --out names and,
 * with --offline, the two files of the viewer beside that page (./viewerBesidePage).
 */

const NAME = 'embed'

/** The length of a block's attribute from which a note says that a page with it opens slower: 256 KB. */
const NOTE_FROM = 256 * 1024

/** The title of a page whose drawing has no name. */
const NO_NAME = 'A diagram'

/** A word of the command line that stands in a line to type as it is: no blank and no mark that a shell reads. */
const PLAIN_WORD = /^[\w./~-]{1,60}$/

/** Where the first line of an option's help begins its words. */
const HELP_COLUMN = 25

/** The options of a block as flags: one for each row of the table, each taking a text. */
const BLOCK_FLAGS: ParseArgsOptionsConfig = Object.fromEntries(BLOCK_OPTIONS.map(({ name }) => [name, { type: 'string' } as const]))

/** A row of the table as the help says it: the flag with what it does, then what it takes and what holds without it. */
function optionHelp({ name, takes, says, default: unset }: BlockOption): string {
  return [`  --${name} <${name}>`.padEnd(HELP_COLUMN) + says, `Takes ${takes}.`, `Not given: ${unset}.`].join(`\n${' '.repeat(HELP_COLUMN)}`)
}

/**
 * The value of an option as its row takes it: the text as it was typed or, where the text is digits alone, the
 * number that it writes. Undefined where the row takes neither.
 */
function taken(option: BlockOption, typed: string): unknown {
  const readings: unknown[] = /^\d+$/.test(typed) ? [typed, Number(typed)] : [typed]
  return readings.find((reading) => option.holds(reading))
}

/**
 * The options of the block that were typed, each as its row of the table takes it.
 * @throws UsageError where a value is one that its row does not take
 */
function optionsTyped(args: Parsed): BlockOptions {
  const set: Record<string, unknown> = {}
  for (const option of BLOCK_OPTIONS) {
    const typed = text(args, option.name)
    if (typed === undefined) continue
    const value = taken(option, typed)
    if (value === undefined) throw new UsageError(`--${option.name} takes ${option.takes}; got ${show(typed)}.`, NAME)
    set[option.name] = value
  }
  return set
}

/** One small page that holds a block, as wide as the screen that shows it: its title, which is the name of the drawing where none is given, then the block. Plain ASCII whole. */
function pageOf(name: string, block: string): string {
  return ['<!doctype html>', '<meta charset="utf-8">', AS_WIDE_AS_THE_SCREEN, `<title>${htmlText(name === '' ? NO_NAME : name)}</title>`, block, ''].join('\n')
}

/** How long a block that is refused would be: its length where it was made, or the least that it would be where it was not. */
type Weight = { bytes: number } | { atLeast: number }

/** The refusal of a drawing that makes a longer block than a block may be, with a lighter way as a line to type. */
function tooHeavy(name: string, typed: string, weight: Weight): CliError {
  const diagram = PLAIN_WORD.test(typed) ? typed : '<diagram>'
  const length = 'bytes' in weight ? bytes(weight.bytes) : `more than ${bytes(weight.atLeast)}`
  return new CliError(
    `${show(name)} makes a block of ${length}, and a block holds ${bytes(BLOCK_BOUND)} at the most, so nothing was made. A picture is lighter: ${PRODUCT_NAME.command} export ${diagram} --out picture.svg`,
    EXIT.refused,
    { ...weight, most: BLOCK_BOUND },
  )
}

/**
 * How many pictures the drawing shows whose bytes are not in it: its workspace stores them under their hash,
 * and the block holds what the drawing holds, so the entry without the bytes.
 */
function picturesOutside(document: ArchDocument): number {
  const outside = (id: string): boolean => {
    const file = entryOf(document, id)
    return file !== undefined && isPicture(file.type) && file.data === undefined
  }
  return [...usedFiles(document)].filter(outside).length
}

/**
 * How many 3D models shapes of the drawing stand by whose bytes are not in it, counted by their entries as the
 * pictures are: a model under many shapes is one. Every diagram that the document holds is walked.
 */
function modelsOutside(document: ArchDocument): number {
  const outside = new Set<string>()
  for (const { nodes } of everyDiagram(document)) {
    for (const { kind, parts, file } of Object.values(nodes)) {
      if (file === undefined || outside.has(file)) continue
      const model = bodyModel({ kind, parts, file }, document.files)
      if (model !== null && model.data === undefined) outside.add(file)
    }
  }
  return outside.size
}

/**
 * A kind of file that a block lacks where a workspace stores its bytes outside the drawing: how the drawing is
 * asked for their count, the key of the count in the answer, and the words of the note: what one is called,
 * what the page shows in its place, and what that is shown without.
 */
interface StoredOutside {
  count: (document: ArchDocument) => number
  key: string
  one: string
  left: string
  without: string
}

const STORED_OUTSIDE: readonly StoredOutside[] = [
  { count: picturesOutside, key: 'picturesOutside', one: 'picture', left: 'place', without: 'picture' },
  { count: modelsOutside, key: 'modelsOutside', one: '3D model', left: 'shape', without: 'model' },
]

/** A kind with how many of it the block lacks. */
type Lacked = readonly [kind: StoredOutside, count: number]

/** The kinds of which the block of a drawing lacks at least one, in the order of the table. */
function lackedBy(document: ArchDocument): Lacked[] {
  return STORED_OUTSIDE.map((kind): Lacked => [kind, kind.count(document)]).filter(([, count]) => count > 0)
}

/** What a person is told of the files that are not in the block: how many of each kind, and what the page shows of them. Counts alone: no word of the drawing. */
function outsideSaid(lacked: readonly Lacked[]): string {
  const are = lacked.length === 1 && lacked[0][1] === 1 ? 'is' : 'are'
  const counts = lacked.map(([{ one }, count]) => plural(count, one)).join(' and ')
  const shown = lacked.map(([{ left, without }, count]) => (count === 1 ? `its ${left} without the ${without}` : `their ${left}s without the ${without}s`)).join(', and ')
  return `${counts} that this diagram shows ${are} stored outside the diagram and ${are} not in the block: the embedded diagram shows ${shown}.`
}

/** The script line alone: it is the same for every diagram, so no diagram is read. */
function headSaid(): Outcome {
  return { json: { contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE }, text: SCRIPT_LINE }
}

/**
 * The block of a drawing, printed or written as a page. `app` is the copy of the app whose viewer goes beside
 * the page: handed in where --offline was given, and then the script of the page names the file alone.
 */
async function blockSaid(ctx: Context, args: Parsed, options: BlockOptions, bodyAlone: boolean, published: boolean, app: AppCopy | undefined): Promise<Outcome> {
  const out = text(args, 'out')
  const page = out === undefined ? undefined : pageAt(out, ctx)
  const typed = oneAsked(args)
  const handle = await openDiagram(typed, ctx.globals, ctx.io)
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const read = await handle.read()
  // A drawing of a folder is found for good only by its read: before it the handle knows the file of its first name alone. So the look is taken again.
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const { document, warnings } = drawingTaken(handle, read)
  const written = serializeDocument(document, { compact: true })
  // A block holds this text and more, for writing a text of it as a page takes it only lengthens it: past the bound none is made.
  if (written.length > BLOCK_BOUND) throw tooHeavy(document.name, typed, { atLeast: written.length })
  const files = await brandFontFiles(document, handle)
  const made = makeBlock(JSON.parse(written) as object, options, files ? lettersOfText(files, written) : undefined)
  if ('refused' in made) throw tooHeavy(document.name, typed, { bytes: made.length })
  // Every look of --offline is taken here: before a note is said and before the first byte is written.
  const toLay = page === undefined || app === undefined ? undefined : await lookedBeside(page.at, app)
  const partsLeft: PartsLeft = page === undefined || toLay === undefined ? { named: [], count: 0 } : await partsLeftBeside(page.at)
  const head = toLay === undefined ? made.scriptLine : SCRIPT_LINE_BESIDE
  const block = toLay === undefined ? made.block : `${made.div}\n${head}`
  const note = made.length >= NOTE_FROM ? `this block is ${bytes(made.length)}: a page with it opens slower.` : undefined
  const lacked = lackedBy(document)
  const font = fontOfBlockSaid(document, files)
  // A page with the viewer beside it asks no address, so whether the address answers is nothing to it.
  const notYet = toLay === undefined ? notYetSaid(published) : undefined
  // Standard output is the block alone: the notes go beside it, and as JSON each is a key of the answer.
  if (note !== undefined && !ctx.json) ctx.io.err(`Note: ${note}`)
  if (lacked.length > 0 && !ctx.json) ctx.io.err(`Note: ${outsideSaid(lacked)}`)
  if (font !== undefined && !ctx.json) ctx.io.err(`Note: ${font}`)
  if (notYet !== undefined && !ctx.json) ctx.io.err(`Note: ${notYet}`)
  if (partsLeft.count > 0 && !ctx.json) ctx.io.err(`Note: ${partsLeftSaid(partsLeft)}`)
  const writePage = page === undefined ? undefined : () => pageWritten(page.at, pageOf(text(args, 'title') ?? document.name, block))
  const laid = page === undefined || toLay === undefined || writePage === undefined ? undefined : await laidThenPage(page.at, toLay, writePage)
  const wrote = laid === undefined ? await writePage?.() : laid.wrote
  return {
    json: {
      contract: BLOCK_CONTRACT,
      script: toLay === undefined ? VIEWER_ADDRESS : VIEWER_FILE,
      head,
      body: made.div,
      block,
      bytes: made.length,
      most: BLOCK_BOUND,
      shapes: summarize(document).totalShapes,
      options,
      ...(note === undefined ? {} : { note }),
      ...(font === undefined ? {} : { font }),
      ...Object.fromEntries(lacked.map(([{ key }, count]) => [key, count])),
      ...(wrote === undefined ? {} : { out: wrote.at }),
      ...(laid === undefined ? {} : { beside: laid.beside }),
      ...(partsLeft.count === 0 ? {} : { partsLeft: partsLeft.named, partsLeftCount: partsLeft.count }),
      ...(notYet === undefined ? {} : { notPublished: notYet }),
      ...identity(handle),
      warnings,
      ...read.kept,
    },
    text: wrote !== undefined ? [`Wrote ${pathSaid(wrote.at)} (${bytes(wrote.size)})`, ...(laid?.beside ?? []).map(besideSaid)].join('\n') : bodyAlone ? made.div : made.block,
    warnings,
    kept: read.kept,
  }
}

/** What the help says of the note of a viewer that is not published, for as long as it is not. */
const NOT_YET_HELP = `
The viewer is not published yet, and a note on standard error says so. Until it is, a page with the block
shows one line of text in place of the diagram.
`

const helpWhile = (published: boolean): string => `Prints the block of HTML that shows a diagram live in a page of your own: the element that holds the
diagram, on one line, then the script line that loads the viewer. Nothing else goes to standard output, so the
answer can be appended to a page as it comes.

Several diagrams, or --all, with -o: one page with every diagram live, a gallery. It has a title, a list of
the names, and each diagram under its name. Without -o the elements are printed, then the script line once,
for a page of your own; --body leaves the script line out, and --head prints it alone. A diagram that cannot be
read is said on standard error and the others are shown all the same. One that is too large for a block has its
name on the page and a line that says so. The exit code is then the one of the first that is not shown (3: no
such diagram, 4: too large). All of them hold ${bytes(MOST_OF_MANY)} at the most: past it nothing is written (exit 4).

The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions,
kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.

A diagram file alone is enough: no server, no built app and no browser. The command writes nothing unless -o is
given, and asks no network. A page with the block loads the viewer over the network when it is opened, a page
that the command wrote and a page of your own alike, unless the browser has kept the viewer. A page written
with --offline has the viewer beside it and loads nothing over the network.
${published ? '' : NOT_YET_HELP}
A block holds ${bytes(BLOCK_BOUND)} at the most. A diagram that makes a longer one is refused (exit 4) and nothing
is printed; a picture of it is lighter. From ${bytes(NOTE_FROM)} a note on standard error says that a page with the
block opens slower.

A picture whose bytes a workspace stores outside the diagram is not in the block, and neither is a 3D model
that a shape stands by. A note on standard error says how many of each there are: the embedded diagram shows
the places of such pictures without the pictures, and the shapes of such models without the models.

Arguments
${DIAGRAM_ARGUMENT}
                         (--head takes no diagram)

Options
  --all                  every diagram of the workspace, in the order of "${PRODUCT_NAME.command} list"
  --head                 print the script line alone. It is the same for every diagram, so it takes no diagram
  --body                 print the element alone
${BLOCK_OPTIONS.map(optionHelp).join('\n')}
  -o, --out <file.html>  write one small page that holds the block, to look at it. The name ends in .html
                         or .htm, and a file that is there is replaced, but never the diagram file that is
                         read. Not with --head or --body
  --title <text>         with -o: the title of the page. Not given: Diagrams, or the name of the one diagram
  --every-level          not taken: a click on a shape in the page opens the diagram inside it
  --offline              with -o: also write the viewer (${VIEWER_FILE}) and its licences (${NOTICES_FILE})
                         beside the page. The page then names the file alone and shows its diagram with no
                         internet: keep the three files together. A file that is already there under either
                         name is left if it is the same and refused (exit 4) if it is not, and then no page
                         is written either: neither of the two is ever written over. The page itself is
                         replaced as -o always replaces it, but not with this option where it is a hard
                         link to another file or its folder is inside the built app (exit 4). A stop of
                         the command takes its unfinished file off first. This option alone needs the
                         built viewer of this copy of ${PRODUCT_NAME.display} (exit 5 without it)

${GLOBAL_HELP}
                         (with --json: { contract, script, head, body, block, bytes, most, shapes, options,
                         note, picturesOutside, modelsOutside, out, beside, notPublished, id, warnings,
                         keptProperties, keptPropertiesCount }: block is body, a line break, head; bytes is
                         the length that most is held against; picturesOutside and modelsOutside are how
                         many pictures and 3D models are not in the block; notPublished is the sentence of a
                         viewer that is not published yet; note, picturesOutside, modelsOutside, out and
                         notPublished only where there is one; with --offline, beside is the two files beside
                         the page, each { file, out, bytes, written }, partsLeft is up to ${PARTS_NAMED} files there
                         that an earlier run may have left unfinished and partsLeftCount how many there
                         are, only where there is one, script is the name of the viewer's file alone, and
                         head and block hold that script line; with --head: { contract, script, head }; for
                         several { contract, script, head, of, done, failed, results, options, bytes, most,
                         out, beside }: an entry of results is { id, ok: true, name, body, bytes, shapes,
                         pastViewer, picturesOutside, modelsOutside, warnings }, or { id, ok: false, error,
                         exit }; bytes beside results is the size of the HTML; body only without -o;
                         pastViewer where the diagram is too large for the viewer; notTried where it
                         stopped)

Examples
  ${PRODUCT_NAME.command} ${NAME} checkout >> report.html
  ${PRODUCT_NAME.command} ${NAME} --head
  ${PRODUCT_NAME.command} ${NAME} ./checkout${TECH.drawing.written} --body --view 3d --height 480
  ${PRODUCT_NAME.command} ${NAME} checkout -o look.html
  ${PRODUCT_NAME.command} ${NAME} checkout -o report/checkout.html --offline
  ${PRODUCT_NAME.command} ${NAME} --all --offline -o gallery.html
  ${PRODUCT_NAME.command} ${NAME} checkout billing --title "The shop" -o shop.html`

const runWhile =
  (published: boolean, app: () => AppCopy): Command['run'] =>
  async (ctx, args) => {
    const head = flag(args, 'head') === true
    const body = flag(args, 'body') === true
    const offline = flag(args, 'offline') === true
    if (head && body) throw new UsageError('Give --head or --body, not both: with neither, the whole block is printed.', NAME)
    if (offline && (head || body || text(args, 'out') === undefined)) throw new UsageError('--offline writes the viewer beside the page that --out writes, so it goes with --out <file.html> and with neither --head nor --body.', NAME)
    if (text(args, 'out') !== undefined && (head || body)) throw new UsageError('--out writes a page with the whole block, so it goes with neither --head nor --body.', NAME)
    const several = asksSeveral(args)
    if (head && several) throw new UsageError('--head prints the script line, which is the same for every diagram: give it without diagrams and without --all.', NAME)
    if (flag(args, 'every-level') === true) throw new UsageError('The page shows every level already: a click on a shape opens the diagram inside it.', NAME)
    if (text(args, 'title') !== undefined && text(args, 'out') === undefined) throw new UsageError('--title is the title of the page that --out writes, so it goes with --out <file.html>.', NAME)
    const options = optionsTyped(args)
    const [set] = Object.keys(options)
    if (head && set !== undefined) throw new UsageError(`--${set} is an option of the element, and --head prints the script line, which holds none: give --${set} where the element is printed.`, NAME)
    if (head) return headSaid()
    const copy = offline ? app() : undefined
    return several ? severalSaid(ctx, args, { options, bodyAlone: body, published, app: copy }) : blockSaid(ctx, args, options, body, published, copy)
  }

/** The command of the list: it reads whether the viewer is published where the fact is typed. */
export const embedCommand: Command = {
  name: NAME,
  group: 'Output',
  summary: 'print the block of HTML that shows a diagram live in a page of your own, or write one page with many diagrams live (a gallery)',
  usage: `${PRODUCT_NAME.command} ${NAME} <diagram> [<diagram> ...] | --all | --head [options]`,
  help: helpWhile(VIEWER_IS_PUBLISHED),
  options: { ...SEVERAL_OPTIONS, head: { type: 'boolean' }, body: { type: 'boolean' }, ...BLOCK_FLAGS, out: { type: 'string', short: 'o' }, title: { type: 'string' }, offline: { type: 'boolean' }, 'every-level': { type: 'boolean' } },
  positionals: [1, MOST_NAMED],
  fewerWith: ['head', ...Object.keys(SEVERAL_OPTIONS)],
  run: runWhile(VIEWER_IS_PUBLISHED, thisCopy),
}

/**
 * The command as it answers in a state of the viewer that is handed in. While the viewer is not published one
 * more note says so, and the help says the note; the block, the element and a page of -o are the same in both.
 * `app` answers the copy of the app whose viewer --offline writes beside a page: this copy, unless one is handed in.
 */
export function embedCommandWhile(published: boolean, app: () => AppCopy = thisCopy): Command {
  return { ...embedCommand, help: helpWhile(published), run: runWhile(published, app) }
}
