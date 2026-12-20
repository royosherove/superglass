import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { applyBurst } from '../../commands/burst'
import { BAND_STRAIGHT, BAND_STRAIGHT_IN_HAND, bendSaid } from '../../commands/defs/sankeyWords'
import { routeEdge } from '../../geometry/routing'
import { THIN_ROOM, bandBetween, bandBowHeld } from '../../geometry/sankeyBand'
import { SANKEY_LIMITS, isBandBow, readSankeys } from '../../model/sankey'
import { SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import type { SankeyStyle } from '../../model/sankeyStyle'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { beforeGesture, getDoc, useDoc } from '../../store/docStore'
import { isLayerInert, isShapeAtHand } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { bridge, worldToScreen } from '../bridge'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { beginHandleDrag } from './drag'
import { letGoOfBandDot, useHandleState } from './handleStore'
import { GIVE_BACK_PX, MID_SIZE, MIN_LEG_FOR_BEND, PLANE_BLIND_SINE, PRIORITY, WAYPOINT_SIZE } from './metrics'
import { heldAt, pixelScale, planePoint } from './pointer'
import { cursorForScreenDirection, screenLength, sightLine } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { resolveHandleTargets } from './targets'
import type { HandleContext } from './targets'

/**
 * The bend of a band of a Sankey under a hand: the round dot at the middle of a picked band, how far the band
 * bends each way, and the bend that a hand may have. A bend is how far the middle of the band is pulled across
 * the flow, in units of the page: above nought toward +z.
 *
 * The dot is pulled across the flow on the level plane at its own height (`startBandBowDrag`): the band bends
 * under the hand in whole units as far as it keeps its width, and a plate beside the dot says how far. Let go
 * after a pull, the dot is in hand (`bandDotInHand` of handleStore.ts): the arrow keys move the bend
 * (`bendBandInHand`) and Delete straightens the band (`straightenBandInHand`) until `watchBandDotInHand` lets
 * it go.
 */

/** The family, and the id, of the dot at the middle of a picked band (handleStore.ts). */
export const BAND_BOW = 'bandBow'

/** What keeps a bend short of the one asked: past it the band would not keep its width, or the file takes no larger bend. */
export type BowStop = 'width' | 'file'

/** The bend that a hand may have for an asked one: null where the band is straight and its connector says no bend. */
export interface BowInHand {
  bow: number | null
  stopped: BowStop | null
}

export interface BandBowByHand {
  /** The two ends of the band: the middles of its slots. */
  from: Vec3
  to: Vec3
  /** Where the dot stands: on the middle line of the band as it is drawn, halfway along its run. */
  at: Vec3
  /** The bend that is drawn: nought on a band that is drawn straight. */
  drawn: number
  /** How far the band bends toward -z and keeps its width, in whole units: nought or less. */
  least: number
  /** How far it bends toward +z and keeps its width, in whole units: nought or more. */
  most: number
  /** For a bend that is asked: the one a hand may have. */
  hand?: BowInHand
}

/** The course of the bands of the Sankey that this connector is a band of, as its style is drawn. */
export function bandCourse(doc: ArchDocument, edgeId: ID): SankeyStyle['course'] {
  return sankeyStyleOf(readSankeys(doc).sankeyOf(edgeId)?.style).course
}

/** How far a band between these ends with this room across bends each way, in whole units: asked once for as long as the band lies as it lay. */
let reached: { from: Vec3; to: Vec3; room: number; least: number; most: number } | null = null

const samePlace = (one: Vec3, other: Vec3): boolean => one.x === other.x && one.y === other.y && one.z === other.z

function wholeReach(from: Vec3, to: Vec3, room: number): { least: number; most: number } {
  if (reached && reached.room === room && samePlace(reached.from, from) && samePlace(reached.to, to)) return reached
  // Toward nought, so that the whole number keeps the width; and never a nought with a sign.
  const whole = (way: 1 | -1): number => Math.trunc(bandBowHeld(from, to, room, way * SANKEY_LIMITS.frameMost)) + 0
  reached = { from, to, room, least: whole(-1), most: whole(1) }
  return reached
}

function inHand(from: Vec3, to: Vec3, room: number, asked: number, straightWithin: number): BowInHand {
  const whole = Math.round(asked)
  if (!Number.isFinite(asked) || Math.abs(asked) < Math.max(1, straightWithin) || whole === 0) return { bow: null, stopped: null }
  const held = bandBowHeld(from, to, room, whole)
  const stopped: BowStop | null = Math.abs(held) < Math.min(Math.abs(whole), SANKEY_LIMITS.frameMost) ? 'width' : Math.abs(whole) > SANKEY_LIMITS.frameMost ? 'file' : null
  const bow = Math.trunc(held)
  // A hand writes no bend that is not drawn as it is set.
  if (!isBandBow(bow) || bandBetween(from, to, room, bow).bow !== bow) return { bow: null, stopped: stopped ?? 'width' }
  return { bow, stopped }
}

/**
 * What a hand may do with the bend of a connector of a drawing, for the course of the bands of its Sankey as
 * they are drawn. Null where it wears no dot: a connector that is no band, a course that is not one curve, and
 * a band that bends less than one unit each way (too wide for its run).
 *
 * The dot stands where a bend moves the line most: halfway between the two slots along the flow, halfway
 * between their heights, and across the flow at the middle between them with the bend that is drawn. The ends,
 * the width and that bend are those of the route of the band; a band drawn as a line bends as the room of its
 * line does.
 *
 * With `asked`, also the bend that a hand may have: a whole number that the file takes and that is drawn as it
 * is set, the largest toward the one asked with which the band keeps its width. Nearer nought than one unit,
 * or than `straightWithin` units, it is straight. The largest bend is asked once for the asked one, and once
 * each way for as long as the band lies as it lay.
 */
export function bandBowByHand(doc: ArchDocument, edgeId: ID, course: SankeyStyle['course'], asked?: number, straightWithin = 1): BandBowByHand | null {
  const edge = doc.edges[edgeId]
  const route = edge && course === 'curve' && typeof edge.sankey === 'string' ? routeEdge(doc, edge) : null
  if (!route || route.reach === undefined) return null
  const [from, to] = [route.points[0], route.points[route.points.length - 1]]
  const width = route.reach * 2
  const room = width < SANKEY_PICTURE.thinBand ? THIN_ROOM : width
  const { least, most } = wholeReach(from, to, room)
  if (least === 0 && most === 0) return null
  const drawn = route.bow ?? 0
  const at = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 + drawn }
  return asked === undefined ? { from, to, at, drawn, least, most } : { from, to, at, drawn, least, most, hand: inHand(from, to, room, asked, straightWithin) }
}

