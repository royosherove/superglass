/*
 * The one place that is asked for the drawing of an SVG picture.
 *
 * A browser draws an SVG picture from its outlines. Whoever shows one asks here and is handed a canvas on which
 * the picture was drawn once, so that how a picture is drawn, and where, is decided in one place.
 *
 * The rules of the place:
 * 1. The count goes first, inside the place: a picture that breaks a bound (./imageText.ts) is handed to nothing.
 * 2. One picture is drawn at a time: an ask begins when the one before it has its answer.
 * 3. What draws is one parameter of the place: a room apart from the page where one proved itself (./room/client.ts),
 *    else the page's own thread. A picture that the room gave up is never handed to the page's thread.
 * 4. Its answer is held to its form before a drawer sees it: whole sizes, within the longest side, as asked.
 * 5. Nothing of a drawing enters the document: it lives in memory for as long as a drawer holds it.
 * 6. A drawer never draws an SVG address itself, whatever the place answers.
 * 7. One drawing of a picture, and it is the stage's: the stage and every drawer beside it (an export, its preview, a
 *    printed page, a small picture) are answered from the drawing that a room made at the stage's rule of size
 *    (`asTheStageShows`), whoever asked first. A drawer asks `drawnApart` and waits: where a room stands apart it is
 *    handed that drawing, drawn down to the box that it names and written as the door writes a kept picture
 *    (./written.ts), and never the picture's own text. A picture that a room of this page gave up is drawn by none
 *    of them (`drawnHere`).
 * 8. What the rooms drew is remembered under a bound of bytes (`REMEMBERED`): what was used longest ago is let go
 *    first, and a picture that was let go is asked of a room again.
 * 9. Whoever makes a file or a preview hears of each picture that was left out of it, and says how many and why,
 *    in the words of the place where it is said (`hearingWhatIsLeftOut` for an export, `hearingWhatADocumentLeavesOut`,
 *    `hearingWhatAPreviewLeavesOut`): a file once, when it is made; a preview for as long as it stands
 *    (src/export/dialog/usePreview.ts). An ask tells the hearer that it names. A preview and a printed document name
 *    their own at each ask, their table's and their flat drawing's: they hear of those asks and of nothing else, so
 *    neither says what another thing left out. A diagram's small picture and a tile of My shapes say nothing of
 *    what they leave out: they name a hearer that hears nothing (`tellNobody`). Nothing but an export's drawer asks
 *    without a hearer: an ask that names none tells whoever makes an export just now.
 * 10. A writing holds the page's own thread: the writings of drawings that were kept when their drawer's turn came
 *     stand one after the other, each alone between two turns of the page (`inATurnOfItsOwn`), whoever had the
 *     room draw them; a drawing that a room hands over for the very ask that is written is written once, with
 *     the room's work between two of them.
 * 11. A PDF's converter writes the outlines of a plain picture from the picture's own text: it makes no image of
 *     the text and is no drawer. It asks the room first all the same (`ownOnceDrawn`): a picture that a room gave
 *     up is in no PDF, as the stage shows none. Nothing is written of the drawing for it. A picture that the
 *     converter draws otherwise than the stage goes into a PDF as packed pixels (rule 12).
 * 12. A drawer that hands a picture's pixels on as they are (a PDF) is answered them packed (`packedApart`): after
 *     the one drawing, the room draws the picture at the drawer's box, splits its pixels into colours and alpha and
 *     packs each, apart from the page, which unpacks nothing and writes nothing. The parts are kept with the
 *     drawing, by the size drawn, and weigh in what is remembered.
 */

import { countedOf } from './counted'
import { drawnSize } from './drawnSize'
import { brokenAddress, brokenFile, drawnAddress, isSvgAddress, isSvgType, notHeldByAPdfSays, notReadBecause, oneNotDrawn, photoSaysNoSize, tooLargeForAPdfSays, UNSIZED_LEFT_OUT } from './imageText'
import type { ImageBound } from './imageText'
import { SVG_TYPE } from './paintCount'
import { hiddenFrame, roomOf } from './room/client'
import type { AsksRoom, AsksRoomPacked, Holds, LaysRoom, PageRoom, RoomSaid } from './room/client'
import { written } from './written'

interface Size {
  width: number
  height: number
}

/**
 * Why no drawing stands for a picture: a bound of the count (./imageText.ts), or a word of the place. `unreadable`:
 * a browser reads no SVG picture out of the source. `too-slow`: what draws did not answer in its time. `failed`:
 * what draws answered nothing of the form, or the ask was let go. `no-room`: nothing stands that may draw.
 */
export type NotDrawn = ImageBound | 'unreadable' | 'too-slow' | 'failed' | 'no-room'

/** The drawer's own rule: the size to draw at, of the size that the picture says of itself (0 where it says none). */
export type SizeRule = (natural: Size) => Size

/** The picture drawn once: a canvas of the page, `width` by `height`, and the size that the picture said of itself. */
export interface Raster {
  picture: HTMLCanvasElement
  width: number
  height: number
  natural: Size
}

/** No drawing, and why. */
export interface NoDrawing {
  ok: false
  why: NotDrawn
}

export type Drawn = { ok: true; raster: Raster } | NoDrawing

/**
 * The pixels of a drawing as a room packed them apart from the page, for a drawer that hands them on as they are:
 * `width` by `height`, of a picture that says the size `natural` of itself. The page unpacks neither part.
 */
export interface Packed {
  width: number
  height: number
  natural: Size
  /** The zlib stream of the pixels' red, green and blue, three bytes a pixel, row by row from the top, as a canvas gives them: not multiplied by their alpha. */
  colours: ArrayBuffer
  /** The zlib stream of the pixels' alpha, a byte a pixel; null where no pixel is see-through. */
  mask: ArrayBuffer | null
}

