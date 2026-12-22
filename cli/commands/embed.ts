import { stat } from 'node:fs/promises'
import path from 'node:path'
import type { ParseArgsOptionsConfig } from 'node:util'
import { show } from '../../src/api/fields'
import { summarize } from '../../src/api/outline'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_IS_PUBLISHED } from '../../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../../src/embed/block/blockForm'
import { BLOCK_OPTIONS } from '../../src/embed/block/blockOptions'
import type { BlockOption, BlockOptions } from '../../src/embed/block/blockOptions'
import { notYetSaid } from '../../src/embed/block/blockSaid'
import { htmlText } from '../../src/embed/block/blockText'
import { makeBlock, SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { isPicture } from '../../src/files/kinds'
import { everyDiagram, usedFiles } from '../../src/files/refs'
import { entryOf } from '../../src/files/table'
import type { ArchDocument } from '../../src/model/types'
import { parseDocument, serializeDocument } from '../../src/model/validate'
import { NAME as PRODUCT_NAME, TECH } from '../../src/name.mjs'
import { bodyModel } from '../../src/solid/body'
import { flag, parserSaid, text } from '../args'
import type { Parsed } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { writeOutput } from '../files'
import { bytes, plural } from '../format'
import { isPath, pathSaid } from '../pathSaid'
import { expandHome, openDiagram } from '../where'
import type { DiagramHandle, ReadDiagram } from '../where'

/**
 * `superglass embed`: the block of HTML that shows a diagram in a page of a person's own, printed from the
 * drawing alone. The block is made by the one maker (src/embed/block) of the drawing as the validator took
 * it, written anew as its file is written: this command reads the drawing, hands it over and prints what
 * comes back. It starts no browser, asks no network and writes nothing but the page that --out names.
 */

const NAME = 'embed'

/** The length of a block's attribute from which a note says that a page with it opens slower: 256 KB. */
const NOTE_FROM = 256 * 1024

/** The title of a page whose drawing has no name. */
const NO_NAME = 'A diagram'

/** The endings of a page that --out writes: no other name is written. A drawing whose own name ends so is held apart by `refusePageOverDrawing`. */
const PAGE_ENDS = /\.html?$/i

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

/** The page of --out: its name as it was typed, and where it is written. */
interface Page {
  typed: string
  at: string
}

/**
 * The page of --out.
 * @throws UsageError where the name is not that of a page
 */
function pageAt(out: string, { io }: Context): Page {
  if (out === '-' || !isPath(out) || !PAGE_ENDS.test(out)) {
    throw new UsageError(`--out takes the name of a page to write, a file that ends in .html or .htm; got ${show(out)}. Without --out the block is printed.`, NAME)
  }
  return { typed: out, at: path.resolve(io.cwd, expandHome(out, io.home)) }
}

/**
 * Whether two paths name one file, by whatever spelling, link or capitals the disk reads them as the same: the
 * file's device and its number there. False where either is not there.
 */
async function oneFile(first: string, second: string): Promise<boolean> {
  const [one, other] = await Promise.all([first, second].map((file) => stat(file, { bigint: true }).catch(() => undefined)))
  return one !== undefined && other !== undefined && one.dev === other.dev && one.ino === other.ino
}

/**
 * Refuses a page whose name is the file of the drawing that is read: the page would replace the drawing.
 * @throws UsageError where they are one file; nothing was written by then
 */
async function refusePageOverDrawing(page: Page, handle: DiagramHandle): Promise<void> {
  const drawing = handle.file()
  if (drawing === null || !(await oneFile(page.at, drawing))) return
  throw new UsageError(`--out ${show(page.typed)} names the drawing that is read, ${handle.describe()}: a page is never written over its drawing, so nothing was written. Give the page a name of its own.`, NAME)
}

/** One small page that holds a block: the name of the drawing as its title, then the block. Plain ASCII whole. */
function pageOf(name: string, block: string): string {
  return ['<!doctype html>', '<meta charset="utf-8">', `<title>${htmlText(name === '' ? NO_NAME : name)}</title>`, block, ''].join('\n')
}

/**
 * Writes a page and says where it stands and how many bytes it is.
 * @throws CliError (exit 4) where the name is a link: nothing is written through it
 */
async function pageWritten(file: string, page: string): Promise<{ at: string; size: number }> {
  const letters = new TextEncoder().encode(page)
  return { at: await writeOutput(file, letters), size: letters.byteLength }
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
 * The drawing that a block is made of, as the validator takes it. A file was read through the validator; what
 * a server answered passes it here, as a file of now does, so that nothing reaches a page from either that
 * the validator leaves out.
 * @throws CliError (exit 4) where a server answered what is no drawing
 */
function drawingTaken(handle: DiagramHandle, read: ReadDiagram): { document: ArchDocument; warnings: string[] } {
  if (handle.kind !== 'server') return read
  const noDrawing = (why: string): CliError => new CliError(`What the server answered for ${handle.describe()} cannot be opened as a drawing: ${why}`, EXIT.refused)
  // The types are a promise of this build's server: one of another build keeps none of them.
  const said: unknown = read.warnings
  if (!Array.isArray(said) || !said.every((warning): warning is string => typeof warning === 'string')) throw noDrawing('its warnings are not a list of sentences.')
  try {
    const { doc, warnings } = parseDocument(read.document)
    return { document: doc, warnings: [...said, ...warnings] }
  } catch (error) {
    throw noDrawing(parserSaid(error))
  }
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

async function blockSaid(ctx: Context, args: Parsed, options: BlockOptions, bodyAlone: boolean, published: boolean): Promise<Outcome> {
  const out = text(args, 'out')
  const page = out === undefined ? undefined : pageAt(out, ctx)
  const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const read = await handle.read()
  // A drawing of a folder is found for good only by its read: before it the handle knows the file of its first name alone. So the look is taken again.
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const { document, warnings } = drawingTaken(handle, read)
  const written = serializeDocument(document, { compact: true })
  // A block holds this text and more, for writing a text of it as a page takes it only lengthens it: past the bound none is made.
  if (written.length > BLOCK_BOUND) throw tooHeavy(document.name, args.positionals[0], { atLeast: written.length })
  const made = makeBlock(JSON.parse(written) as object, options)
  if ('refused' in made) throw tooHeavy(document.name, args.positionals[0], { bytes: made.length })
  const note = made.length >= NOTE_FROM ? `this block is ${bytes(made.length)}: a page with it opens slower.` : undefined
  const lacked = lackedBy(document)
  const notYet = notYetSaid(published)
  // Standard output is the block alone: the notes go beside it, and as JSON each is a key of the answer.
  if (note !== undefined && !ctx.json) ctx.io.err(`Note: ${note}`)
  if (lacked.length > 0 && !ctx.json) ctx.io.err(`Note: ${outsideSaid(lacked)}`)
  if (notYet !== undefined && !ctx.json) ctx.io.err(`Note: ${notYet}`)
  const wrote = page === undefined ? undefined : await pageWritten(page.at, pageOf(document.name, made.block))
  return {
    json: {
      contract: BLOCK_CONTRACT,
      script: VIEWER_ADDRESS,
      head: made.scriptLine,
      body: made.div,
      block: made.block,
      bytes: made.length,
      most: BLOCK_BOUND,
      shapes: summarize(document).totalShapes,
      options,
      ...(note === undefined ? {} : { note }),
      ...Object.fromEntries(lacked.map(([{ key }, count]) => [key, count])),
      ...(wrote === undefined ? {} : { out: wrote.at }),
      ...(notYet === undefined ? {} : { notPublished: notYet }),
      ...identity(handle),
      warnings,
      ...read.kept,
    },
    text: wrote !== undefined ? `Wrote ${pathSaid(wrote.at)} (${bytes(wrote.size)})` : bodyAlone ? made.div : made.block,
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
answer can be appended to a page as it comes. A page with several diagrams takes the script line once
(--head) and one element for each diagram (--body).

The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions,
kept runs): whoever can read the page can read all of it.

A diagram file alone is enough: no server, no built app and no browser. The command writes nothing unless -o is
given, and asks no network. A page with the block loads the viewer over the network when it is opened, a page
that the command wrote and a page of your own alike, unless the browser has kept the viewer.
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
  --head                 print the script line alone. It is the same for every diagram, so it takes no diagram
  --body                 print the element alone
${BLOCK_OPTIONS.map(optionHelp).join('\n')}
  -o, --out <file.html>  write one small page that holds the block, to look at it. The name ends in .html
                         or .htm, and a file that is there is replaced, but never the diagram file that is
                         read. Not with --head or --body

${GLOBAL_HELP}
                         (with --json: { contract, script, head, body, block, bytes, most, shapes, options,
                         note, picturesOutside, modelsOutside, out, notPublished, id, warnings,
                         keptProperties, keptPropertiesCount }: block is body, a line break, head; bytes is
                         the length that most is held against; picturesOutside and modelsOutside are how
                         many pictures and 3D models are not in the block; notPublished is the sentence of a
                         viewer that is not published yet; note, picturesOutside, modelsOutside, out and
                         notPublished only where there is one; with --head: { contract, script, head })

Examples
  ${PRODUCT_NAME.command} ${NAME} checkout >> report.html
  ${PRODUCT_NAME.command} ${NAME} --head
  ${PRODUCT_NAME.command} ${NAME} ./checkout${TECH.drawing.written} --body --view 3d --height 480
  ${PRODUCT_NAME.command} ${NAME} checkout -o look.html`

const runWhile =
  (published: boolean): Command['run'] =>
  async (ctx, args) => {
    const head = flag(args, 'head') === true
    const body = flag(args, 'body') === true
    if (head && body) throw new UsageError('Give --head or --body, not both: with neither, the whole block is printed.', NAME)
    if (text(args, 'out') !== undefined && (head || body)) throw new UsageError('--out writes a page with the whole block, so it goes with neither --head nor --body.', NAME)
    const options = optionsTyped(args)
    const [set] = Object.keys(options)
    if (head && set !== undefined) throw new UsageError(`--${set} is an option of the element, and --head prints the script line, which holds none: give --${set} where the element is printed.`, NAME)
    return head ? headSaid() : blockSaid(ctx, args, options, body, published)
  }

/** The command of the list: it reads whether the viewer is published where the fact is typed. */
export const embedCommand: Command = {
  name: NAME,
  group: 'Output',
  summary: 'print the block of HTML that shows a diagram live in a page of your own',
  usage: `${PRODUCT_NAME.command} ${NAME} <diagram> [--head | --body] [options]`,
  help: helpWhile(VIEWER_IS_PUBLISHED),
  options: { head: { type: 'boolean' }, body: { type: 'boolean' }, ...BLOCK_FLAGS, out: { type: 'string', short: 'o' } },
  positionals: [1, 1],
  fewerWith: ['head'],
  run: runWhile(VIEWER_IS_PUBLISHED),
}

/**
 * The command as it answers in a state of the viewer that is handed in. While the viewer is not published one
 * more note says so, and the help says the note; the block, the element and a page of -o are the same in both.
 */
export function embedCommandWhile(published: boolean): Command {
  return { ...embedCommand, help: helpWhile(published), run: runWhile(published) }
}
