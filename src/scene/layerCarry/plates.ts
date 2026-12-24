import { heightToBe } from '../../commands/layerSend'
import type { Landing, SendPlan } from '../../commands/layerSend'
import { createLayer } from '../../model/defaults'
import { clamp, rotateLocal } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import { sheetBoxRect } from '../../model/sheetPlace'
import type { ArchDocument, Color, ID, Layer, NodeItem } from '../../model/types'
import { outlineOf } from '../interaction/footprint'
import { nameOnStage } from '../nodes/labelLayout'
import { ACTIVE } from '../stage/sheets/palette'

/**
 * What a plan of a carry shows on the stage, worked out from the document alone: which plates, at which
 * heights, where each carried shape would stand, and where the words stand. Pure; ./CarryPlate.tsx draws it.
 */

/**
 * How the plate of the layer a shape would land on is told from every sheet of the stack, the layer in hand's
 * among them (that one wears `ACTIVE`, and is the sheet the shape leaves): twice its wash, and a wider frame
 * (in px of the screen).
 */
export const TARGET = { fill: { dark: ACTIVE.fill.dark * 2, light: ACTIVE.fill.light * 2 }, frame: 6 } as const
/**
 * A layer that is not there yet: a fainter wash than the layer in hand's, and a frame of dashes (their length
 * and the gap between them in units of the diagram).
 */
export const TO_BE = { fill: { dark: ACTIVE.fill.dark * 0.75, light: ACTIVE.fill.light * 0.75 }, frame: 4, dash: 48, gap: 32 } as const
/** After the diagram and its sheets, under the editor's lines (scene/interaction/view/screen.ts starts at 900). */
export const ORDER = { plate: 880, frame: 881, outline: 882 } as const
/**
 * How wide the lines are that say where a shape is not, in px of the screen: its outline where it would land (the
 * carry) or where it stood (a shape on its way to another layer, scene/layerMotion), and the upright line
 * between that place and the other. `holding`: the line from a carried shape's outline on the layer that holds
 * it to the shape's foot as it is drawn: the layer's hold on the shape, which a room has to see.
 */
export const WIDTH = { outline: 2.5, upright: 1.5, holding: 3 } as const

/** The words stand this far from the point where the shape would land, in px, and never nearer than this to the stage's edge. */
const BESIDE_PX = 28
const EDGE_PX = 8
/** The room the words keep round a shape of the layer the carry lands on, in px (its name is written under it), and round the upright line. */
const KEEP_OFF_PX = 12

/** The height a landing stands at: its layer's, or the height of the layer the plan makes. */
function heightOf(doc: ArchDocument, on: Landing, makes: SendPlan['makes']): number {
  return on === 'new' ? heightToBe(doc, makes ?? 'above') : layerElevation(doc, on.id)
}

export interface Plate {
  height: number
  tint: Color
  /** A layer that letting go would make. */
  toBe: boolean
  /** Where the plate of an island lies: the box that the island will keep. Every other plate lies where its drawer says. */
  box?: Rect2
}

/**
 * The plates of a plan: the layer that holds the shape in hand (the one it would land on; its own where it stays
 * or a locked layer keeps it: a hint that never goes says "it stays" as plainly as "it moves"), and the layer the
 * plan would make, whichever shape lands on it, in the colour a new layer gets: an island at the height of its
 * floor, on its box.
 */
export function platesOf(doc: ArchDocument, plan: SendPlan): Plate[] {
  const plates: Plate[] = []
  const { from, to, stays } = plan.lead
  const holds = stays ? from : to
  if (holds !== 'new') plates.push({ height: layerElevation(doc, holds.id), tint: holds.color, toBe: false })
  if (plan.makes) {
    const island = typeof plan.makes === 'string' ? {} : { box: sheetBoxRect(plan.makes.box) }
    plates.push({ height: heightToBe(doc, plan.makes), tint: createLayer('', doc.layers.length).color, toBe: true, ...island })
  }
  return plates
}

/**
 * The layer whose sheet a plate lies on: the one at its height that wears its tint, since layers that stand side
 * by side share a height (and at Spread 0 every layer does). None for a layer that letting go would make.
 */
export function layerOfPlate(doc: ArchDocument, plate: Plate): Layer | undefined {
  return plate.toBe ? undefined : doc.layers.find((layer) => layer.color === plate.tint && layerElevation(doc, layer.id) === plate.height)
}

/**
 * The plates of the layer ahead: those the plan would show once the layer the pull is toward had taken the shape,
 * less the ones the plan in hand shows already (a locked layer ahead keeps the shape: none).
 */