export type DrawnPacked = { ok: true; packed: Packed } | NoDrawing

/**
 * What draws behind the place: handed a source that the count took and the rule of the size to draw at, it answers
 * as the place does. A rule that asks for no pixel asks for the picture's own size alone: nothing is then drawn.
 */
export type Inside = (source: string | Blob, size: SizeRule, signal?: AbortSignal) => Promise<Drawn>

/** The questions of the place, as every drawer asks them. */
export interface Place {
  /** The drawing of an SVG address, or of an SVG file as the door typed it. */
  rasterOf: (source: string | Blob, size: SizeRule, signal?: AbortSignal) => Promise<Drawn>
  /** The size that an SVG picture says of itself, with no drawing. */
  sizeOf: (source: string | Blob, signal?: AbortSignal) => Promise<Size | NotDrawn>
  /** The drawing of an SVG address by a room apart from the page and by nothing else: `not-apart` where no frame of this page stands apart. */
  apartOf: (address: string, size: SizeRule, signal?: AbortSignal) => Promise<RoomSaid>
  /** The same drawing with its pixels packed by the room: `not-apart` where no frame of this page stands apart. */
  packedOf: (address: string, size: SizeRule, signal?: AbortSignal) => Promise<DrawnPacked | 'not-apart'>
}

/** The place's own words as the end of a sentence about the picture, as each bound of the count has one. */
export const NOT_DRAWN_BECAUSE = {
  'too-slow': 'it took too long to draw',
  unreadable: 'a browser could not draw it',
  'no-room': 'the browser was too busy to draw it',
} as const

/** The reasons of the place's own for which a picture stands as not drawn, and says why. */
export type OwnReason = 'too-slow' | 'no-room'

/** True for a reason of the place's own. */
export const isOwnReason = (why: unknown): why is OwnReason => why === 'too-slow' || why === 'no-room'

/** What a person can do about a picture that found no room: nothing is wrong with the picture itself. */
const LOAD_AGAIN = 'Load the page again to see it.'

/**
 * What is said once of a picture of a drawing that the place did not draw for a reason of its own. One that took
 * too long is replaced with a PNG of it, as one that breaks a bound of the count is; one that found no room is
 * drawn when the page is loaded again. The place is asked a picture at a time and the sentence stands once for
 * as many as it is true of, so it names no number: it speaks of a picture where the count's own sentence says 1.
 */
export function notDrawnHere(why: OwnReason): string {
  return ofAPicture(oneNotDrawn('of the drawing', NOT_DRAWN_BECAUSE[why], why === 'no-room' ? LOAD_AGAIN : undefined))
}

/** The count's sentence of one picture, as the place says it of a picture: it names no number. */
function ofAPicture(sentence: string): string {
  return sentence.replace(/^1 picture/, 'A picture')
}

/**
 * Why a drawer beside the stage was not handed a picture that the count takes: a reason of the place's own, a
 * picture of which a room handed no drawing, the sum of what one table holds of written pictures, an address
 * for which a flat drawing writes no image: the writer of its text would change it (src/export/svg.ts), or a
 * photo whose first bytes say no size, of which nothing bounds what a browser decodes (./imageText.ts).
 */
type NotHanded = OwnReason | 'unreadable' | 'past-the-bound' | 'not-written' | 'no-size'

/** Why a PDF lacks a picture that its drawer was handed: the picture is too large for a PDF, or a PDF cannot hold it as it is stored. The PDF's maker tells both. */
export type NotInAPdf = 'too-large' | 'not-taken'

/**
 * Why a file draws a band of a Sankey otherwise than the stage, told by the band's id: its writer cannot blend two
 * colours along a band and gives it one, or the band lies where no file holds a place and is left out, or the
 * file shows the drawing in parts and nothing of the band lies in the part of the bar it leaves, nor on any other page.
 */
type BandNotAsDrawn = 'band-one-colour' | 'band-no-place' | 'band-on-no-page'

/**
 * Why a file draws a shape otherwise than the stage, told by the shape's id: its writer cannot draw a fill that
 * runs from one colour to the next (the gradient of a picture, ./run.ts, or of the shape's own fill) and gives
 * the fill its one flat colour. The same is told of the canvas, by a key of its teller's that no id is.
 */
type RunNotAsDrawn = 'run-one-colour'

/** Why a file lacks a picture of the drawing: its drawer was not handed it, or it is a PDF and does not hold it. Or why it draws a band of a Sankey, or a gradient, otherwise than the stage. */
type LeftOut = NotHanded | NotInAPdf | BandNotAsDrawn | RunNotAsDrawn

const ofABand = (why: LeftOut): why is BandNotAsDrawn => why === 'band-one-colour' || why === 'band-no-place' || why === 'band-on-no-page'

/** Where it is said that a picture was left out: after a file was made of the drawing (an export, a printed or saved document), or with the export window's preview. */
type LeftOutOf = 'file' | 'preview'

/** The place's own words of several pictures, as `NOT_DRAWN_BECAUSE` says them of one. */
const SEVERAL_NOT_DRAWN_BECAUSE: Record<keyof typeof NOT_DRAWN_BECAUSE, string> = {
  'too-slow': 'they took too long to draw',
  unreadable: 'a browser could not draw them',
  'no-room': 'the browser was too busy to draw them',
}

/** How a sentence about pictures that were left out ends: of one picture, and of several that were left out for the same reason. */
interface Ending {
  one: string
  several: string
}

