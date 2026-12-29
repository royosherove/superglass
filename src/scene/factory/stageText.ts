import { CAPTION_CHARS, CAPTION_LETTER, CAPTION_LINES } from '../../factory/story/captionFit'
import { bridge, invalidate } from '../bridge'
import { wrapText } from './plateLayout'
import type { Box } from './plateLayout'

/**
 * The texts of the run on the stage, as far as they have to know of each other
 * (docs/design/ai-factory-spec.md, 6.4 and 6.5).
 *
 * - Where each was drawn in the last frame: the caption, the plates, the legend plate and the lines under
 *   shapes say so here, and what gives way to them keeps out of their boxes. Pixels of the stage, y down, as
 *   `Box` of `plateLayout.ts`.
 * - Where the bars and cards of the interface float on the stage (`stageBars`): a plate keeps off those too.
 * - The caption's numbers: how large its words are on a stage of some height, how they are broken into
 *   lines, where it stands among the bars and cards (`captionPlace`), and how much of the stage it takes at
 *   the most (`captionRoom`), which a camera that keeps a step out from under it asks for.
 * - The corner the legend plate stands in, which a capture of a story's slides changes for its pictures.
 */

/* ------------------------------------------------------------ where the texts are */

/**
 * Who draws a text of the stage. `doors`: what is printed at the rim of an open diagram. `hand`: the readable
 * names of the shapes in hand (pointed at, selected, lit, the one whose sign beats). `names`: every other
 * readable name of a shape (`src/scene/names`). A sign of what work waits for is no owner: it is in no answer
 * of this book, so no text gives way to a sign.
 * `handAsDrawn`: the names in hand WHERE THE DRAWING SHOWS THEM. `hand` is said by the names' first layout,
 * before the lines under shapes are laid (they give way to it); the second layout then takes a name in hand
 * off a line as drawn, and its plate stands there. In no answer of `textBoxes()`: only the stage's room asks
 * for it (the bar over a selection keeps off the name where it stands).
 * `breaks`: the signs of the breakpoints (`src/scene/breakpoints`), each as it is drawn, which the plates, a sign's words and the bar
 * over a selection keep off; a readable name keeps off a sign's room too, which it asks of `markRooms` in its own drawing, not of this book.
 * `starts`: the start and end flags (`src/scene/startEnd`). In no answer of `textBoxes()`: a flag keeps off
 * what stands, nothing steps aside for a flag.
 * `here`: the marker on what is selected (`src/scene/hereMarker`). It is in no answer of `textBoxes()`: only who
 * asks for it by name keeps off it (the plates, the bar over a selection); a name does not, and the marker keeps
 * off its own shape's name.
 */
export type TextOwner = 'caption' | 'plates' | 'legend' | 'doors' | 'hand' | 'badges' | 'names' | 'handAsDrawn' | 'breaks' | 'starts' | 'here'

const NONE: readonly Box[] = Object.freeze([])
const ORDER: readonly TextOwner[] = ['caption', 'plates', 'legend', 'doors', 'hand', 'badges', 'names', 'breaks']
const drawn = new Map<TextOwner, readonly Box[]>()
/** What `textBoxes` answered last for each "without", kept until an owner's boxes change. */
const answers = new Map<TextOwner | 'all', readonly Box[]>()

/** Half a pixel is no move: a text that stays where it was asks for no frame. */
const SAME = 0.5

function same(a: readonly Box[], b: readonly Box[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const p = a[i]
    const q = b[i]
    if (Math.abs(p.x - q.x) > SAME || Math.abs(p.y - q.y) > SAME || Math.abs(p.width - q.width) > SAME || Math.abs(p.height - q.height) > SAME) return false
  }
  return true
}

/**
 * An owner says where its texts were drawn in this frame (none: an empty list). Other boxes than before ask
 * for one more frame, so that whoever laid out against the old ones lays out again.
 */
