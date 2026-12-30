import type JSZip from 'jszip'
import { levelsOf } from '../../api/levels'
import { MOST_FILES, namesTaken, stemOf } from '../../api/namesOfMany'
import type { Inside } from '../../api/namesOfMany'
import { PICTURE_SIZE } from '../../api/pictureNames'
import { brandFilesOf } from '../../look/brandFiles'
import { embedSaid } from '../../embed/block/blockSaid'
import { SCRIPT_LINE } from '../../embed/block/makeBlock'
import { MOST_OF_MANY, pageOfMany, TITLE_OF_MANY } from '../../embed/block/pageOfMany'
import type { DiagramOnPage } from '../../embed/block/pageOfMany'
import { bytesOfPayload } from '../../files/base64'
import { isWholePng } from '../../files/wholePng'
import { cutTo, jsonOf } from '../../model/line'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { bodyUpTo, bytesUpTo } from '../../remote/boundedBody'
import { SEVERAL_SAYS } from './exportSeveralWords'
import { folderOfNow, nameSaid } from './severalListed'
import type { DiagramListed } from './severalListed'

/**
 * Makes what the window "Export several diagrams" was asked for: one page with each diagram live, made here in the
 * browser; a picture of each, or one sheet of small pictures, drawn by the server. One diagram that fails is said
 * and costs nothing but itself. A stop keeps what is made by then.
 */

export type Make = 'page' | 'pictures' | 'sheet'

export interface SeveralAsked {
  make: Make
  rows: readonly DiagramListed[]
  /** For the pictures and the sheet: the diagrams inside the shapes too. A page holds them with their drawing. */
  everyLevel: boolean
  mode: '3d' | '2d'
  /** Pictures of twice the width and twice the height. */
  large: boolean
  /** The folder of the workspace that the rows were listed from, where one was named. */
  folder?: string
}

/** How far a run is: so many of so many are done, and which is made now. */
export interface SeveralStep {
  done: number
  of: number
  now: string
}

export interface SeveralMade {
  /** What there is to save; null where nothing was made. */
  file: { blob: Blob; name: string } | null
  /** How many diagrams are in the file, of how many that were asked for. */
  made: number
  of: number
  /** The diagrams that failed, each with the reason. */
  missing: { name: string; why: string }[]
  /** What the file shows otherwise than the app. */
  notes: string[]
  stopped: boolean
  /** Why the run ended before the last diagram: a reason that holds for all of them. */
  ended?: string
}

/** How many pictures are asked for at a time. The server draws four; the page keeps some of its few connections for its own work. */
const AT_ONCE = 2

/** The most small pictures on one sheet, as the server takes them. */
export const ON_ONE_SHEET = 20

const MB = 1024 * 1024
/**
 * The most bytes of an answer that are read. A drawing: more than a server takes of one unless it is told to. A
 * picture of the largest size that is asked for is a few MB, and a sheet is one in letters. A refusal is a sentence.
 */
const MOST_BYTES = { drawing: 100 * MB, picture: 64 * MB, sheet: 64 * MB, refusal: 64 * 1024 }

/** The longest side of a picture, in pixels: no browser draws a longer one. */
const LONGEST_SIDE = 16_384

/** The most of a reason that is said, in characters. */
const LONGEST_REASON = 300

/** A reason that holds for every diagram: the run ends at it. */
class EndsAll extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const reasonOf = (error: unknown): string => cutTo(nameSaid(error instanceof Error ? error.message : String(error)), LONGEST_REASON)

/** The most lists and objects of an answer that stand in one another. The browser holds a place for each that is open: millions of them end the tab. */
const DEEPEST = 1_000

/** Whether so many lists and objects stand in one another in a JSON text at the most. The brackets in its texts are none. */
function isWithinDepth(json: string, deepest: number): boolean {
  let depth = 0
  for (let at = 0; at < json.length; at++) {
    const letter = json[at]
    if (letter === '"') {
      for (at++; at < json.length && json[at] !== '"'; at++) if (json[at] === '\\') at++
    } else if (letter === '[' || letter === '{') {
      if (++depth > deepest) return false
    } else if (letter === ']' || letter === '}') depth--
  }
  return true
}

/** A text as JSON; undefined where it is none, or stands too deep in itself. */
function jsonIn(text: string): unknown {
  try {
    return isWithinDepth(text, DEEPEST) ? jsonOf(text) : undefined
  } catch {
    return undefined
  }
}