/** Why a frame did not draw, then what a person can do about it there: `way` as it is said of one picture, `ways` of several. */
function notByAFrame(why: keyof typeof NOT_DRAWN_BECAUSE, way: string, ways = way): Ending {
  return { one: `${NOT_DRAWN_BECAUSE[why]}.${way}`, several: `${SEVERAL_NOT_DRAWN_BECAUSE[why]}.${ways}` }
}

/** What a person can do about a picture that a frame gave up: the count's own way out for an SVG picture (./imageText.ts), since a PNG is asked of no frame. Said alike wherever the picture is left out. */
const GIVEN_UP = {
  'too-slow': notByAFrame('too-slow', ' Replace it with a PNG of it.', ' Replace them with PNGs of them.'),
  unreadable: notByAFrame('unreadable', ' Replace it with a PNG of it.', ' Replace them with PNGs of them.'),
}

/**
 * What is said of a picture for whose address a flat drawing writes no image, alike wherever it is left out: a
 * PNG or a JPEG that comes in by the app's own doors is written. A PDF says its own sentence of such a picture
 * (./imageText.ts): it tells of its pictures itself, before its pages are written.
 */
const NOT_WRITTEN: Ending = {
  one: 'it cannot be written as it is stored. Replace it with a PNG or a JPEG of it.',
  several: 'they cannot be written as they are stored. Replace each with a PNG or a JPEG of it.',
}

/** The sum of a table is said of the drawing's pictures together: alike where it left one out and where it left several. */
const ofThemAll = (words: string): Ending => ({ one: words, several: words })

/**
 * What is said of pictures that were left out, by where it is said: what lacks them (the stage may show them
 * all the while), then why, and what a person can do about it there. A preview speaks of itself alone: an SVG
 * file keeps a picture's own text and a deck has no table, so the file may hold what its preview left out. Past
 * the sum of a table fewer pictures always help, and smaller ones: a smaller shape helps only once its picture
 * is written smaller than the picture's own size.
 */
const LEFT_OUT_SAYS: Record<LeftOutOf, { lacks: string; because: Record<NotHanded, Ending> }> = {
  file: {
    lacks: 'this file',
    because: {
      ...GIVEN_UP,
      'no-room': notByAFrame('no-room', ' Export again.'),
      'past-the-bound': ofThemAll("the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones."),
      'not-written': NOT_WRITTEN,
      'no-size': UNSIZED_LEFT_OUT,
    },
  },
  preview: {
    lacks: 'this preview',
    because: {
      ...GIVEN_UP,
      'no-room': notByAFrame('no-room', ''),
      'past-the-bound': ofThemAll("the drawing's pictures are too large together to show here."),
      'not-written': NOT_WRITTEN,
      'no-size': UNSIZED_LEFT_OUT,
    },
  },
}

/**
 * What is said of the pictures that a drawer was not handed, by their reasons in the order in which they were
 * told. One picture: that it is left out, and why. Several for one reason: how many, and why. Several for more
 * than one reason: how many, and of the first of them why. Nothing where nothing was left out.
 */
function notHandedSays(reasons: readonly NotHanded[], of: LeftOutOf): string {
  if (reasons.length === 0) return ''
  const { lacks, because } = LEFT_OUT_SAYS[of]
  const first = because[reasons[0]]
  if (reasons.length === 1) return `A picture of the drawing is left out of ${lacks}: ${first.one}`
  const several = `${reasons.length.toLocaleString('en-US')} pictures of the drawing are left out of ${lacks}`
  return reasons.every((why) => why === reasons[0]) ? `${several}: ${first.several}` : `${several}. The first: ${first.one}`
}

/**
 * What is said of the bands of a Sankey that a file or a preview draws otherwise than the stage: once that each
 * band has one colour, however many were told, then how many bands are left out, for each reason by itself.
 */
function bandsSay(reasons: readonly BandNotAsDrawn[], of: LeftOutOf): string {
  const { lacks } = LEFT_OUT_SAYS[of]
  const leftOut = (why: BandNotAsDrawn, because: Ending): string => {
    const bands = reasons.filter((told) => told === why).length
    if (bands === 0) return ''
    return bands === 1 ? `A band of a Sankey is left out of ${lacks}: ${because.one}` : `${bands.toLocaleString('en-US')} bands of a Sankey are left out of ${lacks}: ${because.several}`
  }
  return [
    reasons.includes('band-one-colour') ? `Each band of a Sankey has one colour in ${lacks}: slides cannot blend two colours along a band.` : '',
    leftOut('band-no-place', { one: 'it lies too far out to be drawn.', several: 'they lie too far out to be drawn.' }),
    leftOut('band-on-no-page', { one: 'it lies away from the bar that it leaves.', several: 'they lie away from the bars that they leave.' }),
  ]
    .filter((said) => said !== '')
    .join(' ')
}

/** What is said of the gradients, of pictures and of fills alike, that a file or a preview draws in one colour: once, however many shapes were told. */
function runsSay(reasons: readonly LeftOut[], of: LeftOutOf): string {
  return reasons.includes('run-one-colour') ? `Each gradient is one colour in ${LEFT_OUT_SAYS[of].lacks}: the colour at its middle.` : ''
}

/**
 * What is said of the pictures that were left out of one file or one preview: `heard` holds each by its address
 * with why. First of those that a drawer was not handed (`notHandedSays`), then, in the count's own sentences
 * (./imageText.ts), of those that are too large for a PDF and of those that a PDF cannot hold as they are stored:
 * each reason has its own sentence, with its own number of pictures. With a preview those two speak of the PDF
 * that will be made: the preview itself shows the pictures. Then of the bands of a Sankey (`bandsSay`), last of the
 * gradients (`runsSay`).
 */
