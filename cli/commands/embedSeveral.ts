import { showBare, showSome } from '../../src/api/fields'
import { summarize } from '../../src/api/outline'
import { SCRIPT_LINE_BESIDE } from '../../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_FILE } from '../../src/embed/block/blockAddress.mjs'
import type { BlockOptions } from '../../src/embed/block/blockOptions'
import { brandFontFiles } from '../brandFontFiles'
import { embedSaid, notYetSaid } from '../../src/embed/block/blockSaid'
import { SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { MOST_OF_MANY, pageOfMany, TITLE_OF_MANY } from '../../src/embed/block/pageOfMany'
import type { DiagramOnPage } from '../../src/embed/block/pageOfMany'
import { text } from '../args'
import type { Parsed } from '../args'
import { identity } from '../command'
import type { Context, Outcome } from '../command'
import { CliError, EXIT } from '../errors'
import type { ExitCode } from '../errors'
import { bytes, keptSaid, plural } from '../format'
import { diagramsAsked, labelsSaid, oneByOne } from '../many'
import type { DiagramAsked, Item, Ran } from '../many'
import { pathSaid } from '../pathSaid'
import { besideSaid, drawingTaken, pageAt, pageWritten, partsLeftSaid, refusePageOverDrawing } from './embedPage'
import type { Page } from './embedPage'
import { laidThenPage, lookedBeside, partsLeftBeside } from './viewerBesidePage'
import type { AppCopy, PartsLeft } from './viewerBesidePage'

/**
 * `superglass embed` over several diagrams: one page with each of them live under its name, or, with no page
 * named, their elements and the script line once. The runner of every command over several (../many) opens them
 * in their order. Standard output is the HTML or what is said of the page, so what is said of one diagram goes
 * to standard error. A page is written last, when all of it is in hand.
 */

export { MOST_OF_MANY }

/** The most diagrams that the answer names; the rest are counted. */
export const NAMED_ON_THE_PAGE = 40

/** What a command line asks of the HTML, beside which diagrams. */
export interface SeveralAsked {
  options: BlockOptions
  /** The elements alone, without the script line. */
  bodyAlone: boolean
  published: boolean
  /** The copy of the app whose viewer goes beside the page: handed in where --offline was given. */
  app: AppCopy | undefined
}

/** A diagram that was read: what the page holds of it, and what is to say of it. */
export interface Laid extends DiagramOnPage {
  label: string
  pastViewer?: boolean
  outside?: number
}

/** The diagrams in hand, and how long their elements are together. Past the bound no element is kept, so the length alone grows. */
interface InHand {
  laid: Laid[]
  length: number
}

/** Reads one diagram and lays its element in hand. One that is too large for a block has its place without an element. */
async function laidOne(ctx: Context, { label, open }: DiagramAsked, { options }: SeveralAsked, page: Page | undefined, hand: InHand): Promise<Outcome> {
  const handle = await open()
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const read = await handle.read()
  // A drawing of a folder is found for good only by its read, so the look is taken again.
  if (page !== undefined) await refusePageOverDrawing(page, handle)
  const { document, warnings } = drawingTaken(handle, read)
  const made = embedSaid(document, options, await brandFontFiles(document, handle))
  if ('refused' in made) {
    hand.laid.push({ label, name: document.name })
    throw new CliError(made.refused, EXIT.refused)
  }
  const { name, div, length, pastViewer, picturesOutside, modelsOutside, font } = made
  hand.length += div.length
  if (hand.length > MOST_OF_MANY) for (const one of hand.laid) one.element = ''
  hand.laid.push({ label, name, element: hand.length > MOST_OF_MANY ? '' : div, pastViewer, outside: picturesOutside + modelsOutside })
  if (!ctx.json) {
    for (const warning of warnings) ctx.io.err(`Warning: ${label}: ${warning}`)
    const kept = keptSaid(read.kept)
    if (kept !== undefined) ctx.io.err(`${label}: ${kept}`)
    if (font !== undefined) ctx.io.err(`Note: ${label}: ${font}`)
  }
  const outside = { ...(picturesOutside > 0 ? { picturesOutside } : {}), ...(modelsOutside > 0 ? { modelsOutside } : {}) }
  const body = page === undefined && hand.length <= MOST_OF_MANY ? { body: div } : {}
  return { json: { ...identity(handle), name, ...body, bytes: length, shapes: summarize(document).totalShapes, ...(pastViewer ? { pastViewer } : {}), ...outside, ...(font === undefined ? {} : { font }), warnings, ...read.kept }, text: '' }
}

/** How the runner answered, as far as this command reads it. */
interface Answered {
  json: { results: Array<{ ok: boolean; error?: string; exit?: ExitCode }> }
  exit: ExitCode
  ran: Ran
}

/** Every item through the runner, with nothing written by it: under `json` it hands over what it would say. */
async function answered(ctx: Context, items: readonly Item[]): Promise<Answered> {
  let ran: Ran = { of: items.length, done: 0, failed: [], notTried: 0, stopped: false }
  const { json, exit } = await oneByOne({ ...ctx, json: true }, items, (went) => {
    ran = went
    return ''
  })
  return { json: json as Answered['json'], exit: exit ?? EXIT.ok, ran }
}

/** The refusals, each in the words of the runner. */
const refusalsSaid = ({ json, ran }: Answered): string[] =>
  json.results.filter(({ ok }) => !ok).map(({ error }, at) => `${ran.failed[at]}: not done: ${error}`)

/** Whether a refusal holds for all of the HTML, also where it came with the last diagram: no server answers, or the page would be written over a drawing. */
const holdsForAll = ({ json }: Answered): boolean => json.results.some(({ exit }) => exit === EXIT.unavailable || exit === EXIT.usage)

/** Why there is no HTML: the run ended at what holds for all of it, or none of the diagrams could be laid. */
function nothingSaid(answer: Answered): string {
  const { of, failed, notTried } = answer.ran
  if (!holdsForAll(answer)) return `None of the ${of} can be shown, so nothing was written.`
  return `Stopped at ${failed[failed.length - 1]}: ${notTried} not tried, so nothing was written.`
}

/** The notes on what the HTML shows otherwise than the app, each with the diagrams that it holds for. */
export function notesOn(laid: readonly Laid[]): string[] {
  const those = (holds: (one: Laid) => boolean): string[] => laid.filter(holds).map(({ label }) => label)
  const past = those(({ pastViewer }) => pastViewer === true)
  const outside = those(({ outside: count = 0 }) => count > 0)
  return [
    ...(past.length > 0 ? [`too large for the embedded viewer, so the page shows a sentence in the place of ${labelsSaid(past)}.`] : []),
    ...(outside.length > 0 ? [`pictures and 3D models that are stored outside a diagram are not in the HTML, and their places show without them: ${labelsSaid(outside)}.`] : []),
  ]
}

/** The first line on a page that was written: how large it is, which diagrams are live on it, and which are not. */
function pageSaid(at: string, size: number, shown: readonly Laid[], { of, failed }: Ran): string {
  const count = shown.length === of ? plural(of, 'diagram') : `${shown.length} of ${plural(of, 'diagram')}`
  const not = failed.length > 0 ? ` Not on it: ${labelsSaid(failed)}.` : ''
  return `Wrote ${pathSaid(at)} (${bytes(size)}): ${count}, live: ${showSome(shown.map(({ label }) => label), showBare, NAMED_ON_THE_PAGE)}.${not}`
}

export const WHOLE = 'It holds the whole of each diagram, also notes, decisions, kept runs, hidden layers and the files of a factory folder it was made from: whoever has the page can read them.'
const OPENS_ALONE = 'The page opens from the file with no internet: keep the two files beside it.'
const LOADS_THE_VIEWER = 'The page needs the internet when it opens: it loads the viewer. With --offline the viewer stands beside it.'

/** The HTML of several diagrams: written as a page where --out names one, else printed. */
export async function severalSaid(ctx: Context, args: Parsed, asked: SeveralAsked): Promise<Outcome> {
  const { bodyAlone, published, app, options } = asked
  const out = text(args, 'out')
  const page = out === undefined ? undefined : pageAt(out, ctx)
  // The looks of --offline come before the first diagram is read: what they refuse holds for all of them.
  const toLay = page === undefined || app === undefined ? undefined : await lookedBeside(page.at, app)
  const partsLeft: PartsLeft = page === undefined || toLay === undefined ? { named: [], count: 0 } : await partsLeftBeside(page.at)
  const hand: InHand = { laid: [], length: 0 }
  const items = (await diagramsAsked(ctx, args)).map((one): Item => ({ label: one.label, named: one.named, run: () => laidOne(ctx, one, asked, page, hand) }))
  const answer = await answered(ctx, items)
  const { ran, exit } = answer
  if (!ctx.json) for (const refusal of refusalsSaid(answer)) ctx.io.err(refusal)
  const shown = hand.laid.filter(({ element }) => element !== undefined)
  if (holdsForAll(answer) || shown.length === 0) {
    if (ctx.json) return { json: answer.json, text: '', exit }
    throw new CliError(nothingSaid(answer), exit)
  }
  const script = toLay === undefined ? SCRIPT_LINE : SCRIPT_LINE_BESIDE
  const html = page === undefined ? [...shown.map(({ element }) => element), ...(bodyAlone ? [] : [script])].join('\n') : pageOfMany(text(args, 'title') ?? TITLE_OF_MANY, hand.laid, script)
  // Past the bound the elements were let go, so their length stands for the HTML.
  const size = Math.max(hand.length, html.length)
  if (size > MOST_OF_MANY) {
    const what = page === undefined ? 'The HTML' : 'The page'
    throw new CliError(`${what} would be ${bytes(size)}, and it holds ${bytes(MOST_OF_MANY)} at the most, so nothing was written. Name fewer diagrams.`, EXIT.refused, { bytes: size, most: MOST_OF_MANY })
  }
  const notYet = toLay === undefined ? notYetSaid(published) : undefined
  if (!ctx.json) {
    const notes = [...notesOn(shown), ...(notYet === undefined ? [] : [notYet]), ...(partsLeft.count > 0 ? [partsLeftSaid(partsLeft)] : [])]
    for (const note of notes) ctx.io.err(`Note: ${note}`)
  }
  const writePage = page === undefined ? undefined : () => pageWritten(page.at, html)
  const laid = page === undefined || toLay === undefined || writePage === undefined ? undefined : await laidThenPage(page.at, toLay, writePage)
  const wrote = laid === undefined ? await writePage?.() : laid.wrote
  return {
    json: {
      contract: BLOCK_CONTRACT,
      script: toLay === undefined ? VIEWER_ADDRESS : VIEWER_FILE,
      head: script,
      ...answer.json,
      options,
      most: MOST_OF_MANY,
      ...(wrote === undefined ? { bytes: size } : { out: wrote.at, bytes: wrote.size }),
      ...(laid === undefined ? {} : { beside: laid.beside }),
      ...(partsLeft.count === 0 ? {} : { partsLeft: partsLeft.named, partsLeftCount: partsLeft.count }),
      ...(notYet === undefined ? {} : { notPublished: notYet }),
    },
    text: wrote === undefined ? html : [pageSaid(wrote.at, wrote.size, shown, ran), ...(laid?.beside ?? []).map(besideSaid), laid === undefined ? LOADS_THE_VIEWER : OPENS_ALONE, WHOLE].join('\n'),
    exit,
  }
}