export function aheadOf(doc: ArchDocument, plan: SendPlan, ahead: SendPlan | null): Plate[] {
  if (!ahead) return []
  const held = platesOf(doc, plan)
  return platesOf(doc, ahead).filter((plate) => !held.some((one) => samePlate(one, plate)))
}

/**
 * Every carried shape, the shape in hand first: the ones the plan moves, and the ones the carry names beside
 * them (`carried`): a plan lists only what goes, and a shape that stays, or that a locked layer keeps, is carried
 * all the same.
 */
function carriedBy(plan: SendPlan, carried: readonly ID[]): ID[] {
  return [...new Set([plan.lead.id, ...plan.groups.flatMap((group) => group.ids), ...carried])]
}

/**
 * The sheet that holds each carried shape, the shape in hand first: the one it would land on, and its own where
 * it stays or a locked layer keeps it.
 */
export function landingsOf(doc: ArchDocument, plan: SendPlan, carried: readonly ID[] = []): Array<{ id: ID; height: number }> {
  const { lead } = plan
  const bound = new Map(plan.groups.flatMap(({ on, ids }) => ids.map((id): [ID, Landing] => [id, on])))
  const ownLayer = (id: ID): ID | undefined => (id === lead.id ? lead.from.id : doc.nodes[id]?.layerId)
  return carriedBy(plan, carried).flatMap((id) => {
    const on = bound.get(id)
    const own = ownLayer(id)
    if (on !== undefined) return [{ id, height: heightOf(doc, on, plan.makes) }]
    return own === undefined ? [] : [{ id, height: layerElevation(doc, own) }]
  })
}

/**
 * The shapes a person looks at before letting go: the ones the shape in hand would land beside, on the layer it
 * is bound for (its own where it stays). None on a layer that is not there yet or not shown; the carried shapes
 * are left out: they leave, or are in hand themselves.
 */
export function neighboursOf(doc: ArchDocument, plan: SendPlan, carried: readonly ID[] = []): NodeItem[] {
  const { lead } = plan
  const on = lead.stays ? lead.from : lead.to
  if (on === 'new' || !on.visible) return []
  const inHand = new Set(carriedBy(plan, carried))
  return Object.values(doc.nodes).filter((node) => node.layerId === on.id && !inHand.has(node.id))
}

/**
 * A plate as it comes or goes. The plate of the held layer is the largest thing a carry draws, and a change of
 * layer that moved it whole in one frame was the one jump left in a gesture that is to feel continuous:
 * the sheet that lets go fades as the sheet that takes the shape comes.
 */
export interface PlateInTime {
  plate: Plate
  /** Where it is bound: 1 the plan has it, 0 it has let go. */
  shown: 0 | 1
  /** How strongly it was drawn when it last turned, 0 to 1, and when that was, in ms. */
  from: number
  since: number
}

/** How strongly a plate is drawn at a moment, 0 to 1, where a change takes `ms`. */
export function strengthOf({ from, shown, since }: PlateInTime, now: number, ms: number): number {
  return ms > 0 ? from + (shown - from) * clamp((now - since) / ms, 0, 1) : shown
}

/** A word for all that tells two plates apart: at Spread 0 every sheet stands at one height, and an island lies on its own box. */
export function plateKey({ toBe, height, tint, box }: Plate): string {
  const lies = box ? ` ${box.minX} ${box.maxX} ${box.minZ} ${box.maxZ}` : ''
  return `${toBe ? 'to be' : 'layer'} ${height} ${tint}${lies}`
}

export function samePlate(a: Plate, b: Plate): boolean {
  return plateKey(a) === plateKey(b)
}

/**
 * The plates on the stage once a plan has these `plates`, given the ones that were there: one that stays is as it
 * was, one the plan no longer has goes from the strength it has now, one the plan has again or anew comes from the
 * strength it was `warmed` to as the layer ahead (the layer a shape comes back to has long faded and is warm: the
 * greater of the two; from nothing where it was neither), and one that has gone altogether is left out. The first
 * plates of a carry come whole: nothing lets go for them.
 */
export function platesInTime(before: readonly PlateInTime[], plates: readonly Plate[], now: number, ms: number, warmed: (plate: Plate) => number = () => 0): PlateInTime[] {
  const drawnAt = (one: PlateInTime, shown: 0 | 1): number => (shown === 1 ? Math.max(strengthOf(one, now, ms), warmed(one.plate)) : strengthOf(one, now, ms))
  const turned = (one: PlateInTime, shown: 0 | 1): PlateInTime => (one.shown === shown ? one : { plate: one.plate, shown, from: drawnAt(one, shown), since: now })
  const kept = before.map((one) => turned(one, plates.some((plate) => samePlate(plate, one.plate)) ? 1 : 0)).filter((one) => one.shown === 1 || strengthOf(one, now, ms) > 0)
  const come = plates.filter((plate) => !before.some((one) => samePlate(one.plate, plate)))
  return [...kept, ...come.map((plate): PlateInTime => ({ plate, shown: 1, from: before.length === 0 ? 1 : warmed(plate), since: now }))]
}

