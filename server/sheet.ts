import type { IncomingMessage, ServerResponse } from 'node:http'
import { AskedError, insideAsked, insideNamed, MAIN_DIAGRAM } from '../src/api/asked'
import { isRecord, show, showBare, showSome } from '../src/api/fields'
import { withoutUnseen } from '../src/api/unseen'
import { diagramAsDocument, flattenToRoot } from '../src/model/diagrams'
import type { ArchDocument } from '../src/model/types'
import { cameraAsSent, cameraRead } from './cameraRead'
import { PAGES_AT_MOST, PageLine } from './pagesAtOnce'
import { optionsUnused } from './optionsUnused'
import { isFlatView, isLabelsAsked, LABELS_ASKED } from './pictureNames'
import { STAGE_SIZE } from './render'
import type { ExportedFile, Exporter, ExportRequestOptions } from './render'

/**
 * One picture of several diagrams: a cell for each, with its name and its id in letters under it. Whoever made
 * many diagrams sees at once which of them needs a second look.
 *
 * Each cell is the picture that an export gives of a stage as small as the cell, so that the app keeps the names of
 * the shapes large enough to read there; one whose picture could not be made keeps its place
 * and says why. The cells are put together in a blank page of the browser that drew them, which loads nothing: a
 * name comes from a drawing that anybody may have written, and is painted there as letters, never read as HTML.
 *
 * `POST /api/sheet` makes one for the diagrams of the workspace; the command line makes one for drawings that no
 * server has by the same `makeSheet`.
 */

/** The most cells of one sheet: more diagrams take more sheets. */
export const SHEET_CELLS_AT_MOST = 20

/**
 * The width of every sheet, in pixels, however many cells it has: fewer cells are larger. In twenty cells of this
 * width each of the fifteen names of a drawing is read; at 1600 a stage has no room for all of them, and at 3200 a
 * program that shows pictures of 2000 pixels at the most shows the names smaller.
 */
const SHEET_WIDTH = 2400

/** The longest that the cells of one sheet may take together, in milliseconds. */
const SHEET_TAKES_AT_MOST_MS = 15 * 60_000

/** The most sheets that wait while one is made: each keeps its request, and nothing of a drawing. */
const SHEETS_WAIT_AT_MOST = 20

/** The most bytes of a request for a sheet: 20 ids with the names of diagrams, and a few options. */
const MOST_BODY_BYTES = 256 * 1024

/** The options of an export that a sheet takes: how each diagram is looked at, never which part of it. */
export const SHEET_OPTIONS = ['mode', 'view', 'theme', 'background', 'labelMode'] as const
export type SheetOptions = Pick<ExportRequestOptions, Exclude<(typeof SHEET_OPTIONS)[number], 'background'>> & { background?: unknown }

/** A request for a sheet that is refused before anything is drawn. */
class SheetRefused extends Error {
  readonly status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'SheetRefused'
    this.status = status
  }
}

/** What one cell is of. */
export interface CellFound {
  /** The diagram inside a shape, by its id; null for the main one. */
  diagram: string | null
  name: string
  /** The diagram that the cell shows, with the settings of its drawing. */
  document: ArchDocument
  /** Makes its picture, a PNG, by these options of an export. */
  picture: (options: ExportRequestOptions) => Promise<Pick<ExportedFile, 'bytes' | 'seenFrom'>>
}

/** One cell as it is asked for. `find` reads its drawing when its turn comes, so that one that cannot be read fails alone. */
export interface CellAsked {
  /** What the drawing is called: the first part of what stands under the name. */
  id: string
  /** The diagram inside a shape as it was asked for: what the answer names where no such diagram is found. */
  diagram?: string
  find: () => Promise<CellFound>
}

/** Why a cell was not drawn, with the HTTP status that a request for it alone would be answered with. */
export interface CellFailure {
  error: string
  status: number
}

/**
 * What became of one cell. `name` is absent where the drawing could not be read. `seenFrom`: from where the camera
 * "clearest" looks at this one, in a few words. `said`: the options that changed nothing in its picture, a sentence
 * for each (`optionsUnused`); absent where every option did something.
 */
export type SheetCell = { id: string; diagram: string | null; name?: string } & ({ ok: true; seenFrom?: string; said?: string[] } | ({ ok: false } & CellFailure))

export interface Sheet {
  /** The PNG. */
  bytes: Uint8Array
  width: number
  height: number
  /** In the order of what was asked. */
  cells: SheetCell[]
}