export function setTextBoxes(owner: TextOwner, boxes: readonly Box[]): void {
  const before = drawn.get(owner) ?? NONE
  if (same(before, boxes)) return
  if (boxes.length === 0) drawn.delete(owner)
  else drawn.set(owner, boxes.map((box) => ({ x: box.x, y: box.y, width: box.width, height: box.height })))
  answers.clear()
  invalidate()
}

/**
 * Where the texts were drawn in the last frame: everybody's, or everybody's but one owner's own. One thing
 * more is left out for the lines under shapes: `textBoxes('badges')` has no ordinary name of a shape either,
 * since a line gives way to no ordinary name (only to a name in hand).
 */
export function textBoxes(without?: TextOwner): readonly Box[] {
  const key = without ?? 'all'
  const known = answers.get(key)
  if (known) return known
  const all: Box[] = []
  for (const owner of ORDER) {
    if (owner === without) continue
    if (without === 'badges' && owner === 'names') continue
    const boxes = drawn.get(owner)
    if (boxes) all.push(...boxes)
  }
  const answer = all.length > 0 ? all : NONE
  answers.set(key, answer)
  return answer
}

/** Where one owner's texts were drawn in the last frame. */
export function textBoxesOf(owner: TextOwner): readonly Box[] {
  return drawn.get(owner) ?? NONE
}

/* ------------------------------------------------------------- the legend plate */

/** The corner of the frame the legend plate stands in; `'none'`: it is in no corner (a movie's film has no interface, as Play shows none). */
export type LegendCorner = 'bottomLeft' | 'topRight' | 'none'

let legendAt: LegendCorner = 'bottomLeft'

/**
 * Where the legend plate stands in the frame: at the bottom left (6.5), or at the top right while the pictures
 * of a story's slides are taken, whose band of words lies along the bottom of the slide.
 * Whoever asks for another corner, or for none, puts the bottom left back when its pictures are taken.
 */
export function setLegendCorner(corner: LegendCorner): void {
  if (legendAt === corner) return
  legendAt = corner
  invalidate()
}

export function legendCorner(): LegendCorner {
  return legendAt
}

/* ------------------------------------------------------------------ the caption */

/** A caption for an audience is a third larger: with `size: 'large'`, and while presenting whatever its size says. */
export const CAPTION_LARGE = 4 / 3
/** A caption is three lines at the most, none longer than 64 characters (6.4): the numbers of src/factory/story/captionFit.ts, by which whoever writes a story without seeing it is warned. */
export { CAPTION_CHARS, CAPTION_LINES }
/** Its words are this share of the stage's height, and never smaller or larger than these (pixels of the stage). */
const CAPTION_SHARE = 0.021
const CAPTION_LEAST = 14
const CAPTION_MOST = 40
/** Its title is this share of its words. */
const CAPTION_TITLE = 0.8
/** A caption is never wider than the frame less this: 24 px on either side. */
export const CAPTION_SIDES = 48
/** With nothing under it (a picture, a presentation, the interface hidden) its lower edge is this share of the frame above the bottom. */
export const CAPTION_BARE = 0.06
/** Otherwise it stands this far above what stands along the bottom of the stage under it. */
export const CAPTION_ABOVE = 12
/** What ends within this of the stage's bottom stands along it. */
const BAR_REACH = 140
/** It never leaves the frame by its top, however low the stage: this far inside. */
export const CAPTION_INSIDE = 4
/**
 * How high the bars along the bottom of the stage reach where nothing has been measured: the playback bar's
 * top, from the bottom of the stage.
 */
export const USUAL_BARS = 50
/** The other things that float on the stage: the selector of `src/ui/inspector/useFollowSelection.ts`, in the stage's overlay. */
const STAGE_BARS = '.app__overlay [role="toolbar"], .app__overlay [data-stage-bar]'

/**
 * True when a caption is drawn for an audience, a third larger: when it says so itself (`size: 'large'`) and,
 * whatever its size says, while someone presents. One answer for both, so it is a third larger once and never
 * twice: no view sets a size for presenting (2.8).
 */
export function captionForAudience(size: 'normal' | 'large' | undefined, presenting: boolean): boolean {
  return size === 'large' || presenting
}