/**
 * What of the stage decides whether a band that is picked alone wears its dot: what decides the handles of a
 * pick (targets.ts), and whether the stage is shown to a room.
 */
export interface BandDotStage extends Omit<HandleContext, 'selection'> {
  presenting: boolean
}

/**
 * Whether the stage draws a dot on a band that is picked alone and takes a bend: not before a room, and only
 * where the handles of the connector are drawn (targets.ts: the tool Select, a layer that is neither locked nor
 * faint, no picture being taken, no diagram on its way, no name being typed, no gesture of another module).
 */
export function bandDotStands(doc: ArchDocument, edgeId: ID, stage: BandDotStage): boolean {
  return !stage.presenting && resolveHandleTargets(doc, { ...stage, selection: { nodeIds: [], edgeIds: [edgeId] } }).kind === 'edge'
}

/**
 * The band as its dot is drawn where this connector is picked alone, and null where no dot is drawn: where the
 * stage draws none (`bandDotStands`) and on a connector that takes no bend (`bandBowByHand`). The stage asks it
 * for the dot, and the status line before it says how the dot is used. A camera may still hide the dot of a
 * band that wears one: `bandDotInSight`.
 */
export function bandWithDot(doc: ArchDocument, edgeId: ID, stage: BandDotStage): BandBowByHand | null {
  return bandDotStands(doc, edgeId, stage) ? bandBowByHand(doc, edgeId, bandCourse(doc, edgeId)) : null
}

/** What the stores hold now of what decides the dot of a band. */
export function bandDotStageNow(): BandDotStage {
  const { tool, exporting, diagramTransition, editing, gesture, viewMode, gizmo, presenting } = useUI.getState()
  const ownDrag = useHandleState.getState().pressed !== null
  return { tool, exporting, diagramTransition, editing, gesture, viewMode, gizmo, presenting, ownDrag, layerInert: isLayerInert, shown: isShapeAtHand }
}