function leftOutSays(heard: ReadonlyMap<string, LeftOut>, of: LeftOutOf): string {
  const toldAs = (word: NotInAPdf): string[] => [...heard].flatMap(([picture, why]) => (why === word ? [picture] : []))
  const reasons = [...heard.values()]
  const notHanded = reasons.filter((why) => why !== 'too-large' && why !== 'not-taken' && why !== 'run-one-colour' && !ofABand(why))
  return [notHandedSays(notHanded, of), tooLargeForAPdfSays(toldAs('too-large'), of), notHeldByAPdfSays(toldAs('not-taken').length, of), bandsSay(reasons.filter(ofABand), of), runsSay(reasons, of)]
    .filter((said) => said !== '')
    .join(' ')
}

/** Who hears, while it makes a file or a preview, of a picture that was left out of it (why, and the picture's address), of a band of a Sankey that it draws otherwise than the stage (why, and the band's id) and of a shape whose picture or whose fill it draws in one colour where the stage draws a gradient (why, and the shape's id), as of the canvas (why, and the key that its teller gives it). */
export type Hears = (why: LeftOut, picture: string) => void

/** Who makes an export just now: its drawers ask the place themselves and name no hearer. */
const hearers = new Set<Hears>()

/** The hearer of an ask that names none, and of a drawer that was handed none: whoever makes an export now. */
export const tellLeftOut: Hears = (why, picture) => {
  for (const hear of hearers) hear(why, picture)
}

/** The hearer of an ask whose maker says nothing of a picture that it leaves out: a diagram's small picture, a tile of My shapes. */
export const tellNobody: Hears = () => {}

/**
 * Tells `tell` a word of the place as the reason for which a drawer was not handed a picture. An answer out of form
 * is said as a picture that a browser could not draw. A bound of the count is said by the count's own sentence
 * (./imageText.ts), before the file is made, and is not told here.
 */
function tellNotDrawn(why: NotDrawn, picture: string, tell: Hears): void {
  if (isOwnReason(why)) tell(why, picture)
  else if (why === 'failed' || why === 'unreadable') tell('unreadable', picture)
}

/**
 * Runs what makes a file or a preview and answers what it made, with what is said, in the words of the place
 * `of`, of the pictures that were left out meanwhile: one that a room gave up, one that a room did not draw this
 * time, one past the sum of a table. A picture is one address, however many shapes show it, and is counted
 * with the reason that was told of it first. It is asked after the thing is made: before it, no room has answered.
 * `leftOut` is '' where no picture was left out. `makes` is handed its own hearer, which the asks of a table of
 * its own name: what that table leaves out is told there, so that nothing else that is made meanwhile says it.
 * `ofEveryAsk`: the thing's drawers ask without a hearer, so it hears each ask of the page that names none.
 */
async function hearing<Made>(makes: (hear: Hears) => Promise<Made>, of: LeftOutOf, ofEveryAsk: boolean): Promise<{ made: Made; leftOut: string }> {
  const heard = new Map<string, LeftOut>()
  const hear: Hears = (why, picture) => {
    if (!heard.has(picture)) heard.set(picture, why)
  }
  if (ofEveryAsk) hearers.add(hear)
  try {
    return { made: await makes(hear), leftOut: leftOutSays(heard, of) }
  } finally {
    hearers.delete(hear)
  }
}

/**
 * What makes an export of the drawing, heard of each ask that names no hearer, as its drawers ask: `leftOut` speaks
 * of that file. A drawer that tells of its file itself (a PDF) is handed the hearer, and tells nobody else.
 */
export function hearingWhatIsLeftOut<Made>(makes: (hear: Hears) => Promise<Made>): Promise<{ made: Made; leftOut: string }> {
  return hearing(makes, 'file', true)
}

/** What makes a printed or saved document, heard of the asks of its own table alone: `leftOut` speaks of that file. */
export function hearingWhatADocumentLeavesOut<Made>(makes: (hear: Hears) => Promise<Made>): Promise<{ made: Made; leftOut: string }> {
  return hearing(makes, 'file', false)
}

/** What draws the export window's preview, heard of the asks of its own table alone: `leftOut` speaks of the preview, and of the file only what the preview's maker tells of a PDF. */
export function hearingWhatAPreviewLeavesOut<Made>(makes: (hear: Hears) => Promise<Made>): Promise<{ made: Made; leftOut: string }> {
  return hearing(makes, 'preview', false)
}

/**
 * What is said of a picture that was to be added and that the place did not draw for a reason of its own. One that
 * took too long comes in as a simpler copy of it or as a PNG, as one that breaks a bound of the count does. Nothing
 * is wrong with one that found no room: it is added again.
 */
export function notAddedHere(what: string, why: OwnReason): string {
  return why === 'no-room' ? `${what} was not added: ${NOT_DRAWN_BECAUSE[why]}. Add it again in a moment.` : notReadBecause(what, NOT_DRAWN_BECAUSE[why])
}

const notDrawn = (why: NotDrawn): NoDrawing => ({ ok: false, why })

/** What an ask is answered that was let go: no drawer waits for it. */
const LET_GO = notDrawn('failed')

/** A rule that asks for no pixel. */
const NO_PIXEL: SizeRule = () => ({ width: 0, height: 0 })

/** The count's own test of an address that a browser reads as an SVG picture: a drawer asks it first, since any other picture is not drawn here. */
export { isSvgAddress }

/** Why a source is handed to nothing: it is no SVG picture, or its picture breaks a bound of the count. Null where it may be drawn. */
async function refusedFor(source: string | Blob): Promise<NotDrawn | null> {
  if (typeof source === 'string') return isSvgAddress(source) ? brokenAddress(source) : 'unreadable'
  return isSvgType(source.type) ? brokenFile(source) : 'unreadable'
}