/**
 * True when nothing of the interface stands under the caption: a picture or a video is taken, someone
 * presents, or the interface is hidden. Its lower edge is then 6% of the frame's height above the bottom.
 */
export function captionIsBare(ui: { exporting: boolean; presenting: boolean; showUI: boolean }): boolean {
  return ui.exporting || ui.presenting || !ui.showUI
}

/** The words of a caption on a stage this high, in pixels of the stage: 2.1% of it, between 14 and 40. */
export function captionFont(stageHeight: number): number {
  const asked = Number.isFinite(stageHeight) ? stageHeight * CAPTION_SHARE : CAPTION_LEAST
  return Math.max(CAPTION_LEAST, Math.min(CAPTION_MOST, asked))
}

/** Every length a caption is painted with, in pixels of the stage. */
export interface CaptionMetrics {
  /** Its words, and the height of a line of them. */
  font: number
  line: number
  /** Its title: eight tenths of the words. */
  titleFont: number
  titleLine: number
  padX: number
  padY: number
  /** The stripe along its left edge that carries its tone. */
  stripe: number
  corner: number
}

/** A caption's lengths on a stage this high; `large`: for an audience, everything a third larger, once. */
export function captionMetrics(stageHeight: number, large: boolean): CaptionMetrics {
  const font = captionFont(stageHeight) * (large ? CAPTION_LARGE : 1)
  const titleFont = font * CAPTION_TITLE
  return {
    font,
    line: font * 1.4,
    titleFont,
    titleLine: titleFont * 1.42,
    padX: font * 1.07,
    padY: font * 0.67,
    stripe: Math.max(3, font * 0.27),
    corner: font * 0.67,
  }
}

/**
 * A caption's words in lines: three at the most unless `lines` says fewer, none longer than 64 characters nor
 * wider than `maxWidth` as `measure` has it. What does not fit ends in an ellipsis.
 */
export function captionLines(text: string, maxWidth: number, measure: (text: string) => number, lines = CAPTION_LINES): string[] {
  return wrapText(text, maxWidth, (line) => (line.length > CAPTION_CHARS ? Number.POSITIVE_INFINITY : measure(line)), lines)
}

/** How tall a caption of so many lines is, with or without a title. */
export function captionHeight(metrics: CaptionMetrics, lines: number, titled: boolean): number {
  return lines * metrics.line + (titled ? metrics.titleLine : 0) + metrics.padY * 2
}

/**
 * From the bottom of the stage to the caption's lower edge. `bare`: nothing stands under it (a picture is
 * taken, someone presents, the interface is hidden): 6% of the frame's height. Otherwise 12 px above `under`,
 * which is how high what stands along the bottom of the stage under it reaches.
 */
export function captionLower(stageHeight: number, bare: boolean, under: number): number {
  return bare ? stageHeight * CAPTION_BARE : Math.max(0, under) + CAPTION_ABOVE
}

/** Where a caption stands on the stage: its left edge, and its lower edge from the bottom of the stage. */
export interface CaptionPlace {
  left: number
  lower: number
}

/** How much of a box others lie on, in square pixels. */
function covered(box: Box, others: readonly Box[]): number {
  let area = 0
  for (const other of others) {
    const wide = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)
    const high = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)
    if (wide > 0 && high > 0) area += wide * high
  }
  return area
}

/**
 * Where a caption of this size stands on a stage with the interface on it. `bars`: the bars and cards that
 * float on the stage (`stageBars`) and whatever else is drawn over the scene there (the view cube), in pixels
 * of the stage, y down.
 *
 * At the bottom centre, 12 px above what stands along the bottom of the stage under it (6.5): the highest top
 * among the bars and cards that end within 140 px of the stage's bottom and cross the caption's span. A card
 * that hangs from the top of the stage and leaves no room for the caption above itself does not stand along
 * the bottom, and is not counted.
 *
 * On a stage so low that this place is under such a card, or out of the frame, not everything fits. The
 * caption is what never gives way (6.4), and what lies over the scene would cover its words: it then takes
 * the place where the least of it, and of the 12 px it keeps under itself, is covered, among 12 px above each
 * of the bars and cards along the bottom under it, at the centre or moved aside, inside the frame, until it is
 * clear of one of them. Of two places that are as good, the one nearer the centre, then the lower one: it
 * sits above the playback bar wherever it can.
 */
