import { useUI } from '../../store/uiStore'
import { bridge, stageOnPage } from '../bridge'
import { selectionBarRead, stageBars } from '../factory/stageText'
import { CUBE_CORNER } from './constants'
import { cubeShown } from './cubeShown'
import { BAR_TALL, freePart, legendCorner, legendWithAir, MOST_GIVEN } from './freePart'
import type { FloatingBox } from './freePart'
import type { StagePart, Viewport } from './math'

const NOTHING: readonly FloatingBox[] = []

/** What still stands on the stage before a room, where the interface is hidden: a slide's title. None unless told. */
let beforeARoom: readonly FloatingBox[] = NOTHING

/**
 * Whoever draws a slide's title on the stage while presenting (the phase's plate, ui/phases/Plate.tsx) says the
 * room it takes, in pixels from the stage's top left-hand corner, and null when it goes: a fit made before a
 * room frames clear of it, as it does of a bar or a card of the interface everywhere else.
 */
export function standsBeforeARoom(box: FloatingBox | null): void {
  beforeARoom = box ? [box] : NOTHING
}

/** Whether a card of a first run stands on the stage. Not unless told. */
let firstRunCard = false

/**
 * The frame of a card of a first run (ui/tutorials/Offer.tsx) says when its card comes onto the stage and when
 * it goes: on Basic's stage a fit frames clear of it, as of a tutorial's card (`cardOnBasic`).
 */
export function standsAtFirstRun(stands: boolean): void {
  firstRunCard = stands
}

/** Whether a card stands on Basic's stage that a fit frames clear of: a tutorial's, which the asker knows of, or a card of a first run. */
export function cardOnBasic(inTutorial: boolean): boolean {
  return inTutorial || firstRunCard
}

/**
 * The bars and cards of the interface that take room from a fit right now (`stageBars`), and before a room the
 * slide's title alone (`standsBeforeARoom`); none where nothing floats, which `freeOf` says and this alone decides.
 */
function floating(fresh: boolean, cardOnBasic: boolean): readonly FloatingBox[] {
  const ui = useUI.getState()
  if (ui.presenting && !ui.exporting) return beforeARoom
  if (!ui.showUI || ui.exporting || ui.presenting) return NOTHING
  if (ui.appMode !== 'factory' && !cardOnBasic) return NOTHING
  // The bar over a selection floats over the drawing and takes no room from a fit: it stands where the stage's room
  // puts it (src/stageRoom), and a fit that read it back would move with every selection. The box of the same
  // reading as the others, by identity.
  const bars = stageBars(fresh)
  const own = selectionBarRead()
  return own ? bars.filter((box) => box !== own) : bars
}

/**
 * The part of a stage of this size that the bars and cards of the interface leave free right now: `freePart`
 * of the stage and of the boxes `stageBars` reads from the page, four times a second at the most. In pixels
 * from the stage's top left-hand corner. `fresh`: the boxes are read from the page now.
 *
 * Null for the whole stage, and this is the one place that says where nothing floats: with the interface
 * hidden, while presenting, in a capture; in Basic, whose framing is what it always was, unless a card that
 * stands there counts for whoever asks (`cardOnBasic`: a tutorial's, or a card of a first run); where nothing
 * floats along an edge; and for a stage of no size. Read by the camera rig for its fits (`Rig.free`) and by
 * `freeNow`.
 *
 * A caption that is told takes nothing here: the scene draws it, and its room is the playback's hold's alone
 * (`captionCut` of factory/stage.ts), so a fit and the layer's sign stand where they stood without one.
 */
export function freeOf(stage: Viewport, fresh = false, cardOnBasic = false): StagePart | null {
  if (!(stage.width > 0) || !(stage.height > 0)) return null
  const part = freePart(stage, floating(fresh, cardOnBasic))
  return part.x === 0 && part.y === 0 && part.width === stage.width && part.height === stage.height ? null : part
}

/**
 * The corner at the foot of a stage of this size where the legend stands right now: `legendCorner` of the boxes
 * a fit reads, as they were read last. In pixels from the stage's top left-hand corner. Null where no legend
 * stands, and wherever nothing floats (`floating`).
 */
export function legendCornerOf(stage: Viewport): StagePart | null {
  return legendCorner(stage, floating(false, false))
}