/** A side as the place asks it: a whole number of pixels, 0 for anything that is none. */
function whole(side: number): number {
  return Number.isFinite(side) && side > 0 ? Math.round(side) : 0
}

/** True for a whole number of pixels. */
function isWhole(side: number): boolean {
  return Number.isInteger(side) && side >= 0
}

/**
 * What draws is believed nothing: its drawing reaches a drawer only as a canvas of the page, of the size that was
 * asked of the size the picture says of itself, both in whole numbers. Anything else has failed.
 */
function heldToForm(answer: Drawn, asked: SizeRule): Drawn {
  if (!answer.ok) return answer
  const { picture, width, height, natural } = answer.raster
  if (!(picture instanceof HTMLCanvasElement) || !isWhole(natural.width) || !isWhole(natural.height)) return notDrawn('failed')
  const size = asked(natural)
  const asAsked = width === size.width && height === size.height && picture.width === width && picture.height === height
  return asAsked ? answer : notDrawn('failed')
}

/**
 * The same for packed pixels: they reach a drawer only as bytes, of the size that was asked of the size the picture
 * says of itself, both in whole numbers. Anything else has failed.
 */
function packedToForm(answer: DrawnPacked, asked: SizeRule): DrawnPacked {
  if (!answer.ok) return answer
  const { width, height, natural, colours, mask } = answer.packed
  const bytes = colours instanceof ArrayBuffer && (mask === null || mask instanceof ArrayBuffer)
  if (!bytes || !isWhole(natural.width) || !isWhole(natural.height)) return notDrawn('failed')
  const size = asked(natural)
  return width === size.width && height === size.height ? answer : notDrawn('failed')
}

/** What a page answers in which no room is switched on. */
const NO_ROOM = async (): Promise<'not-apart'> => 'not-apart'

/**
 * The place around what draws; `room` is what draws apart from the page and nowhere else, where a page has such a
 * thing, and `packs` what draws there and hands the pixels over packed.
 */
export function placeOf(inside: Inside, room: AsksRoom = NO_ROOM, packs: AsksRoomPacked = NO_ROOM): Place {
  let last: Promise<unknown> = Promise.resolve()

  /**
   * One ask in the row of the place: the count first, then `draws` when the ask before it has its answer, and its
   * drawing held to form by `held`. A word of `draws` that is no drawing is handed on as it is.
   */
  async function inTurn<Answer extends { ok: boolean }, Word extends string>(
    source: string | Blob,
    size: SizeRule,
    signal: AbortSignal | undefined,
    draws: (asked: SizeRule) => Promise<Answer | Word>,
    held: (answer: Answer, asked: SizeRule) => Answer | NoDrawing,
  ): Promise<Answer | NoDrawing | Word> {
    const refused = await refusedFor(source)
    if (refused !== null) return notDrawn(refused)
    const asked: SizeRule = (natural) => {
      const { width, height } = size(natural)
      return drawnSize(whole(width), whole(height))
    }
    const turn = last.then(async () => {
      if (signal?.aborted) return LET_GO
      try {
        const answer = await draws(asked)
        if (signal?.aborted) return LET_GO
        return typeof answer === 'string' ? answer : held(answer, asked)
      } catch {
        return notDrawn('failed')
      }
    })
    last = turn
    return turn
  }

  const rasterOf: Place['rasterOf'] = (source, size, signal) => inTurn<Drawn, never>(source, size, signal, (asked) => inside(source, asked, signal), heldToForm)
  const apartOf: Place['apartOf'] = (address, size, signal) => inTurn<Drawn, 'not-apart'>(address, size, signal, (asked) => room(address, asked, signal), heldToForm)
  const packedOf: Place['packedOf'] = (address, size, signal) => inTurn<DrawnPacked, 'not-apart'>(address, size, signal, (asked) => packs(address, asked, signal), packedToForm)

  async function sizeOf(source: string | Blob, signal?: AbortSignal): Promise<Size | NotDrawn> {
    const drawn = await rasterOf(source, NO_PIXEL, signal)
    return drawn.ok ? drawn.raster.natural : drawn.why
  }

  return { rasterOf, sizeOf, apartOf, packedOf }
}

/** The image that this page makes of a source once the browser has read it; null where it reads none, or the ask is let go first. */
function imageOf(source: string | Blob, signal?: AbortSignal): Promise<HTMLImageElement | null> {
  const address = typeof source === 'string' ? source : URL.createObjectURL(source)
  const read = new Promise<HTMLImageElement | null>((resolve) => {
    const picture = new Image()
    picture.onload = () => resolve(picture)
    picture.onerror = () => resolve(null)
    signal?.addEventListener('abort', () => resolve(null), { once: true })
    picture.src = address
  })
  return typeof source === 'string' ? read : read.finally(() => URL.revokeObjectURL(address))
}

/** The page's own thread as what draws: an image of the source, decoded and drawn once on a canvas of the size that the rule asks. */
const onThePage: Inside = async (source, size, signal) => {
  const picture = await imageOf(source, signal)
  if (picture === null) return notDrawn('unreadable')
  const natural = { width: picture.naturalWidth, height: picture.naturalHeight }
  const { width, height } = size(natural)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  if (width > 0 && height > 0) {
    try {
      await picture.decode()
    } catch {
      return notDrawn('unreadable')
    }
    // An ask that was let go meanwhile draws nothing; neither does a page that has no pen for a canvas.
    const pen = signal?.aborted ? null : canvas.getContext('2d')
    if (pen === null) return notDrawn('failed')
    pen.drawImage(picture, 0, 0, width, height)
  }
  return { ok: true, raster: { picture: canvas, width, height, natural } }
}

/** As many bytes at a time as `String.fromCharCode` takes safely as arguments. */
const CHUNK = 0x8000