/** Asks the server. A stop goes on as the browser throws it; a server that does not answer, or sends the page elsewhere, ends the run. No other address is asked. */
async function asked(address: string, signal: AbortSignal, body?: object): Promise<Response> {
  let response: Response
  try {
    response = await fetch(address, { signal, cache: 'no-store', redirect: 'manual', ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
  } catch (error) {
    if (signal.aborted) throw error
    throw new EndsAll(SEVERAL_SAYS.serverGone)
  }
  if (response.type === 'opaqueredirect') throw new EndsAll(SEVERAL_SAYS.sentElsewhere)
  if (response.ok) return response
  const said = jsonIn((await bodyUpTo(response, MOST_BYTES.refusal).catch(() => null)) ?? '')
  const why = isRecord(said) && typeof said.error === 'string' ? said.error : SEVERAL_SAYS.answered(response.status)
  // Nothing can be drawn at all: no browser for it, or no built app.
  throw response.status === 503 ? new EndsAll(reasonOf(why)) : new Error(why)
}

const addressOf = (id: string): string => `/api/diagrams/${encodeURIComponent(id)}`

/** What was read of an answer. @throws where it is longer than its bound */
function whole<T>(read: T | null, most: number): T {
  if (read === null) throw new Error(SEVERAL_SAYS.tooLong(most))
  return read
}

/** An answer as JSON, read to its bound; undefined for a text that is none. */
const jsonUpTo = async (response: Response, most: number): Promise<unknown> => jsonIn(whole(await bodyUpTo(response, most), most))

/** The drawing of a row, as the validator takes it. */
async function drawingOf(row: DiagramListed, signal: AbortSignal): Promise<ArchDocument> {
  if (row.open !== undefined) return row.open
  const body = await jsonUpTo(await asked(addressOf(row.id), signal), MOST_BYTES.drawing)
  return parseDocument(isRecord(body) ? body.document : undefined).doc
}

/** A PNG of an answer. @throws where the bytes are no whole one, or it says a size that no picture has */
function pngOf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (!isWholePng(bytes, LONGEST_SIDE)) throw new Error(SEVERAL_SAYS.noPicture)
  return bytes as Uint8Array<ArrayBuffer>
}

/** The bytes of a picture that came as letters. @throws where they are none */
function bytesOfLetters(png: string): Uint8Array {
  try {
    return bytesOfPayload(png)
  } catch {
    throw new Error(SEVERAL_SAYS.noPicture)
  }
}

/** What a run has in hand, and how it says how far it is. */
interface Run {
  signal: AbortSignal
  say: (step: SeveralStep) => void
  missing: SeveralMade['missing']
}

/** How `each` goes through its entries. */
interface Pace {
  /** So many at a time. */
  atOnce: number
  /** Says nothing of how far it is: work before the first diagram is made. */
  quiet?: boolean
}

/**
 * Runs `job` for each entry. One that throws is among the missing, but for a stop and for what ends the run. As one
 * begins and as one ends it says how many are done and the first that is still in work.
 */
async function each<T>(entries: readonly T[], { signal, missing, say }: Run, { atOnce, quiet = false }: Pace, nameOf: (entry: T) => string, job: (entry: T, at: number) => Promise<void>): Promise<void> {
  const inWork = new Set<number>()
  let done = missing.length
  const of = entries.length + done
  let next = 0
  let over: { error: unknown } | undefined
  const tell = (): void => {
    const [first] = inWork
    if (!quiet && first !== undefined) say({ done, of, now: nameOf(entries[first]) })
  }
  const work = async (): Promise<void> => {
    while (next < entries.length && over === undefined) {
      const at = next++
      inWork.add(at)
      tell()
      try {
        signal.throwIfAborted()
        await job(entries[at], at)
      } catch (error) {
        if (signal.aborted || error instanceof EndsAll) over ??= { error }
        else missing.push({ name: nameOf(entries[at]), why: reasonOf(error) })
      }
      inWork.delete(at)
      done += 1
      tell()
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, entries.length) }, work))
  if (over !== undefined) throw over.error
}

/** What a maker leaves in hand as it goes, so that a stop finds it: how many are made, and the file of them. */
interface Hand {
  made: number
  of: number
  notes: () => string[]
  file: () => Promise<SeveralMade['file']>
}

const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