interface Box {
  x: number
  y: number
}

/** Where everything on a sheet stands, in pixels. */
export interface SheetLayout {
  width: number
  height: number
  /** The size of the picture of one cell. */
  cell: { width: number; height: number }
  /** The upper left corner of each picture, row by row. */
  places: Box[]
}

const GAP = 24
/** The size of the letters of a name and of an id. */
const NAME_PX = 28
const ID_PX = 22
/** The room under a picture for its two lines. */
const UNDER = 76

/** The places of `count` cells: two in a row up to four of them, three up to nine, else four. Pure. */
export function sheetLayout(count: number): SheetLayout {
  const columns = count === 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4
  const width = Math.floor((SHEET_WIDTH - GAP * (columns + 1)) / columns)
  const cell = { width, height: Math.round((width * STAGE_SIZE.height) / STAGE_SIZE.width) }
  const places = Array.from({ length: count }, (_, at) => ({
    x: GAP + (at % columns) * (cell.width + GAP),
    y: GAP + Math.floor(at / columns) * (cell.height + UNDER + GAP),
  }))
  return { width: SHEET_WIDTH, height: GAP + Math.ceil(count / columns) * (cell.height + UNDER + GAP), cell, places }
}

/** The most letters of a text that are handed on to be measured against the width of a cell. */
const LETTERS_AT_MOST = 200

/** A text as it is painted on a sheet: one line, with no control and no invisible character. */
export function paintedText(text: string): string {
  // The controls that no list of invisible characters has are blanks of a line.
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what goes
  const line = withoutUnseen(text.slice(0, LETTERS_AT_MOST * 4).replace(/[\s\u0000-\u001f]+/g, ' ')).trim()
  return Array.from(line).slice(0, LETTERS_AT_MOST).join('')
}

/** One cell as the page paints it: its picture, or why there is none. */
interface PaintedCell extends Box {
  png: string | null
  why: string
  name: string
  id: string
}

interface PaintJob {
  layout: Omit<SheetLayout, 'places'>
  cells: PaintedCell[]
  dark: boolean
  letters: { gap: number; name: number; id: number; under: number }
}

/**
 * Runs in the blank page: paints the cells on one canvas and answers its PNG in base64. It is handed over as its
 * source, so it uses nothing from outside itself. Every text goes through `fillText`, in the room of its own cell.
 */
