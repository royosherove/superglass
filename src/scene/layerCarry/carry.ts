import { create } from 'zustand'
import { phaseForNew, toast } from '../../commands/context'
import { carryBarSays, floorHeights, floorOfLayers, fromAboveSays, heightToBe, planSend, sendShapes } from '../../commands/layerSend'
import type { SendPlan } from '../../commands/layerSend'
import { isSoloed } from '../../commands/solo'
import { isNodeEditable, layerElevation } from '../../model/layers'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { getDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { invalidate, worldToScreen } from '../bridge'
import { moveStartsIn, ridesUnseen, staysBehind, takenToLayer } from '../handles/ridersInZone'
import type { Gesture } from '../interaction/gesture'
import { dragThreshold, travelled } from '../interaction/pointer'
import type { PointerSample, PressInfo } from '../interaction/pointer'
import { moveSet } from '../interaction/zones'
import { holdShapes, letGoOfShapes } from '../layerMotion/motion'
import { looksDownTheStack } from '../layerRaise/fromAbove'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { wallClock } from '../stage/sheets/wallClock'
import { givesPx, heldAt, pullAt, swingOf } from './feel'
import type { Held, Pull } from './feel'
import { ladderOf, rungAt } from './rungs'
import type { Ladder } from './rungs'

/**
 * The carry: in the 3D view, Shift and a drag of a shape up or down the screen takes it, and all that is
 * selected with it, to another floor of the stack, above or below: layers that stand side by side are one floor,
 * one rung of the ladder, and which of them takes the shape is the plan's to say (commands/layerSend.ts).
 *
 * Shift in a drag also means "stay on one axis of the layer", so the two are told apart by where the pointer
 * goes first: `alongTheStack` wraps the move gesture, holds its samples back until the pointer is
 * `CARRY_CHOOSE_PX` from the press, and then either becomes a carry for good or hands everything to the move
 * gesture for good. Everywhere a carry cannot be (the flat view, no Shift, a shape that may not move, a camera
 * that looks down the stack) the move gesture hears every call, as if this were not here.
 *
 * A carry writes nothing until the button is let go: it says what letting go would do in `useLayerCarry`
 * (./CarryPlate.tsx draws it), and then lands the shapes with the one move the keys call too
 * (commands/layerSend.ts). Every distance is read on the screen: the sheets are brought to the screen, never the
 * pointer to a height, so a squeezed stack and Spread 0 need no rule of their own (./rungs.ts).
 *
 * THE SHAPE COMES WITH THE HAND: it moves the way the drag goes, as if it were held in jelly.
 * From the click allowance on, the shape in hand LEANS the way the
 * pointer goes along the stack; from the choice on, every carried shape is held by the layer the ladder names
 * and gives toward the hand (./feel.ts). None of it is written: at every pointer move the carry tells the keeper
 * of shapes on their way how far over its place each shape is held (scene/layerMotion/motion.ts, which every
 * drawing of a shape's height reads), and asks the stage for one frame. Where the layer lets go the keeper flies
 * the shape to the next one; at the letting go, Escape and a lost window it takes the shape from where it is
 * drawn to where the document has it, so nothing is seen twice. A person who asked for less motion still has
 * the shape follow the hand, and everything that would run by itself is there at once.
 */

/** How far from the press the pointer is, in px, when Shift's meaning is chosen: four times a mouse's click allowance. */
const CARRY_CHOOSE_PX = 12
/** How near to straight up or down the screen a direction runs to mean "along the stack": the cosine of 30 degrees. */
const CARRY_CONE_COSINE = Math.cos(Math.PI / 6)
/** The height, in units, over which the stack's direction on the screen is read. */
const PROBE_UNITS = 100

export interface LayerCarry {
  /** The shape in hand. */
  nodeId: ID
  /** What letting go now would do. */
  plan: SendPlan
  /** Where the words stand beside, for the whole carry: the place of the shape in hand on its own sheet. */
  wordsAt: Vec3
  /** Every shape the hand holds, also those the plan leaves where they are; where it is not said, the shapes the plan moves. */
  carried?: readonly ID[]
}

interface LayerCarryState {
  /** The carry in hand; null at rest. */
  carry: LayerCarry | null
  /** This page has said that a drag cannot change the layer from above: it says so once. */
  toldFromAbove: boolean
}

export const useLayerCarry = create<LayerCarryState>(() => ({ carry: null, toldFromAbove: false }))

/**
 * The pull of the moment on the shape in hand, the rung that holds it, and `ahead`: what letting go would do once
 * the layer the pull is toward had taken the shape (null before the choice, past an end of the stack and where no
 * shape may move): ./CarryPlate.tsx warms that layer's plate by the pull's share.
 */
type CarryPull = Pull & { rung: number; ahead: SendPlan | null }

/** A plain value, not the store's: it changes at every pointer move, and whoever draws by it reads it in a frame. */
let pullNow: CarryPull | null = null

/** How hard the hand pulls the shape in hand away from the layer that holds it, now; null at rest. */
export function carryPull(): CarryPull | null {
  return pullNow
}

/**
 * What the status bar says while a carry is in hand; null at rest. A carry reports itself as a move, as every
 * drag of a shape does, and without this the bar would say what Shift means in the move it is not.
 */
export function carryBarSentence({ carry }: LayerCarryState): string | null {
  return carry && carryBarSays(carry.plan)
}

interface ScreenVector {
  x: number
  y: number
}

/** The stack as it runs on the screen at a shape. */
interface Upright {
  /** The shape's place on its sheet. */
  place: Vec3
  /** That place on the screen. */
  foot: ScreenVector
  /** The direction of the stack there, one px long. */
  up: ScreenVector
}

/**
 * Whether a later phase is in hand. The carry then takes what that phase draws in a zone, and shows every
 * carried shape where the stage draws it: an outline stands where its shape lifts from. With none in hand it
 * takes and shows the shapes as the file has them.
 */
export function laterPhaseInHand(): boolean {
  return phaseForNew() !== undefined
}

/** How far a step on the screen goes along a direction, in px. */
function along(direction: ScreenVector, dx: number, dy: number): number {
  return dx * direction.x + dy * direction.y
}

/** Whether a step on the screen runs within the cone of straight up; with `orDown`, of straight up or straight down. */
function runsUp(dx: number, dy: number, orDown = false): boolean {
  const length = Math.hypot(dx, dy)
  // The screen's y grows downward.
  const upward = length > 0 ? -dy / length : 0
  return (orDown ? Math.abs(upward) : upward) >= CARRY_CONE_COSINE
}

/** The stack at a shape's place, or null where it is a point on the screen or behind the camera. */
function uprightAt(place: Vec3): Upright | null {
  const foot = worldToScreen(place)
  const above = worldToScreen({ ...place, y: place.y + PROBE_UNITS })
  if (!foot || !above || foot.behind || above.behind) return null
  const length = Math.hypot(above.x - foot.x, above.y - foot.y)
  if (length < 1e-6) return null
  return { place, foot, up: { x: (above.x - foot.x) / length, y: (above.y - foot.y) / length } }
}

/**
 * What Shift can mean for a press on this shape: the stack as it runs up the screen there (the choice is open);
 * 'from above' where all else holds but the stack cannot be carried along; null where Shift means what it always
 * meant (the flat view, no Shift, a shape that may not move or is not on the stage).
 */
function stackFor(nodeId: ID, p: PointerSample): Upright | 'from above' | null {
  if (!p.mods.shift || useUI.getState().viewMode !== '3d') return null
  const doc = getDoc()
  const node = doc.nodes[nodeId]
  if (!node || !isNodeEditable(doc, node) || !isNodeShown(nodeId)) return null
  // The ladder is measured and the words stand at the shape in hand where it is seen.
  const { x, z } = moveStartsIn(laterPhaseInHand()).nodes[nodeId].position
  const place = { x, y: layerElevation(doc, node.layerId), z }
  const upright = looksDownTheStack() ? null : uprightAt(place)
  return upright && runsUp(upright.up.x, upright.up.y) ? upright : 'from above'
}

/**
 * The shapes that a carry of the selection takes. With a later phase in hand and the zones carrying, what a move
 * to another layer takes by any door (`takenToLayer`), so the pointer and the keys move the same shapes: what
 * that phase draws in a zone goes, and with the zone, unseen, what the phase has gone and what comes in after
 * it. Else what a drag of the same press moves, by the file. What "show only" has taken off the stage stays,
 * and so does a selected shape that the stage does not draw.
 */
function takenAlong(selected: readonly ID[], zonesCarry: boolean): ID[] {
  if (!zonesCarry || !laterPhaseInHand()) return moveSet(getDoc(), selected, zonesCarry).filter(isNodeShown)
  const unseen = new Set([...staysBehind(), ...ridesUnseen()])
  return takenToLayer(selected).filter((id) => isNodeShown(id) || (unseen.has(id) && !selected.includes(id)))
}

/** A floor as its sheets stand along the stack at the shape. */
interface SheetAlong {
  /** Its height, in units. */
  height: number
  /** How far along the stack it stands on the screen, in px from the shape's own sheet; null behind the camera. */
  px: number | null
}

/**
 * Every floor of the open diagram along the stack at the shape, bottom to top, with one more beyond each end
 * where a layer would be made.
 */
function sheetsAlong(doc: ArchDocument, { place, foot, up }: Upright): SheetAlong[] {
  return [heightToBe(doc, 'below'), ...floorHeights(doc), heightToBe(doc, 'above')].map((height) => {
    const at = worldToScreen({ ...place, y: height })
    return { height, px: at && !at.behind ? along(up, at.x - foot.x, at.y - foot.y) : null }
  })
}

/** What a press holds from the moment the pointer leaves the click allowance: the camera is the gesture's, so none of it changes. */
interface Lean {
  upright: Upright
  ladder: Ladder
  /** The height of every floor along the stack, as the ladder has them. */
  heights: number[]
  own: number
}

/** And what a carry holds from the choice on. */
interface Hold extends Lean {
  ids: ID[]
  rung: number
  /** One layer is shown alone: the solo follows the shape when it lands, so the words promise no hidden layer shown. */
  soloed: boolean
  /** What letting go on each rung would do, worked out once for each. */
  plans: Map<number, SendPlan | null>
}

/** Where on the ladder the pull has the shape in hand, in px of travel from the press. */
function drawnAt({ ladder }: Lean, pull: CarryPull): number {
  return ladder.rungs[pull.rung] + givesPx(ladder, pull.rung, pull)
}

/** Where the document has a shape: no hand's hold. */
const AT_ITS_PLACE: Held = { units: 0, layers: 0 }

/** What runs by itself runs for nobody who asked for less motion: it is there at once. */
function byItself<Way extends string>(way: Way): Way | 'at once' {
  return prefersReducedMotion() ? 'at once' : way
}

/**
 * How far over its place in the document each carried shape is held: by the sheet the plan lands it on, less its
 * own, and the jelly's give toward the hand, the same pull for every shape over its own sheets. A shape that a
 * locked layer keeps is held by its own layer and gives nothing.
 */
function heldBy(doc: ArchDocument, { ids, heights, ladder, rung }: Hold, plan: SendPlan, pull: Pull): Map<ID, Held> {
  const floorOf = floorOfLayers(doc)
  const sheetOfFloor = (floor: number): number => floor + 1
  const sheetOf = (layerId: ID): number => sheetOfFloor(floorOf.get(layerId) ?? 0)
  // The layer that the plan makes: past an end of the ladder, or an island on the sheet of its floor.
  const toBe = plan.makes && typeof plan.makes !== 'string' ? sheetOfFloor(plan.makes.floor) : plan.makes === 'below' ? 0 : heights.length - 1
  const bound = new Map(plan.groups.flatMap(({ on, ids: going }) => going.map((id): [ID, number] => [id, on === 'new' ? toBe : sheetOf(on.id)])))
  const held = new Map<ID, Held>()
  for (const id of ids) {
    const node = doc.nodes[id]
    if (!node || !isNodeEditable(doc, node)) continue
    const from = sheetOf(node.layerId)
    const sheet = plan.steps === 0 ? from : bound.get(id)
    if (sheet === undefined) {
      held.set(id, AT_ITS_PLACE)
      continue
    }
    const give = heldAt(heights, ladder, rung, pull, sheet)
    held.set(id, { units: heights[sheet] - heights[from] + give.units, layers: sheet - from + give.layers })
  }
  return held
}

/**
 * The move gesture of a press on a shape, with the carry before it. It hands every call on to `move`, the same
 * calls in the same order, unless Shift's meaning is open when the pointer leaves the click allowance.
 */
export function alongTheStack(press: PressInfo, nodeId: ID, move: Gesture): Gesture {
  /**
   * 'press': the pointer has not left the click allowance. 'open': Shift is held where the stack runs up the
   * screen, and the move gesture is told nothing until the pointer says which it is; meanwhile the shape leans.
   * 'carry': between layers, until the button is let go. 'move': the move gesture's own, for good.
   */
  let phase: 'press' | 'open' | 'carry' | 'move' = 'press'
  let lean: Lean | null = null
  /** The shape in hand is held off its place by a lean. */
  let leaning = false
  let hold: Hold | null = null
  /** The stack cannot be carried along from here: say so once the pointer shows that it was meant to be. */
  let fromAbove = false

  const dx = (p: PointerSample): number => p.clientX - press.clientX
  const dy = (p: PointerSample): number => p.clientY - press.clientY

  const leanFrom = (stack: Upright): Lean => {
    const doc = getDoc()
    const own = (floorOfLayers(doc).get(doc.nodes[nodeId].layerId) ?? 0) + 1
    const sheets = sheetsAlong(doc, stack)
    return { upright: stack, ladder: ladderOf(sheets.map((sheet) => sheet.px), own), heights: sheets.map((sheet) => sheet.height), own }
  }

  const leavePress = (p: PointerSample): void => {
    const stack = stackFor(nodeId, p)
    fromAbove = stack === 'from above'
    if (stack === null || stack === 'from above') {
      phase = 'move'
      return
    }
    lean = leanFrom(stack)
    phase = 'open'
  }

  /** The hand lets go of these shapes: each goes to where the document has it from where it is drawn. */
  const letGo = (ids: readonly ID[], way: 'travel' | 'spring' | 'plain'): void => {
    // A spring goes back to the shape's own rung, which is the press: so long is its flight.
    const swing = lean && pullNow ? swingOf(drawnAt(lean, pullNow)) : 1
    pullNow = null
    letGoOfShapes(ids, byItself(way), wallClock(), swing)
    invalidate()
  }

  /** The lean is over, whichever way the choice went: the shape goes back onto its sheet with no wobble. */
  const straighten = (): void => {
    if (!leaning) return
    leaning = false
    letGo([nodeId], 'plain')
  }

  /**
   * While the choice is open the shape in hand leans with a pointer that goes the way a carry would be chosen,
   * and its handles stand down, as in a carry: they are drawn at its place in the document.
   */
  const leanWith = ({ upright, ladder, heights, own }: Lean, p: PointerSample): void => {
    if (!runsUp(dx(p), dy(p), true)) return straighten()
    pullNow = { ...pullAt(ladder, along(upright.up, dx(p), dy(p)), own), rung: own, ahead: null }
    holdShapes(new Map([[nodeId, heldAt(heights, ladder, own, pullNow)]]), leaning ? null : byItself('plain'))
    if (!leaning) useUI.getState().setGesture('move')
    leaning = true
    invalidate()
  }

  /** The choice, made once: up or down the screen is a carry, any other way the move gesture's drag. */
  const choose = (p: PointerSample): void => {
    if (p.mods.shift && travelled(press, p) < CARRY_CHOOSE_PX) return
    hold = p.mods.shift && lean && runsUp(dx(p), dy(p), true) ? holdFrom(p, lean) : null
    phase = hold ? 'carry' : 'move'
    if (hold) useUI.getState().setGesture('move')
    else straighten()
  }

  const holdFrom = (p: PointerSample, from: Lean): Hold => {
    // Asked once, at the choice: the selection, and what goes with a selected zone unless Mod is held.
    const ids = takenAlong(useUI.getState().selection.nodeIds, !p.mods.mod)
    return { ...from, ids, rung: from.own, soloed: isSoloed(), plans: new Map() }
  }

  const planAt = (carried: Hold, rung: number): SendPlan | null => {
    if (!carried.plans.has(rung)) carried.plans.set(rung, planSend(getDoc(), carried.ids, rung - carried.own, [nodeId], carried.soloed, sheetsFitOwnShapes()))
    return carried.plans.get(rung) ?? null
  }

  /**
   * The pointer moved: the layer that holds the shapes gives with it, and where the pointer means another layer
   * that one holds them from now on (they fly to it, and the store says the new plan). No store is written
   * within one held layer.
   */
  const follow = (carried: Hold, p: PointerSample): void => {
    const travel = along(carried.upright.up, dx(p), dy(p))
    const rung = rungAt(carried.ladder, travel, carried.rung)
    const jumps = rung !== carried.rung || !useLayerCarry.getState().carry
    carried.rung = rung
    const plan = planAt(carried, rung)
    const from = pullNow ? drawnAt(carried, pullNow) : 0
    const pull = pullAt(carried.ladder, travel, rung)
    pullNow = { ...pull, rung, ahead: pull.pastEnd ? null : planAt(carried, rung + pull.toward) }
    const held = plan && heldBy(getDoc(), carried, plan, pullNow)
    if (held) holdShapes(held, jumps ? byItself('spring') : null, wallClock(), swingOf(drawnAt(carried, pullNow) - from))
    if (jumps) useLayerCarry.setState({ carry: plan && held && { nodeId, plan, wordsAt: carried.upright.place, carried: [...held.keys()] } })
    invalidate()
  }

  const land = (carried: Hold, p: PointerSample): void => {
    follow(carried, p)
    const steps = carried.rung - carried.own
    // Before the send: its act then finds every shape on its way from where it is drawn, and goes on from there.
    letGo(carried.ids, steps !== 0 ? 'travel' : 'spring')
    useLayerCarry.setState({ carry: null })
    if (steps !== 0) sendShapes(carried.ids, steps, [nodeId])
  }

  /** Escape, or a lost window: the marks go and the shapes spring back onto their layers. */
  const putBack = (carried: Hold): void => {
    letGo(carried.ids, 'spring')
    useLayerCarry.setState({ carry: null })
  }

  const tellFromAbove = (p: PointerSample): void => {
    if (travelled(press, p) < CARRY_CHOOSE_PX) return
    fromAbove = false
    if (!runsUp(dx(p), dy(p), true) || useLayerCarry.getState().toldFromAbove) return
    useLayerCarry.setState({ toldFromAbove: true })
    toast(fromAboveSays())
  }

  return {
    get pointerId() {
      return move.pointerId
    },
    get ownsCamera() {
      return phase === 'open' || phase === 'carry' || move.ownsCamera
    },
    get dragging() {
      return phase === 'open' || phase === 'carry' || move.dragging
    },
    get pending() {
      return move.pending
    },

    move(p) {
      if (phase === 'press' && travelled(press, p) >= dragThreshold(press.pointerType)) leavePress(p)
      if (phase === 'open') choose(p)
      if (phase === 'open') return lean ? leanWith(lean, p) : undefined
      if (hold) return follow(hold, p)
      move.move(p)
      if (fromAbove) tellFromAbove(p)
    },

    modifiers(p) {
      if (hold) return
      // Shift let go before the pointer has said which it is: a drag of the move gesture after all.
      if (phase === 'open') {
        if (p.mods.shift) return
        straighten()
        phase = 'move'
        move.move(p)
      }
      move.modifiers?.(p)
    },

    release(p) {
      if (hold) {
        land(hold, p)
        return 'done'
      }
      // The button let go before the pointer has said which it is: a short drag of the move gesture.
      if (phase === 'open') {
        straighten()
        phase = 'move'
        move.move(p)
      }
      return move.release(p)
    },

    cancel() {
      if (hold) return putBack(hold)
      straighten()
      move.cancel()
    },

    interrupt() {
      if (hold) return putBack(hold)
      straighten()
      move.interrupt()
    },

    press: move.press ? (id, p) => move.press?.(id, p) : undefined,
  }
}