async function makePage({ rows }: SeveralAsked, run: Run, hand: Hand): Promise<void> {
  const laid: DiagramOnPage[] = []
  const past: string[] = []
  const outside: string[] = []
  const fonts = new Set<string>()
  let length = 0
  hand.notes = () => [...(past.length > 0 ? [SEVERAL_SAYS.pastViewer(past)] : []), ...(outside.length > 0 ? [SEVERAL_SAYS.outside(outside)] : []), ...fonts]
  hand.file = async () => ({ blob: new Blob([pageOfMany(TITLE_OF_MANY, laid, SCRIPT_LINE)], { type: 'text/html' }), name: 'diagrams.html' })
  await each(rows, run, { atOnce: 1 }, ({ name }) => name, async (row) => {
    // A block is made in one go: the window draws its line first, and hears a stop.
    await turn()
    const drawing = await drawingOf(row, run.signal)
    const made = embedSaid(drawing, {}, await brandFilesOf(drawing))
    if ('refused' in made) {
      laid.push({ name: row.name })
      throw new Error(made.refused)
    }
    length += made.div.length
    if (length > MOST_OF_MANY) throw new EndsAll(SEVERAL_SAYS.pageTooLarge)
    laid.push({ name: made.name, element: made.div })
    if (made.font !== undefined) fonts.add(made.font)
    if (made.pastViewer) past.push(row.name)
    if (made.picturesOutside + made.modelsOutside > 0) outside.push(row.name)
    hand.made += 1
  })
}

/** One picture that is asked for: a drawing, or a diagram inside a shape of it. */
interface Level {
  row: DiagramListed
  inside: Inside | null
}

const levelSaid = ({ row, inside }: Level): string => (inside === null ? row.name : SEVERAL_SAYS.insideOf(nameSaid(inside.name), row.name))

/** Every picture of a run, in the order of the list. A drawing with diagrams inside is read for their names. */
async function levelsAsked({ rows, everyLevel }: SeveralAsked, run: Run): Promise<Level[]> {
  const found: Level[][] = rows.map((row) => [{ row, inside: null }])
  if (!everyLevel) return found.flat()
  await each(rows, run, { atOnce: AT_ONCE, quiet: true }, ({ name }) => name, async (row, at) => {
    if (row.inside === 0) return
    found[at] = []
    const levels = levelsOf(await drawingOf(row, run.signal))
    found[at] = levels.map(({ diagram, name = '' }) => ({ row, inside: diagram === null ? null : { id: diagram, name } }))
  })
  return found.flat()
}

/** One file as it is, several in a .zip, or none. */
async function filesTogether(files: readonly { name: string; bytes: Uint8Array<ArrayBuffer> }[], zipName: string): Promise<SeveralMade['file']> {
  if (files.length === 0) return null
  if (files.length === 1) return { blob: new Blob([files[0].bytes], { type: 'image/png' }), name: files[0].name }
  const zip: JSZip = new (await import('jszip')).default()
  for (const { name, bytes } of files) zip.file(name, bytes)
  // A PNG is pressed already.
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' }), name: zipName }
}

async function makePictures(ask: SeveralAsked, run: Run, hand: Hand): Promise<void> {
  const levels = await levelsAsked(ask, run)
  if (levels.length > MOST_FILES) throw new EndsAll(SEVERAL_SAYS.tooMany(levels.length))
  hand.of = levels.length + run.missing.length
  const taken = namesTaken()
  const names = levels.map((level) => {
    const stem = stemOf(level.row.id, level.inside)
    let name = `${stem}.png`
    for (let again = 2; taken.take(name, '') !== undefined; again += 1) name = `${stem}-${again}.png`
    return name
  })
  const files: ({ name: string; bytes: Uint8Array<ArrayBuffer> } | undefined)[] = levels.map(() => undefined)
  hand.file = () => filesTogether(files.filter((file) => file !== undefined), 'pictures.zip')
  const size = ask.large ? { scale: 2 } : PICTURE_SIZE
  // As a screenshot has it, the names in a 3D picture face whoever looks.
  const options = { mode: ask.mode, ...size, ...(ask.mode === '3d' ? { labelMode: 'billboard' } : {}) }
  await each(levels, run, { atOnce: AT_ONCE }, levelSaid, async (level, at) => {
    const answer = await asked(`${addressOf(level.row.id)}/export`, run.signal, { format: 'png', options: { ...options, ...(level.inside === null ? {} : { diagram: level.inside.id }) } })
    files[at] = { name: names[at], bytes: pngOf(whole(await bytesUpTo(answer, MOST_BYTES.picture), MOST_BYTES.picture)) }
    hand.made += 1
  })
}