/**
 * The address that holds the bytes of an SVG file, as a drawing that is kept holds a picture: what a room is
 * handed for a file, whatever type the file says of itself.
 */
async function addressOf(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let from = 0; from < bytes.length; from += CHUNK) binary += String.fromCharCode(...bytes.subarray(from, from + CHUNK))
  return `data:${SVG_TYPE};base64,${btoa(binary)}`
}

/**
 * What draws where a room may stand: a picture is drawn by the room, and by `page` only where the room says that
 * no frame of this page ever proved itself apart. Whatever else the room says is the answer: a picture that it
 * gave up, or that found no room in a page that had one, is not handed on. The room is handed addresses alone, so
 * a file is asked of it as the address of its bytes; `page` is handed the file itself.
 */
export function behindARoom(room: AsksRoom, page: Inside): Inside {
  return async (source, size, signal) => {
    const said = await room(typeof source === 'string' ? source : await addressOf(source), size, signal)
    return said === 'not-apart' ? page(source, size, signal) : said
  }
}

/** What draws for this page: its own thread, until the page switches the room on. */
let inside: Inside = onThePage

/** What draws apart from the page for this page: nothing, until the page switches the room on. */
let apart: AsksRoom = NO_ROOM

/** What draws apart from the page and hands the pixels over packed: nothing, until the page switches the room on. */
let apartPacked: AsksRoomPacked = NO_ROOM

/** Why a room of this page gave a picture up, said without asking one: a page that switched no room on has given none up. */
let gaveUp: PageRoom['gaveUp'] = () => undefined

/**
 * How much the place remembers of what the rooms drew: so many bytes of pixels, four a pixel, of the written
 * forms that were made of them, of the parts that a room packed of them and of the addresses that the drawings
 * are kept under, each as the page's memory holds it (`countedOf`): a byte a character, two where the address
 * holds a letter past Latin-1. What was used longest ago is let go first.
 */
export const REMEMBERED = { bytes: 256 * 1024 * 1024 } as const

/** A drawing that a room made of a picture at the stage's size, what it was written as for the drawers, by the size written, and what a room packed of the picture, by the size drawn. */
interface Kept {
  raster: Raster
  written: Map<string, string>
  packed: Map<string, Packed>
  /** What the address that the drawing is kept under counts (`countedOf`), reckoned once, when the drawing is first kept: an address is megabytes long, and every kept drawing is weighed at each keeping. */
  counted: number
}

/** The drawings of this page's rooms, by the picture's own address: the one that was used longest ago first. */
const drawnByARoom = new Map<string, Kept>()

/** The bytes that a kept drawing holds: its pixels, each form that it was written as, each size that a room packed of it, and the address that it is kept under, which holds the picture's whole text. */
function weightOf({ raster, written: forms, packed, counted }: Kept): number {
  let bytes = counted + raster.width * raster.height * 4
  for (const form of forms.values()) bytes += form.length
  for (const { colours, mask } of packed.values()) bytes += colours.byteLength + (mask?.byteLength ?? 0)
  return bytes
}

/**
 * Holds what is remembered to the bound once a drawing was kept or written anew: what was used longest ago is let
 * go until the rest is within it. A drawing that alone is past the bound is not kept: it would let every other go.
 */
function heldToTheBound(address: string, used: Kept): void {
  if (weightOf(used) > REMEMBERED.bytes) {
    drawnByARoom.delete(address)
    return
  }
  let held = 0
  for (const kept of drawnByARoom.values()) held += weightOf(kept)
  for (const [longestAgo, kept] of drawnByARoom) {
    if (held <= REMEMBERED.bytes) return
    drawnByARoom.delete(longestAgo)
    held -= weightOf(kept)
  }
}

/** The drawing that is kept under an address, which is thereby the one that was used last. */
function recalled(address: string): Kept | undefined {
  const kept = drawnByARoom.get(address)
  if (kept === undefined) return undefined
  drawnByARoom.delete(address)
  drawnByARoom.set(address, kept)
  return kept
}

/** The writings of the place, one after the other: each begins once the one before it has ended. */
let lastWriting: Promise<unknown> = Promise.resolve()

/**
 * Switches the room on. Called once, where a page starts: a realm that never calls it has no room and lays no
 * frame. `lay` and `hold`: what lays a room and what holds the page's thread, where they are not the browser's.
 * A page that starts remembers no drawing and has no writing under way.
 */
export function drawApart(lay: LaysRoom = hiddenFrame, hold?: Holds): void {
  const room = roomOf(lay, hold)
  apart = room.ask
  apartPacked = room.askPacked
  inside = behindARoom(room.ask, onThePage)
  gaveUp = room.gaveUp
  drawnByARoom.clear()
  lastWriting = Promise.resolve()
}

/**
 * The address of a picture as a drawer of this page may hand it to a browser itself: nothing where it is none,
 * where its picture breaks a bound of the count (./imageText.ts), where it is a photo whose first bytes say no
 * size, as the stage hands no browser such a photo, or where a room of this page gave the picture up, under this
 * address or another. Of a photo that says no size and of a picture that a room gave up `tell` is told, the
 * hearer that the ask names, else whoever makes an export now. A picture that no room was asked for is not asked
 * here. The rooms' word is asked of an SVG address alone: a room is handed no photo, and a photo's whole address
 * is not read for it.
 */
export function drawnHere(address: string | undefined, tell: Hears = tellLeftOut): string | undefined {
  const counted = drawnAddress(address)
  if (counted === undefined) return undefined
  if (photoSaysNoSize(counted)) {
    tell('no-size', counted)
    return undefined
  }
  if (!isSvgAddress(counted)) return counted
  const why = gaveUp(counted)
  if (why === undefined) return counted
  tellNotDrawn(why, counted, tell)
  return undefined
}