/** Points of the diagram, in its units: an outline, a line, the corners of a body. */
export type Ring = [number, number, number][]

/** A shape's outline as it lies on a sheet at that height, in units of the diagram. */
export function ringAt(node: NodeItem, height: number): Ring {
  const { x, z } = node.position
  return outlineOf(node).map((p): [number, number, number] => {
    const turned = rotateLocal(node, p.x, p.z)
    return [x + turned.x, height, z + turned.z]
  })
}

/** The upright line through a shape's middle from one height to another. */
export function uprightOf(node: NodeItem, from: number, height: number): Ring {
  const { x, z } = node.position
  return [
    [x, from, z],
    [x, height, z],
  ]
}

/**
 * The column a carried shape can travel in: its body from where it would stand on a layer made under the stack to
 * its top on one made over it. The words of a carry keep out of it first.
 */
export function columnOf(doc: ArchDocument, node: NodeItem): Ring {
  return [...ringAt(node, heightToBe(doc, 'below') + node.lift), ...ringAt(node, heightToBe(doc, 'above') + node.lift + node.size.height)]
}

/** A box on the stage, in px from the stage's top left corner. */
export interface StageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** A box with the room round it that the words keep out of as well: a shape's name is written under it, and a line has no width of its own. */
export function withRoom(box: StageBox): StageBox {
  return { left: box.left - KEEP_OFF_PX, top: box.top - KEEP_OFF_PX, right: box.right + KEEP_OFF_PX, bottom: box.bottom + KEEP_OFF_PX }
}

/** The top left corner of the words' box. */
type Place = [number, number]

/** A side of the point the words can stand on. */
export type Side = 'left' | 'right'

/** A place of a carry's words beside their point: on which side of it, and level with it (0), or raised (-1) or lowered (1) by the box's height. */
export interface Beside {
  side: Side
  shift: -1 | 0 | 1
}

/** How many px² of a box of this size at `place` lie over `kept`. */
function over([left, top]: Place, box: { width: number; height: number }, kept: StageBox): number {
  const wide = Math.min(left + box.width, kept.right) - Math.max(left, kept.left)
  const high = Math.min(top + box.height, kept.bottom) - Math.max(top, kept.top)
  return wide > 0 && high > 0 ? wide * high : 0
}

/** The furthest left and down that the top left corner of a box of this size can stand with the box whole inside the stage. */
function farCorner(box: { width: number; height: number }, stage: { width: number; height: number }): Place {
  return [Math.max(EDGE_PX, stage.width - box.width - EDGE_PX), Math.max(EDGE_PX, stage.height - box.height - EDGE_PX)]
}

/** Whether a box of this size at `place` is whole inside the stage. */
function isWhole([left, top]: Place, box: { width: number; height: number }, stage: { width: number; height: number }): boolean {
  const [farLeft, farDown] = farCorner(box, stage)
  return left >= EDGE_PX && left <= farLeft && top >= EDGE_PX && top <= farDown
}

/** The left edge of a box that stands on that side of the point, beyond the `reach` of what stands there. */
function leftOf(at: { x: number }, reach: number, box: { width: number }, side: Side): number {
  return side === 'right' ? at.x + reach + BESIDE_PX : at.x - reach - BESIDE_PX - box.width
}

/** Whether a place hides less than another: less of the first list of which the two do not hide as much. */
function hidesLess(hidden: readonly number[], other: readonly number[]): boolean {
  const list = hidden.findIndex((area, index) => area !== other[index])
  return list >= 0 && hidden[list] < other[list]
}

/**
 * Where the words' box stands on the stage, in px from the stage's top left corner: beside the point and level
 * with it, to the right or to the left, clear of what stands at the point and reaches `reach` px to either side
 * of it (a carry: the shape travels up and down through the point, and its words stay on one side of its way,
 * never over or under it). A place that lies on `bars` of the interface is also tried raised and lowered until
 * it is clear of them (a shape at the foot of the stage has its words above the bars there).
 *
 * Of the places that are whole inside the stage it takes the one that hides the least, the earlier of two that
 * hide as much. `keepOff` is ranked, what a room has to see first (./CarryPlate.tsx says what), and the bars come
 * after every list: a place is better when it hides fewer px² of the first list of which the two do not hide as
 * much.
 *
 * Words that are whole on neither side stand level with the point, brought inside the stage from its right.
 */