/**
 * The legend with its air on a stage of this size, where it stands right now: `legendWithAir` of the boxes a
 * fit reads, as they were read last. Null where no legend stands, and wherever nothing floats (`floating`).
 */
export function legendNowOf(stage: Viewport): StagePart | null {
  return legendWithAir(stage, floating(false, false))
}

/**
 * The corner at the top of a stage of this size, on its right, where the view cube stands right now
 * (`CUBE_CORNER`). In pixels from the stage's top left-hand corner. Null where no cube is on the stage
 * (`cubeShown`): in the flat view, while presenting, in a capture. The scene draws the cube, so it stands
 * with the interface hidden too, where nothing floats.
 */
export function cubeCornerOf(stage: Viewport): StagePart | null {
  return cubeShown(useUI.getState()) ? { x: stage.width - CUBE_CORNER.width, y: 0, ...CUBE_CORNER } : null
}

/** A box of the page in client pixels, as `getBoundingClientRect` gives it. */
type PageBox = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>

/**
 * Whether a card that hangs over the stage stands in the middle of it, toward no edge: it is narrower than
 * half the stage, and its side of the stage, taken whole, would be more than a side gives up (`MOST_GIVEN`).
 * The sum of `freePart` would end under such a card: at 45 per cent of a stage whose card reaches to 67.
 */
function inTheMiddle(card: StagePart, sideWhole: number, stage: Viewport): boolean {
  return card.height > BAR_TALL && card.width < stage.width / 2 && sideWhole > stage.width * MOST_GIVEN
}

/**
 * The larger of the two sides that a card leaves free of a part of the stage: whole, from the card's edge to
 * the part's, and as tall as the part. Nothing of it lies under the card, so a shape that is brought into it
 * can stay there. Where the two are one size, the right-hand one: the card takes the
 * left, as a dialog does that hangs toward neither edge.
 */
function largerSideBeside(card: StagePart, part: StagePart): StagePart {
  const end = part.x + part.width
  const before = Math.max(Math.min(card.x, end) - part.x, 0)
  const after = Math.max(end - Math.max(card.x + card.width, part.x), 0)
  return after >= before ? { ...part, x: end - after, width: after } : { ...part, width: before }
}

/**
 * The free part of the stage beside something that hangs over it from the window (the dialog whose highlighted
 * row marks a shape of the stage, the open card of a shape): the sum `freeOf` makes, with that thing as one
 * card more. It takes its side of the stage whole, from its near edge to the edge of the stage it hangs toward:
 * the air a dialog keeps from the window's edge is no room for a shape. A card in the middle of the stage hangs
 * toward no edge (`inTheMiddle`): the room beside it is the larger side it leaves of what the bars and the
 * other cards leave (`largerSideBeside`). It counts where nothing else does (the interface hidden): it is on
 * the screen there too. Null where there is no stage to measure.
 */
export function freeBeside(hung: PageBox, fresh = false): StagePart | null {
  const size = bridge.root?.size
  const corner = stageOnPage()?.toPage(0, 0)
  if (!size || !corner || !(size.width > 0) || !(size.height > 0)) return null
  const card = { x: hung.left - corner.x, y: hung.top - corner.y, width: hung.right - hung.left, height: hung.bottom - hung.top }
  const end = card.x + card.width
  const floats = floating(fresh, false)
  const side = size.width - end < card.x ? { x: card.x, width: size.width - card.x } : { x: 0, width: end }
  if (inTheMiddle(card, side.width, size)) return largerSideBeside(card, freePart(size, floats))
  return freePart(size, [...floats, { ...card, ...side }])
}

/**
 * The free part of the stage as the page has it now (`freeOf`); null also where there is no stage to measure.
 * A tutorial's card on Basic's stage does not count here: what reads this is the AI factory interface's alone.
 *
 * For the playback's hold on the camera (`keepInView` of factory/stage.ts): "the view"
 * that a step is kept inside, and whose middle a step or a followed piece of work is brought to, is this part
 * wherever a fit frames into a part of the stage, as a fit's is (`freeForHold` there). A file of
 * its own: the playback reads it without loading the rig.
 */
export function freeNow(fresh = false): StagePart | null {
  const size = bridge.root?.size
  return size ? freeOf(size, fresh) : null
}