const place = placeOf(
  (source, size, signal) => inside(source, size, signal),
  (address, size, signal) => apart(address, size, signal),
  (address, size, signal) => apartPacked(address, size, signal),
)

export const { sizeOf } = place

/**
 * The stage's rule of size, and so the rule of the one drawing of a picture: the picture's own size, within the
 * size at which a picture is drawn (./drawnSize.ts).
 */
export const asTheStageShows: SizeRule = ({ width, height }) => drawnSize(width, height)

/** The longer side, in pixels, of the box that a deck and a 3D file name for a picture: enough to stay sharp when it fills a slide. */
export const SHARP_SIDE = 1600

/** The box that a deck and a 3D file name: the one drawing goes to them as it is where it fits, else drawn down to it. */
export const SHARP_BOX = { width: SHARP_SIDE, height: SHARP_SIDE } as const

/** The asks for the one drawing of a picture, one after the other: the second of two that want one picture finds it kept. */
let lastOnce: Promise<unknown> = Promise.resolve()

/** The one drawing of a picture as one ask is answered: the kept drawing, and whether a room drew it for that very ask; else it stood kept when the ask's turn came. */
interface Once {
  kept: Kept
  byThisAsk: boolean
}

/**
 * The one drawing of an SVG picture: the drawing that a room of this page made of it at the stage's size, kept
 * under its address; else one ask of a room at that size, whose drawing is kept. Whoever asks first, the stage or
 * a drawer beside it, the other is answered from the same. Where no drawing stands: the place's word for why, or
 * `not-apart` where no frame of this page stands apart.
 */
function drawnOnce(address: string, signal?: AbortSignal): Promise<Once | NotDrawn | 'not-apart'> {
  const ask = async (): Promise<Once | NotDrawn | 'not-apart'> => {
    const kept = recalled(address)
    if (kept !== undefined) return { kept, byThisAsk: false }
    const said = await place.apartOf(address, asTheStageShows, signal)
    if (said === 'not-apart') return said
    if (!said.ok) return said.why
    const drawn: Kept = { raster: said.raster, written: new Map(), packed: new Map(), counted: countedOf(address) }
    drawnByARoom.set(address, drawn)
    heldToTheBound(address, drawn)
    return { kept: drawn, byThisAsk: true }
  }
  const turn = lastOnce.then(ask, ask)
  lastOnce = turn
  return turn
}

/**
 * The drawing of an SVG address, or of an SVG file as the door typed it, at the size that `size` asks. An address
 * that is asked at the stage's rule (`asTheStageShows`) is answered with the one drawing of its picture, from
 * which the drawers beside the stage are answered too.
 */
export const rasterOf: Place['rasterOf'] = async (source, size, signal) => {
  if (size !== asTheStageShows || typeof source !== 'string') return place.rasterOf(source, size, signal)
  const once = await drawnOnce(source, signal)
  if (once === 'not-apart') return place.rasterOf(source, size, signal)
  return typeof once === 'string' ? notDrawn(once) : { ok: true, raster: once.kept.raster }
}

/**
 * The size at which a drawing is written for a box: its own where it fits, else the largest of its proportions
 * that fits. A drawing is drawn down and never up; with `up`, the largest of its proportions that fits, as a room
 * draws a picture from its outlines.
 */
function sizeWithin({ width, height }: Size, within: Size, up = false): Size {
  const fits = Math.min(within.width / width, within.height / height)
  const scale = up ? fits : Math.min(1, fits)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * A turn of the page: whatever waits for the page's own thread (a press, a frame, a timer that is due) has it
 * before what follows. A message task and not a timer: a tab that is not in front does not slow it, where it lets
 * a timer fire once a second.
 */
function aTurnOfThePage(): Promise<void> {
  return new Promise((go) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      go()
    }
    port2.postMessage(null)
  })
}

/**
 * The pixels of a drawing written at a size, as the door writes a kept picture (./written.ts): a JPEG where no
 * pixel of them is see-through, else a PNG. Null where the page has no pen to write with, and where the browser
 * answers what is no picture's address ("data:," for a canvas that it could not make).
 */
function formOf(picture: HTMLCanvasElement, size: Size): string | null {
  try {
    const form = written(picture, size, { onWhite: false, lightly: false, opaque: false })
    return form.startsWith('data:image/') ? form : null
  } catch {
    return null
  }
}

/**
 * One writing alone in its turn of the page. A writing holds the page's own thread for as long as it takes, so it
 * stands after the writing before it, with a turn of the page before it and one before whatever reads it next (a
 * drawer reads the form at once: the text of a table, the image of a 3D file): apart from the other writings of
 * an export, whoever asked them and however many at once. So the page stands still for one writing at the most.
 */
function inATurnOfItsOwn<Form>(writes: () => Form): Promise<Form> {
  const alone = async (): Promise<Form> => {
    await aTurnOfThePage()
    const form = writes()
    await aTurnOfThePage()
    return form
  }
  const turn = lastWriting.then(alone, alone)
  lastWriting = turn
  return turn
}

/**
 * A kept drawing as a drawer hands it to a browser: drawn down on the page to the drawer's box and written
 * (`formOf`). Each size is written once and kept. A drawing that stood kept when this ask's turn came, whoever
 * had a room draw it (the stage, another drawer, and while this ask waited too), is written in a turn of the page
 * of its own: nothing else stands between two such writings. One that a room drew for this very ask (`justDrawn`)
 * is written at once: the next picture of a row is then asked within the same turn, so the room stays for it, and
 * the room's work is the page's breath before the next writing. Null for a drawing of no pixel, and where no form
 * comes of the writing: nothing is kept of it then.
 */