/**
 * Whether a camera shows the dot of a band that wears one: not where the band is too short on the screen for a
 * dot between its ends, where a solid sheet hides the place of the dot, or where the level plane that the dot
 * is pulled on is seen edge-on.
 */
export function bandDotInSight(doc: ArchDocument, { at, from, to }: BandBowByHand, { camera, viewportHeight }: ViewInfo): boolean {
  return Math.abs(sightLine(camera, at).y) > PLANE_BLIND_SINE && screenLength(camera, viewportHeight, from, to) >= MIN_LEG_FOR_BEND && !pointUnderFloor(camera, at.x, at.y, at.z, doc)
}

/**
 * Whether the frame drawn last showed the dot of the picked band. The stage notes it at every frame and it
 * turns only when the dot comes into sight or leaves it: who follows it is told once, not at every step of a
 * zoom. With no dot on the stage it says that nothing is hidden.
 */
export const useBandDotInSight = create<{ seen: boolean }>(() => ({ seen: true }))

/** Notes whether this frame shows the dot of the picked band, and answers it. */
export function noteBandDotInSight(seen: boolean): boolean {
  if (useBandDotInSight.getState().seen !== seen) useBandDotInSight.setState({ seen })
  return seen
}

/**
 * Whether the dot of this connector is drawn now, were it picked alone: `bandWithDot` of what the stores hold,
 * under the camera of the stage as it stands (`bandDotInSight`). Where no stage is drawn no camera hides it.
 */
export function bandDotDrawnNow(doc: ArchDocument, edgeId: ID): boolean {
  const band = bandWithDot(doc, edgeId, bandDotStageNow())
  const root = bridge.root
  return band !== null && (root === null || bandDotInSight(doc, band, { camera: root.camera, viewportHeight: root.size.height }))
}

/**
 * Writes the bend of a connector of a draft: a number that the file takes is set, and anything else takes the
 * key away, so that a straight band says no bend at all. True where the draft was changed.
 */
export function setBandBow(draft: ArchDocument, edgeId: ID, bow: unknown): boolean {
  const edge = draft.edges[edgeId]
  if (!edge) return false
  if (isBandBow(bow)) {
    if (edge.bow === bow) return false
    edge.bow = bow
    return true
  }
  if (!Object.hasOwn(edge, 'bow')) return false
  delete edge.bow
  return true
}

/** Whether this connector says a bend, drawn or not: asked by the keys of the dot, the command, the row of the menu and the row of Look. */
export function bandSaysBend(doc: ArchDocument, edgeId: ID): boolean {
  return doc.edges[edgeId]?.bow !== undefined
}

/** Takes the bend off these connectors in one undo step: each says no bend at all. */
export function straightenBands(edgeIds: readonly ID[]): void {
  useDoc.getState().apply((draft) => {
    for (const edgeId of edgeIds) setBandBow(draft, edgeId, null)
  })
}

/** How the dot is drawn: the faint dot that says pull here on a band that is drawn straight, the solid dot of a bend point on a bent one. */
export function bandDotLook(drawn: number): { size: number; tone: 'solid' | 'ghost'; priority: number } {
  return drawn !== 0 ? { size: WAYPOINT_SIZE, tone: 'solid', priority: PRIORITY.point } : { size: MID_SIZE, tone: 'ghost', priority: PRIORITY.ghost }
}

/** The cursor of a pull across the flow from this place, as the screen shows that way now. */
export function acrossFlowCursor(at: Vec3): string {
  const [here, there] = [worldToScreen(at), worldToScreen({ ...at, z: at.z + 1 })]
  return here && there ? cursorForScreenDirection(there.x - here.x, there.y - here.y) : cursorForScreenDirection(0, 1)
}

/** What the dot in hand last heard: the band, the bend that the hand has and what stopped it. */
export interface BandBowSaid extends BowInHand {
  edgeId: ID
}

/** The dot WHILE IT IS PULLED and what it last heard; nothing while none is. Let go, it is in hand: `bandDotInHand` of handleStore.ts. */
export const useBandBowInHand = create<{ said: BandBowSaid | null }>(() => ({ said: null }))