async function paintInPage({ layout, cells, dark, letters }: PaintJob): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const to = canvas.getContext('2d')!
  const ink = dark ? { ground: '#17191d', under: '#24272d', line: '#3d424b', name: '#f3f4f6', id: '#aeb4be' } : { ground: '#eceef1', under: '#ffffff', line: '#c5cad2', name: '#16191d', id: '#4d5560' }
  to.fillStyle = ink.ground
  to.fillRect(0, 0, layout.width, layout.height)
  to.imageSmoothingQuality = 'high'
  to.textBaseline = 'middle'
  const { width, height } = layout.cell

  const say = (text: string, x: number, middle: number, size: number, weight: number, colour: string, room: number): void => {
    to.font = `${weight} ${size}px system-ui, sans-serif`
    to.fillStyle = colour
    let shown = text
    if (to.measureText(text).width > room) {
      const all = Array.from(text)
      let fits = 0
      for (let past = all.length; past - fits > 1; ) {
        const half = (fits + past) >> 1
        if (to.measureText(`${all.slice(0, half).join('')}…`).width <= room) fits = half
        else past = half
      }
      shown = `${all.slice(0, fits).join('')}…`
    }
    // Marks that are piled on a letter stay in the room of its line.
    to.save()
    to.beginPath()
    to.rect(x, middle - size * 0.7, room, size * 1.4)
    to.clip()
    to.fillText(shown, x, middle)
    to.restore()
  }

  for (const { x, y, png, why, name, id } of cells) {
    to.fillStyle = ink.under
    to.fillRect(x, y, width, height)
    if (png !== null) {
      const bytes = Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))
      const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      to.drawImage(picture, x, y, width, height)
      picture.close()
    } else {
      say('Not drawn', x + letters.gap, y + height / 2 - letters.name * 0.75, letters.name, 600, ink.name, width - 2 * letters.gap)
      say(why, x + letters.gap, y + height / 2 + letters.name * 0.75, letters.id, 400, ink.id, width - 2 * letters.gap)
    }
    to.strokeStyle = ink.line
    to.lineWidth = 2
    to.strokeRect(x + 1, y + 1, width - 2, height - 2)
    say(name, x, y + height + letters.under * 0.32, letters.name, 600, ink.name, width)
    if (id !== '') say(id, x, y + height + letters.under * 0.76, letters.id, 400, ink.id, width)
  }
  const made = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (made === null) throw new Error('The picture could not be written.')
  const bytes = new Uint8Array(await made.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/**
 * The options of a sheet, read.
 * @throws SheetRefused for an option that a sheet does not take, or a value that it cannot be
 */
export function readSheetOptions(sent: unknown): SheetOptions {
  if (!isRecord(sent)) throw new SheetRefused('"options" of a sheet must be an object, like { "mode": "3d" }.')
  const read = cameraRead(sent)
  if ('refused' in read) throw new SheetRefused(read.refused)
  const asked = read.options
  const other = Object.keys(asked).find((key) => !SHEET_OPTIONS.some((option) => option === key))
  if (other !== undefined) throw new SheetRefused(`A sheet shows whole diagrams, each at one size: it takes ${SHEET_OPTIONS.map((option) => `"${option}"`).join(', ')} in "options" and nothing else; got ${show(other)}.`)
  const { mode, view, theme, background, labelMode } = asked
  if (mode !== undefined && mode !== '2d' && mode !== '3d') throw new SheetRefused(`"options.mode" must be "2d" or "3d"; got ${show(mode)}.`)
  if (theme !== undefined && theme !== 'dark' && theme !== 'light') throw new SheetRefused(`"options.theme" must be "dark" or "light"; got ${show(theme)}.`)
  if (view !== undefined && typeof view !== 'string') throw new SheetRefused(cameraAsSent(sent)(`"options.view" must be the name of a camera, such as "iso" or "top"; got ${show(view)}.`))
  if (background !== undefined && typeof background !== 'string') throw new SheetRefused(`"options.background" must be "document", "transparent" or "#rrggbb"; got ${show(background)}.`)
  if (labelMode !== undefined && !isLabelsAsked(labelMode)) throw new SheetRefused(`"options.labelMode" must be one of ${LABELS_ASKED.join(', ')}; got ${show(labelMode)}.`)
  return {
    ...(mode === undefined ? {} : { mode }),
    ...(view === undefined ? {} : { view }),
    ...(theme === undefined ? {} : { theme }),
    ...(background === undefined ? {} : { background }),
    ...(labelMode === undefined ? {} : { labelMode }),
  }
}

/**
 * The options of each cell's picture. As a screenshot has it, the names of a 3D picture face the camera unless
 * something else is asked.
 */
function optionsOfCells(asked: SheetOptions, { width, height }: SheetLayout['cell']): ExportRequestOptions {
  const labels = asked.labelMode ?? (isFlatView({ mode: asked.mode, camera: asked.view, views: [] }) ? undefined : 'billboard')
  return { ...asked, ...(labels === undefined ? {} : { labelMode: labels }), viewport: { width, height }, width, height }
}

/** The options of a sheet that changed nothing in the picture of this diagram, as they were asked. The theme is none of them: the paper of the sheet wears it. */
function unusedIn(document: ArchDocument, { mode, view, labelMode }: SheetOptions): { said?: string[] } {
  const said = optionsUnused({ mode, view, labelMode }, 'diagram', 'png', document)
  return said.length > 0 ? { said } : {}
}

/** Who a sheet is made for. */
export interface SheetAsker {
  /** What a failure of one cell is called: whatever `find` or `picture` threw. */
  said: (error: unknown) => CellFailure
  /** Answers yes once nobody waits for the sheet: nothing more is drawn then. */
  gone?: () => boolean
}

/** What draws a sheet out of its cells: the exporter whose browser drew them. */
export type SheetPainter = Pick<Exporter, 'inBlankPage'>

/**
 * One sheet of these cells, at most `SHEET_CELLS_AT_MOST` of them. As many are drawn at a time as a server draws
 * pictures. One that fails keeps its place and its reason; where no picture can be drawn at all (status 503: no
 * built app, no browser) before one was, that is thrown and there is no sheet.
 */
export async function makeSheet(painter: SheetPainter, asked: readonly CellAsked[], options: SheetOptions, { said, gone }: SheetAsker): Promise<Sheet> {
  if (asked.length < 1 || asked.length > SHEET_CELLS_AT_MOST) throw new SheetRefused(`A sheet has 1 to ${SHEET_CELLS_AT_MOST} diagrams; got ${asked.length}.`)
  const { places, ...layout } = sheetLayout(asked.length)
  const ofCells = optionsOfCells(options, layout.cell)
  const cells: SheetCell[] = []
  const pictures: Array<Uint8Array | null> = asked.map(() => null)
  const until = performance.now() + SHEET_TAKES_AT_MOST_MS
  let begun = 0
  let over: { error: unknown } | undefined
  let drawn = false

  const one = async (at: number): Promise<void> => {
    const { id, diagram, find } = asked[at]
    let found: CellFound | undefined
    try {
      if (performance.now() > until) throw new SheetRefused(`The diagrams before it took more than ${SHEET_TAKES_AT_MOST_MS / 60_000} minutes.`, 504)
      found = await find()
      const { bytes, seenFrom } = await found.picture(ofCells)
      pictures[at] = bytes
      drawn = true
      cells[at] = { id, diagram: found.diagram, name: found.name, ok: true, ...(seenFrom === undefined ? {} : { seenFrom }), ...unusedIn(found.document, options) }
    } catch (error) {
      const failure = error instanceof SheetRefused ? { error: error.message, status: error.status } : said(error)
      if (gone?.() || (failure.status === 503 && !drawn)) over ??= { error }
      cells[at] = { id, diagram: (found === undefined ? diagram : found.diagram) ?? null, ...(found === undefined ? {} : { name: found.name }), ok: false, ...failure }
    }
  }
  const work = async (): Promise<void> => {
    while (begun < asked.length && over === undefined) await one(begun++)
  }
  await Promise.all(Array.from({ length: Math.min(PAGES_AT_MOST, asked.length) }, work))
  if (over !== undefined) throw over.error

  const png = await painter.inBlankPage(paintInPage, {
    layout,
    cells: cells.map((cell, at) => {
      const picture = pictures[at]
      const called = cell.diagram === null ? cell.id : `${cell.id} [${cell.diagram}]`
      return {
        ...places[at],
        png: picture === null ? null : Buffer.from(picture).toString('base64'),
        why: cell.ok ? '' : paintedText(cell.error),
        // A drawing that could not be read has no name to say: what it is called stands in its place, once.
        name: paintedText(cell.name ?? called),
        id: cell.name === undefined ? '' : paintedText(called),
      }
    }),
    dark: options.theme === 'dark',
    letters: { gap: GAP, name: NAME_PX, id: ID_PX, under: UNDER },
  } satisfies PaintJob, gone)
  return { bytes: new Uint8Array(Buffer.from(png, 'base64')), width: layout.width, height: layout.height, cells }
}

/** From where each cell is seen, where they are not all seen from one view: said under a sheet by the command and by the tool, and under several files. As many are named as a sheet has. `label`: a cell as its other lines name it. */
export function viewsSaid(cells: ReadonlyArray<{ label: string; seenFrom?: string }>): string[] {
  const seen = cells.filter((cell) => cell.seenFrom !== undefined)
  if (new Set(seen.map(({ seenFrom }) => seenFrom)).size < 2) return []
  const more = seen.length - SHEET_CELLS_AT_MOST
  return [`Each is seen from its own clearest view: ${seen.slice(0, SHEET_CELLS_AT_MOST).map(({ label, seenFrom = '' }) => `${label} from ${showBare(seenFrom)}`).join('; ')}${more > 0 ? `; and ${more} more` : ''}.`]
}

/** What `POST /api/sheet` was sent, read. @throws SheetRefused */
function sheetAsked(body: unknown): { of: Array<{ id: string; diagram?: string }>; options: SheetOptions; asSent: (sentence: string) => string } {
  const form = '{ "of": [ { "id": "shop" }, { "id": "shop", "diagram": "g1" } ], "options": { "mode": "3d" } }'
  if (!isRecord(body) || !Array.isArray(body.of)) throw new SheetRefused(`Send ${form}.`)
  const beside = Object.keys(body).find((key) => key !== 'of' && key !== 'options')
  if (beside !== undefined) throw new SheetRefused(`A sheet takes "of" and "options" and nothing beside them; got ${show(beside)}.`)
  if (body.of.length < 1 || body.of.length > SHEET_CELLS_AT_MOST) throw new SheetRefused(`"of" of a sheet names 1 to ${SHEET_CELLS_AT_MOST} diagrams; got ${body.of.length}. Ask for the others in a sheet of their own.`)
  const of = body.of.map((one: unknown, at) => {
    const { id, diagram, ...rest } = isRecord(one) ? one : {}
    if (typeof id !== 'string' || id === '' || (diagram !== undefined && typeof diagram !== 'string') || Object.keys(rest).length > 0) {
      throw new SheetRefused(`"of[${at}]" must be { "id": "<a diagram>" }, with "diagram" for a diagram inside a shape of it: its id or its name.`)
    }
    return { id, ...(diagram === undefined ? {} : { diagram }) }
  })
  return { of, options: readSheetOptions(body.options ?? {}), asSent: cameraAsSent(isRecord(body.options) ? body.options : undefined) }
}

/** The level of a drawing that a cell names: null for the main diagram. @throws AskedError for one that is not there */
function levelNamed(document: ArchDocument, written: string | undefined): Omit<CellFound, 'picture'> {
  const root = flattenToRoot(document)
  const main = { diagram: null, name: root.name, document: root }
  if (written === undefined) return main
  const inside = insideAsked(root, written, '"diagram"')
  if (inside !== undefined) return { diagram: inside, name: root.diagrams?.[inside]?.name ?? inside, document: diagramAsDocument(root, inside) ?? root }
  if (written === MAIN_DIAGRAM) return main
  const known = Object.values(root.diagrams ?? {})
  throw new AskedError(`"diagram" ${show(written)} is not a diagram inside a shape of it${known.length > 0 ? ` (it has ${showSome(known, insideNamed)})` : ' (it has none)'}.`)
}

export interface SheetRouteOf {
  exporter: Exporter
  /** A drawing of the workspace, by its id. */
  drawing: (id: string) => Promise<ArchDocument>
  /** A failure as the server says it. */
  said: (error: unknown) => CellFailure
  /** The body of a request as JSON, of so many bytes at the most: a longer one is refused with this sentence. */
  readJson: (req: IncomingMessage, limit: number, tooLarge: string) => Promise<unknown>
  send: (res: ServerResponse, status: number, body: unknown) => void
}

/** Why a sheet that waits is given up: nobody is there to be answered. */
const ASKER_LEFT = new Error('Whoever asked for this sheet has gone.')

/** The answers to `POST /api/sheet` of one server: one sheet is made at a time, and the others wait in their order, each for as long as whoever asked is there. */
export function sheetRoute({ exporter, drawing, said, readJson, send }: SheetRouteOf): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const line = new PageLine(() => 1)
  return async (req, res) => {
    const asker = new AbortController()
    res.once('close', () => asker.abort(ASKER_LEFT))
    try {
      const { of, options, asSent } = sheetAsked(await readJson(req, MOST_BODY_BYTES, `A request for a sheet is ${MOST_BODY_BYTES / 1024} KB at the most.`))
      if (line.waits >= SHEETS_WAIT_AT_MOST) throw new SheetRefused(`${SHEETS_WAIT_AT_MOST} sheets wait already. Ask again when some are made.`, 429)
      const gone = (): boolean => req.socket.destroyed
      const cells = of.map(({ id, diagram }): CellAsked => ({
        id,
        ...(diagram === undefined ? {} : { diagram }),
        find: async () => {
          const document = await drawing(id)
          const level = levelNamed(document, diagram)
          return { ...level, picture: (ofCell) => exporter.export(document, 'png', level.diagram === null ? ofCell : { ...ofCell, diagram: level.diagram }, gone) }
        },
      }))
      const made = await line.run(true, async () => (gone() ? null : makeSheet(exporter, cells, options, { said, gone })), asker.signal)
      if (made === null) return
      const { bytes, cells: drawn, ...rest } = made
      const inWordsSent = drawn.map((cell): SheetCell => {
        if (!cell.ok) return { ...cell, error: asSent(cell.error) }
        return cell.said === undefined ? cell : { ...cell, said: cell.said.map(asSent) }
      })
      send(res, 200, { png: Buffer.from(bytes).toString('base64'), ...rest, cells: inWordsSent })
    } catch (error) {
      if (error === ASKER_LEFT) return
      if (!(error instanceof SheetRefused)) throw error
      send(res, error.status, { error: error.message })
    }
  }
}