async function writtenAs(address: string, kept: Kept, within: Size, justDrawn: boolean): Promise<string | null> {
  const { raster, written: forms } = kept
  if (raster.width === 0 || raster.height === 0) return null
  const size = sizeWithin(raster, within)
  const key = `${size.width}x${size.height}`
  if (!forms.has(key)) {
    // A drawer that waited for the same size beside this one has written it meanwhile: it is not written twice.
    const writes = (): string | null => forms.get(key) ?? formOf(raster.picture, size)
    const form = justDrawn ? writes() : await inATurnOfItsOwn(writes)
    if (form === null) return null
    forms.set(key, form)
    heldToTheBound(address, kept)
  }
  return forms.get(key) ?? null
}

/** An SVG address that the count took, as a drawer hands it to a browser: see `drawnApart`. */
async function handedOn(address: string, within: Size, signal: AbortSignal | undefined, tell: Hears): Promise<string | undefined> {
  const once = await drawnOnce(address, signal)
  if (once === 'not-apart') return address
  const form = typeof once === 'string' ? null : await writtenAs(address, once.kept, within, once.byThisAsk)
  if (form !== null) return form
  // Nobody is left to read why an ask was not answered that its drawer let go.
  if (!signal?.aborted) tellNotDrawn(typeof once === 'string' ? once : 'failed', address, tell)
  return undefined
}

/**
 * The address under which a drawer beside the stage hands a picture to a browser, asked of the room first. A
 * photo's own address, as `drawnHere` answers it. For an SVG picture: the one drawing of it that a room made at
 * the stage's size, where a frame of this page stands apart: drawn down to fit `within`, the box in pixels that
 * the picture stands in at the drawer's, and written as the door writes a kept picture (a drawing that stood kept
 * when the ask's turn came is written in a turn of the page of its own). The picture's
 * own address where no frame stands apart, so that the drawer draws it behind the count alone, as before there
 * was a room. Nothing for a picture that is handed to no browser: the count refuses it, a room gave it up, or the
 * room did not draw it; of the last two `tell` is told and nobody else: the hearer of the table that asks, else
 * whoever makes an export now. `signal` lets the ask go.
 */
export function drawnApart(address: string | undefined, within: Size, signal?: AbortSignal, tell: Hears = tellLeftOut): Promise<string | undefined> {
  const counted = drawnHere(address, tell)
  if (counted === undefined || !isSvgAddress(counted)) return Promise.resolve(counted)
  return handedOn(counted, within, signal, tell)
}

/**
 * What a room packs of a kept drawing's picture for a box: the room draws the picture anew at its own proportions
 * fitted to `within` (up as well as down: it draws from the outlines), splits the pixels and packs them. Each
 * size is packed once and kept with the drawing. Else the place's word for why, or `not-apart`.
 */
async function packedAs(address: string, kept: Kept, within: Size, signal?: AbortSignal): Promise<Packed | NotDrawn | 'not-apart'> {
  const { raster, packed: sizes } = kept
  if (raster.width === 0 || raster.height === 0) return 'failed'
  const size = sizeWithin(raster, within, true)
  const key = `${size.width}x${size.height}`
  const before = sizes.get(key)
  if (before !== undefined) return before
  const said = await place.packedOf(address, () => size, signal)
  if (said === 'not-apart') return said
  if (!said.ok) return said.why
  sizes.set(key, said.packed)
  heldToTheBound(address, kept)
  return said.packed
}

/**
 * The pixels of an SVG picture as a drawer hands them on packed (a PDF), asked of the room first, as every drawer
 * asks: the one drawing of the picture, then what a room packs of it for `within`, the box in pixels that the
 * picture stands in at the drawer's, no side longer than a picture is drawn at (`packedAs`). The page makes no
 * image of the picture, unpacks nothing and writes nothing. `not-apart` where no frame of this page stands apart:
 * no picture was handed over. Nothing for what is no SVG picture, and for a picture that is handed to no browser:
 * the count refuses it, a room gave it up, or the room did not draw or pack it; of the last two `tell` is told,
 * the hearer of whoever asks, else whoever makes an export now. `signal` lets the ask go.
 */
export async function packedApart(address: string, within: Size, signal?: AbortSignal, tell: Hears = tellLeftOut): Promise<Packed | 'not-apart' | undefined> {
  const counted = drawnHere(address, tell)
  if (counted === undefined || !isSvgAddress(counted)) return undefined
  const once = await drawnOnce(counted, signal)
  if (once === 'not-apart') return once
  const packed = typeof once === 'string' ? once : await packedAs(counted, once.kept, within, signal)
  if (typeof packed !== 'string' || packed === 'not-apart') return packed
  // Nobody is left to read why an ask was not answered that its drawer let go.
  if (!signal?.aborted) tellNotDrawn(packed, counted, tell)
  return undefined
}

/**
 * The address under which the PDF's converter is handed a picture: it reads the picture's own text and writes its
 * outlines. A photo's own address, as `drawnHere` answers it. An SVG picture is asked of the room first, as every
 * drawer asks (the one drawing, at the stage's size), and its own address is the answer once a room drew it, and
 * where no frame of this page stands apart: nothing is written of the drawing. Nothing for a picture that a room
 * gave up or did not draw, as the stage shows none: `tell` is told, the hearer of the PDF's table, and nobody else.
 */
export async function ownOnceDrawn(address: string | undefined, tell: Hears): Promise<string | undefined> {
  const counted = drawnHere(address, tell)
  if (counted === undefined || !isSvgAddress(counted)) return counted
  const once = await drawnOnce(counted)
  if (once === 'not-apart' || typeof once !== 'string') return counted
  tellNotDrawn(once, counted, tell)
  return undefined
}