/**
 * What the plate beside the dot says: of the dot that is pulled the bend and what stopped it; of the dot in
 * hand after a pull the bend, or that the band is straight, and what the keys do, wherever the pointer is; and
 * of the dot of a bent band under a pointer at rest the bend and what two clicks do. Null where it says nothing.
 */
export function bandPlateSays(said: BowInHand | null, restsOn: boolean, drawn: number, inHand = false): string | null {
  if (said) return said.bow === null ? BAND_STRAIGHT : bendSaid(said.bow, said.stopped ?? 'pulled')
  if (inHand) return drawn !== 0 ? bendSaid(drawn, 'inHand') : BAND_STRAIGHT_IN_HAND
  return restsOn && drawn !== 0 ? bendSaid(drawn, 'atRest') : null
}

/** The words of the plate while the dot in hand is held at a bound; null while it follows the hand and while none is in hand. */
export function bandStopSaid(said: BowInHand | null): string | null {
  return said && said.bow !== null && said.stopped !== null ? bendSaid(said.bow, said.stopped) : null
}

const sameBut = (one: object, other: object, key: string): boolean => {
  const [a, b] = [one as Record<string, unknown>, other as Record<string, unknown>]
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((name) => name === key || a[name] === b[name])
}

/** Whether two documents are one but for the bend of this connector. */
function differsByBowAlone(doc: ArchDocument, from: ArchDocument, edgeId: ID): boolean {
  const [now, then] = [doc.edges[edgeId], from.edges[edgeId]]
  return sameBut(doc, from, 'edges') && sameBut(doc.edges, from.edges, edgeId) && now !== undefined && then !== undefined && sameBut(now, then, 'bow')
}

/**
 * Pulls the dot of a picked band. At every move the travel of the pointer across the flow since the press, on
 * the level plane at the height of the dot, is added to the bend that was drawn at the press, so that the dot
 * stays under the hand; what a hand may have of it is asked once (`bandBowByHand`) and written, and the plate
 * says it. Travel along the flow does nothing, and where that plane cannot be followed the band stays as the
 * last move left it.
 *
 * Let go, it is one undo step with the band still picked and its dot in hand, whatever bend the pull left; a window that loses focus ends the pull as letting
 * go there does. Where the connector then says the bend that it said at the press it lays no step. On Escape
 * the document is the one of before. A press that does not travel changes nothing. A band that is gone
 * meanwhile, or that takes no bend as the drawing then stands, is written no more.
 *
 * `pickedUpAt` is where the dot stands: the pointer keeps its place on it. Returns true when it took the press.
 */
export function startBandBowDrag(e: ThreeEvent<PointerEvent>, edgeId: ID, pickedUpAt: Vec3): boolean {
  const before = getDoc()
  const lay = bandBowByHand(before, edgeId, bandCourse(before, edgeId))
  if (!lay) return false
  const saidBefore = before.edges[edgeId]?.bow
  const straightWithin = GIVE_BACK_PX * pixelScale(pickedUpAt)
  const { put } = heldAt(e, pickedUpAt)
  let letGo = false

  return beginHandleDrag(e, {
    handleId: BAND_BOW,
    gesture: 'resize',
    cursor: acrossFlowCursor(pickedUpAt),
    update: (input) => {
      const { x, y } = put(input)
      const hit = planePoint(x, y, pickedUpAt.y)
      if (!hit) return
      const doc = getDoc()
      const answer = bandBowByHand(doc, edgeId, bandCourse(doc, edgeId), lay.drawn + hit.z - pickedUpAt.z, straightWithin)
      if (!answer?.hand) return useBandBowInHand.setState({ said: null })
      const { bow } = answer.hand
      useBandBowInHand.setState({ said: { edgeId, ...answer.hand } })
      const edge = doc.edges[edgeId]
      if ((Object.hasOwn(edge, 'bow') ? edge.bow : null) !== bow) useDoc.getState().apply((draft) => void setBandBow(draft, edgeId, bow))
    },
    release: () => {
      letGo = true
      const doc = getDoc()
      const edge = doc.edges[edgeId]
      if (!edge || edge.bow !== saidBefore) return 'commit'
      const begun = beforeGesture()
      if (!begun || differsByBowAlone(doc, begun, edgeId)) return 'cancel'
      // Something else was written since the pull began, and stays: the step begins on the document as it stands now.
      useDoc.getState().rebaseGesture(doc)
      return 'commit'
    },
    releasesAtLostWindow: true,
    done: () => {
      useBandBowInHand.setState({ said: null })
      // After the step is closed: the watch reads a step that is laid as another hand's.
      if (letGo && getDoc().edges[edgeId]) useHandleState.setState({ bandDotInHand: edgeId })
    },
  })
}