export function wordsInside(
  at: { x: number; y: number },
  box: { width: number; height: number },
  stage: { width: number; height: number },
  keepOff: ReadonlyArray<readonly StageBox[]>,
  bars: readonly StageBox[],
  reach: number,
): Place {
  const [farLeft, farDown] = farCorner(box, stage)
  const level = clamp(at.y - box.height / 2, EDGE_PX, farDown)
  const levelWith = (left: number): Place[] => {
    const under = bars.filter((bar) => over([left, level], box, bar) > 0)
    if (under.length === 0) return [[left, level]]
    const raised = Math.min(...under.map((bar) => bar.top)) - EDGE_PX - box.height
    const lowered = Math.max(...under.map((bar) => bar.bottom)) + EDGE_PX
    return [
      [left, level],
      [left, raised],
      [left, lowered],
    ]
  }
  const places = [...levelWith(leftOf(at, reach, box, 'right')), ...levelWith(leftOf(at, reach, box, 'left'))]
  const fits = places.filter((place) => isWhole(place, box, stage))
  if (fits.length === 0) return [clamp(places[0][0], EDGE_PX, farLeft), level]
  const hidden = (place: Place): number[] => [...keepOff, bars].map((list) => Math.round(list.reduce((area, kept) => area + over(place, box, kept), 0)))
  return fits.reduce((best, place) => (hidesLess(hidden(place), hidden(best)) ? place : best))
}

/** Such a place beside the point, beyond the `reach` of what stands there, for a box of this size: it may reach out of the stage. */
function besideOf(at: { x: number; y: number }, reach: number, box: { width: number; height: number }, stage: { width: number; height: number }, { side, shift }: Beside): Place {
  const level = clamp(at.y - box.height / 2, EDGE_PX, farCorner(box, stage)[1])
  return [leftOf(at, reach, box, side), level + shift * box.height]
}

/** Where a box of this size stands at such a place: brought whole inside the stage where it would reach out of it. */
export function besideAt(at: { x: number; y: number }, reach: number, box: { width: number; height: number }, stage: { width: number; height: number }, beside: Beside): Place {
  const [left, top] = besideOf(at, reach, box, stage, beside)
  const [farLeft, farDown] = farCorner(box, stage)
  return [clamp(left, EDGE_PX, farLeft), clamp(top, EDGE_PX, farDown)]
}

/**
 * The place of a carry's words, chosen once for the whole carry. The card is the largest
 * thing beside the hand, and what it lies on is hidden for the whole gesture: so of the six places beside the
 * point (to its left or its right, each level with it, raised or lowered by the card's height) that are whole
 * inside the stage it takes the one that lies on the FEWEST of `drawn`, the shapes and the names of the stage as
 * it is drawn, every layer's. Of two that hide as many, the one that hides the fewest px² of them (a card
 * that grazes one shape is better than one that lies whole on another), then the one that
 * hides less of the interface's `bars`; then a level one before a raised or a lowered one, and the side `first`
 * before the other. None lies on the shape's way up or down: every place begins beyond `reach`. Where none is
 * whole inside the stage: level, on the side `first`.
 */
export function wordsBeside(
  at: { x: number; y: number },
  reach: number,
  box: { width: number; height: number },
  stage: { width: number; height: number },
  drawn: readonly StageBox[],
  bars: readonly StageBox[],
  first: Side,
): Beside {
  const other: Side = first === 'right' ? 'left' : 'right'
  const places: Beside[] = [
    { side: first, shift: 0 },
    { side: other, shift: 0 },
    { side: first, shift: -1 },
    { side: first, shift: 1 },
    { side: other, shift: -1 },
    { side: other, shift: 1 },
  ]
  const whole = places.filter((beside) => isWhole(besideOf(at, reach, box, stage, beside), box, stage))
  const hidden = (beside: Beside): number[] => {
    const place = besideOf(at, reach, box, stage, beside)
    const under = (kept: readonly StageBox[]): number[] => kept.map((one) => over(place, box, one)).filter((area) => area > 0)
    const px = (areas: readonly number[]): number => Math.round(areas.reduce((sum, area) => sum + area, 0))
    return [under(drawn).length, px(under(drawn)), px(under(bars))]
  }
  return whole.length === 0 ? places[0] : whole.reduce((best, beside) => (hidesLess(hidden(beside), hidden(best)) ? beside : best))
}

/** The room the name written under a shape takes, as it lies on a sheet at that height, in units of the diagram; null for a shape with no name there. */
export function nameRingAt(node: NodeItem, height: number): Ring | null {
  return nameOnStage(node)?.corners.map((corner): [number, number, number] => [corner.x, height, corner.z]) ?? null
}