async function makeSheets(ask: SeveralAsked, run: Run, hand: Hand): Promise<void> {
  const levels = await levelsAsked(ask, run)
  if (levels.length > MOST_FILES) throw new EndsAll(SEVERAL_SAYS.tooMany(levels.length))
  hand.of = levels.length + run.missing.length
  const sheets = Array.from({ length: Math.ceil(levels.length / ON_ONE_SHEET) }, (_, at) => levels.slice(at * ON_ONE_SHEET, (at + 1) * ON_ONE_SHEET))
  const files: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = []
  hand.file = () => filesTogether(files, 'sheets.zip')
  let begun = 0
  for (const [at, cells] of sheets.entries()) {
    run.say({ done: begun, of: hand.of, now: SEVERAL_SAYS.sheet(at + 1, sheets.length) })
    begun += cells.length
    try {
      run.signal.throwIfAborted()
      const of = cells.map(({ row, inside }) => ({ id: row.id, ...(inside === null ? {} : { diagram: inside.id }) }))
      const body = await jsonUpTo(await asked('/api/sheet', run.signal, { of, options: { mode: ask.mode } }), MOST_BYTES.sheet)
      if (!isRecord(body) || typeof body.png !== 'string' || !Array.isArray(body.cells)) throw new Error(SEVERAL_SAYS.noPicture)
      files.push({ name: at === 0 ? 'sheet.png' : `sheet-${at + 1}.png`, bytes: pngOf(bytesOfLetters(body.png)) })
      for (const [nth, level] of cells.entries()) {
        const cell: unknown = body.cells[nth]
        if (isRecord(cell) && cell.ok === true) hand.made += 1
        else run.missing.push({ name: levelSaid(level), why: isRecord(cell) && typeof cell.error === 'string' ? reasonOf(cell.error) : SEVERAL_SAYS.noPicture })
      }
    } catch (error) {
      if (run.signal.aborted || error instanceof EndsAll) throw error
      for (const level of cells) run.missing.push({ name: levelSaid(level), why: reasonOf(error) })
    }
  }
}

const MAKERS: Record<Make, (ask: SeveralAsked, run: Run, hand: Hand) => Promise<void>> = { page: makePage, pictures: makePictures, sheet: makeSheets }

/** How many pictures or live diagrams these rows come to. */
export const countAsked = ({ make, rows, everyLevel }: Pick<SeveralAsked, 'make' | 'rows' | 'everyLevel'>): number =>
  rows.length + (everyLevel && make !== 'page' ? rows.reduce((count, { inside }) => count + inside, 0) : 0)

/** Holds a run to the workspace that its rows were ticked in: another may be opened behind the same address. A server that names no folder is not held to one. */
async function holdToWorkspace({ folder }: SeveralAsked): Promise<void> {
  if (folder === undefined) return
  const now = await folderOfNow()
  if (now !== undefined && now !== folder) throw new EndsAll(SEVERAL_SAYS.otherWorkspace)
}

/** Makes what is asked for. It never throws: what went wrong is in the answer. `signal` stops it. */
export async function makeSeveral(ask: SeveralAsked, signal: AbortSignal, say: Run['say']): Promise<SeveralMade> {
  const run: Run = { signal, say, missing: [] }
  const hand: Hand = { made: 0, of: countAsked(ask), notes: () => [], file: async () => null }
  let ended: string | undefined
  try {
    await holdToWorkspace(ask)
    await MAKERS[ask.make](ask, run, hand)
  } catch (error) {
    if (!signal.aborted) ended = reasonOf(error)
  }
  // A page past its bound would be a page without some of the diagrams that were asked for: there is none.
  const whole = ended === undefined || ask.make !== 'page'
  let file: SeveralMade['file'] = null
  try {
    if (hand.made > 0 && whole) {
      await holdToWorkspace(ask)
      file = await hand.file()
    }
  } catch (error) {
    ended = reasonOf(error)
  }
  return { file, made: file === null ? 0 : hand.made, of: hand.of, missing: run.missing, notes: file === null ? [] : hand.notes(), stopped: signal.aborted, ...(ended === undefined ? {} : { ended }) }
}