export function captionPlace(frame: { width: number; height: number }, size: { width: number; height: number }, bars: readonly Box[]): CaptionPlace {
  const centre = (frame.width - size.width) / 2
  const highest = Math.max(0, frame.height - size.height - CAPTION_INSIDE)
  // Hanging from the top: there is no room for the caption above it.
  const hangs = (bar: Box): boolean => bar.y < size.height + CAPTION_ABOVE
  // Along the bottom: it ends there, and there is room above it.
  const along = bars.filter((bar) => frame.height - (bar.y + bar.height) <= BAR_REACH && bar.y < frame.height && !hangs(bar))
  /** How far above the stage's bottom the tops of what stands along it under a caption at `left` are, the highest first. */
  const tops = (left: number): number[] =>
    along
      .filter((bar) => bar.x < left + size.width && bar.x + bar.width > left)
      .map((bar) => frame.height - bar.y)
      .sort((a, b) => b - a)
  const boxAt = (left: number, lower: number, under = 0): Box => ({ x: left, y: frame.height - lower - size.height, width: size.width, height: size.height + under })

  const over = captionLower(frame.height, false, tops(centre)[0] ?? 0)
  const first = { left: centre, lower: Math.max(0, Math.min(over, highest)) }
  // Where there is room for everything, which is nearly always: above all of it, at the centre.
  if (over <= highest && covered(boxAt(first.left, first.lower), bars.filter(hangs)) === 0) return first

  // Aside: just past each bar and card, either way, as far as the frame goes; the nearest to the centre first.
  const most = Math.max(0, frame.width - size.width)
  const lefts = [centre]
  for (const bar of bars) {
    for (const left of [bar.x + bar.width + CAPTION_ABOVE, bar.x - CAPTION_ABOVE - size.width]) {
      const inside = Math.max(0, Math.min(most, left))
      if (!lefts.some((other) => Math.abs(other - inside) < 0.5)) lefts.push(inside)
    }
  }
  lefts.sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))
  let best = first
  let bestCovered = Number.POSITIVE_INFINITY
  for (const left of lefts) {
    // The lowest first: above nothing, then above each of what stands under it there.
    for (const top of [0, ...tops(left).reverse()]) {
      const lower = Math.max(0, Math.min(captionLower(frame.height, false, top), highest))
      // With the room it keeps under itself: 12 px above a bar that stands inside another is not above that one.
      const area = covered(boxAt(left, lower, CAPTION_ABOVE), bars)
      // Half a square pixel is no difference: the place does not change for it.
      if (area < bestCovered - 0.5) {
        best = { left, lower }
        bestCovered = area
      }
    }
  }
  return best
}

/** The page's layout is read four times a second at the most: the time between two readings, in ms. */
export const BARS_READ_EVERY = 250

/** What `stageBars` read last, and when. */
let barsRead: { at: number; boxes: readonly Box[] } = { at: Number.NEGATIVE_INFINITY, boxes: NONE }

/** The reading that a kept answer asked for; null while none is to come. */
let readAgain: ReturnType<typeof setTimeout> | null = null

/** The bar over a selection among them: the one toolbar that says which side of its selection it stands on (ui/inspector/useFollowSelection.ts). */
const SELECTION_BAR = '.app__overlay [role="toolbar"][data-side]'

/** Where the bar over a selection stands among the boxes `stageBars` read last; -1 where that reading held none. */
let selectionBarAt = -1

/**
 * The bars and cards of the interface that float on the stage (the playback bar, the legend card, the open
 * view's card, the camera's bar, the toolbar of the selection), in pixels of the stage: what the scene draws
 * under one of them cannot be read, so a plate keeps off them as it keeps off the caption. None where there is
 * no stage to measure. Whoever asks says when the interface is not there at all (a picture, a presentation,
 * the interface hidden).
 *
 * It reads the page's layout: the answer is kept for a quarter of a second, then read once more, and other boxes
 * than the last time ask for one more frame, as an owner's own boxes do. `fresh`: read now, however lately it was read (the
 * caption asks so in the frame in which its words are painted).
 */