/** While the keys of the dot in hand write: the watch keeps the dot in hand through what they write. */
let keysWrite = false

function byItsKeys<T>(write: () => T): T {
  keysWrite = true
  try {
    return write()
  } finally {
    keysWrite = false
  }
}

/**
 * Moves the bend of the band whose dot is in hand this far across the flow, from the bend that is drawn: the
 * bend that a hand may have of it (`bandBowByHand`), so that it stops where the band keeps its width and at
 * the bound of the file. A step that reaches nought or would carry the bend past it leaves the connector with
 * no bend: the next one bends the other way. Steps in quick succession are one undo step, as the nudges of a
 * shape are. The dot stays in hand. False where nothing was written: no dot in hand, no travel across the flow,
 * a bend at its bound.
 */
export function bendBandInHand(by: number): boolean {
  const edgeId = useHandleState.getState().bandDotInHand
  if (edgeId === null || by === 0) return false
  const doc = getDoc()
  const course = bandCourse(doc, edgeId)
  const drawn = bandBowByHand(doc, edgeId, course)?.drawn
  if (drawn === undefined) return false
  const asked = drawn + by
  const hand: BowInHand | undefined = drawn !== 0 && asked * drawn <= 0 ? { bow: null, stopped: null } : bandBowByHand(doc, edgeId, course, asked)?.hand
  // A bend that would not be drawn as it is set is not written, and the band stays as it is.
  if (!hand || (hand.bow === null && hand.stopped !== null)) return false
  return byItsKeys(() => applyBurst(`${BAND_BOW}:${edgeId}`, (draft) => void setBandBow(draft, edgeId, hand.bow)))
}

/** Straightens the band whose dot is in hand, in one undo step; the dot stays in hand. */
export function straightenBandInHand(): void {
  const edgeId = useHandleState.getState().bandDotInHand
  if (edgeId !== null) byItsKeys(() => straightenBands([edgeId]))
}

/**
 * Lets the dot in hand of this band go when it is no longer the one that a person pulled: another hand changes
 * the bend of the band (an agent, the two clicks, a command, a new pull), a step back or forward, a press on
 * another handle. A bend that its own keys write keeps it in hand. Returns what ends the watch and lets the dot
 * go: the dot of the band calls it when it goes (the band is picked no more, a text is typed).
 */
export function watchBandDotInHand(edgeId: ID): () => void {
  const offHandles = useHandleState.subscribe((s, prev) => {
    if (s.pressed !== null && s.pressed !== prev.pressed && s.pressed !== BAND_BOW) letGoOfBandDot()
  })
  const offDoc = useDoc.subscribe((s, prev) => {
    if (keysWrite || useHandleState.getState().bandDotInHand === null) return
    const stepped = s.future.length > prev.future.length || (s.future.length < prev.future.length && s.past.length > prev.past.length)
    if (stepped || s.doc.edges[edgeId]?.bow !== prev.doc.edges[edgeId]?.bow) letGoOfBandDot()
  })
  return () => {
    offHandles()
    offDoc()
    letGoOfBandDot()
  }
}

/**
 * Two clicks on the dot. On a band that is drawn bent they straighten it in one undo step: its connector says
 * no bend. On a band that is drawn straight they do what two clicks on the band do: the band alone is picked
 * and its amount opens in place. The stage hears nothing of the click.
 */
export function bandBowByDoubleClick(e: ThreeEvent<MouseEvent>, edgeId: ID): void {
  e.stopPropagation()
  const doc = getDoc()
  const band = bandBowByHand(doc, edgeId, bandCourse(doc, edgeId))
  if (!band) return
  if (band.drawn !== 0) return straightenBands([edgeId])
  const ui = useUI.getState()
  ui.select({ edgeIds: [edgeId] })
  ui.setEditing({ type: 'amount', id: edgeId })
}