export function stageBars(fresh = false): readonly Box[] {
  const now = typeof performance === 'undefined' ? 0 : performance.now()
  if (!fresh && now - barsRead.at < BARS_READ_EVERY && now >= barsRead.at) {
    // A bar can come right after this, and the stage draws on demand: read once more when the answer has aged.
    readAgain ??= setTimeout(() => {
      readAgain = null
      stageBars(true)
    }, barsRead.at + BARS_READ_EVERY - now)
    return barsRead.boxes
  }
  const canvas = bridge.root?.gl.domElement
  let boxes: readonly Box[] = NONE
  let barAt = -1
  if (canvas && typeof document !== 'undefined') {
    const stage = canvas.getBoundingClientRect()
    if (stage.width > 0 && stage.height > 0) {
      const found: Box[] = []
      const [selectionBar] = document.querySelectorAll<HTMLElement>(SELECTION_BAR)
      for (const element of document.querySelectorAll<HTMLElement>(STAGE_BARS)) {
        const box = element.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        if (box.right <= stage.left || box.left >= stage.right || box.bottom <= stage.top || box.top >= stage.bottom) continue
        if (getComputedStyle(element).visibility === 'hidden') continue
        if (element === selectionBar) barAt = found.length
        found.push({ x: box.left - stage.left, y: box.top - stage.top, width: box.width, height: box.height })
      }
      if (found.length > 0) boxes = found
    }
  }
  const moved = !same(barsRead.boxes, boxes)
  barsRead = { at: now, boxes: moved ? boxes : barsRead.boxes }
  selectionBarAt = barAt
  if (moved) invalidate()
  return barsRead.boxes
}

/**
 * The bar over a selection as `stageBars` read it last: the box of THAT reading, one of the boxes it answers;
 * null where the reading held none. For the name of the shape in hand, which is laid out without the bar over
 * its own selection (scene/names): the bar's box on the page at this moment, held against a reading a quarter
 * second old, is another box whenever the bar has just moved.
 */
export function selectionBarRead(): Box | null {
  return selectionBarAt < 0 ? null : barsRead.boxes[selectionBarAt]
}

/**
 * How much of the stage the caption takes at the most: from the stage's bottom to the top of the tallest
 * caption there (three lines and a title). `large`: for an audience (`size: 'large'`, or while presenting).
 * `bare`: nothing stands under it (a picture, a presentation, the interface hidden). Otherwise it stands above
 * the bars and cards along the bottom of the stage, where the widest caption would stand right now
 * (`captionPlace`), or as high as the playback bar reaches where there is no stage to measure.
 */
export function captionRoom(stageHeight: number, opts: { large: boolean; bare: boolean }): number {
  const metrics = captionMetrics(stageHeight, opts.large)
  const tallest = captionHeight(metrics, CAPTION_LINES, true)
  if (opts.bare) return captionLower(stageHeight, true, 0) + tallest
  const stage = bridge.root?.size
  if (!stage || !(stage.width > 0) || typeof document === 'undefined') return captionLower(stageHeight, false, USUAL_BARS) + tallest
  return captionPlace({ width: stage.width, height: stageHeight }, { width: captionWidest(stage.width, metrics), height: tallest }, stageBars()).lower + tallest
}

/**
 * How wide the widest caption is on a stage this wide: 64 characters, each about six tenths of the words'
 * size, and never wider than the frame allows. The room a caption takes at the most is measured with it
 * (`captionRoom`), and what stands beside every caption keeps clear of it (the card that steps a piece of
 * work, src/ui/runDebug/place.ts).
 */
export function captionWidest(stageWidth: number, metrics: CaptionMetrics): number {
  return Math.min(stageWidth - CAPTION_SIDES, CAPTION_CHARS * metrics.font * CAPTION_LETTER + metrics.padX * 2 + metrics.stripe)
}
