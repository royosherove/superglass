import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { Camera, Group, WebGLRenderer } from 'three'
import { connectorLook, stageTies } from '../../factory'
import type { WaitSign } from '../../factory'
import { runHidden } from '../../factory/stage'
import type { WaitCard } from '../../factory/waits'
import { getRoutes } from '../../geometry/routing'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { backgroundOf } from '../../model/backgroundOf'
import { nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { tieLegs } from '../edges/run'
import type { TieLeg } from '../edges/run'
import type { FlowFade } from '../flow/flowFade'
import { layerPacketFade } from '../flow/layerFade'
import { drawnRoutes } from '../handles/carried'
import { interaction } from '../interaction'
import { isOnStage, stageOrigin } from '../interaction/stage'
import { useVisuals } from '../interaction/visuals'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { linesOfNothingChosen } from '../names'
import { diagramAsDrawn } from '../stage/drawn'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { arrivalsOf, doorOf } from './itemBuffers'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import type { Plate } from './plate'
import { paintCallout } from './platePaint'
import type { Box } from './plateLayout'
import { textBoxesOf } from './stageText'
import { paintRing, paintSign, paintSignText, SIGN_TEXT_HEIGHT, signPlateSide } from './waitPaint'
import {
  BEAT_EASE_MS,
  BEAT_GROWS,
  beatNow,
  CARD_DWELL,
  CARD_ROWS,
  CARD_TITLE_ROWS,
  cardWanted,
  drawnBounds,
  easedLook,
  frameChange,
  legsSeen,
  pressIsSigns,
  restLook,
  SAME_FRAME,
  sameCard,
  signFace,
  signOffTies,
  signReach,
  signsApart,
  signsToDraw,
  signStands,
  signTextBox,
  signTexts,
  STILL,
  textSide,
  tiesAwaited,
  waitSpot,
  waitSpotOn,
  whichBeats,
} from './waitRules'
import type { BeatLook, CardAt, SignAsk, SignFace, SignPart, SignTextAsk, TieLegAt } from './waitRules'
import { notePointedSign, noteSignPlaces, noteSignsLeftOut, noteSignsShown, noteWaitCardBox, signPartAt, waitSource } from './waitSource'
import type { SignPlace } from './waitSource'

/**
 * The signs of what work waits for (docs/design/ai-factory-toc.md, T2.2 to T2.7; docs/design/
 * ai-factory-spec.md, 6.3 and 6.4): at a shape where work stands still for something elsewhere a small round
 * sign, "waits"; at the shape where that wait ends a filled one, "holds work up"; and the card of the wait that
 * is pointed at. The runtime says what each shape wears (`StationLook.wait`) and what a card says (`waitCard`),
 * read through `waitSource()`; this draws every sign it is given and decides only what the scene alone knows:
 * where a sign is seen, that it never covers more than half of its shape, that no two overlap, where its text
 * stands by it, and which give way past twenty-four.
 *
 * A sign is a plate fixed in pixels, as the triangle at a shape's corner is: one size on screen at every zoom,
 * facing the camera, drawn over everything. It stands at the shape's south corner on the side away from the
 * way in (`waitSpot`), half on the shape, and is laid out from the camera of the very frame that is drawn, as
 * the lines under the shapes are: an export frames its picture its own way after every `useFrame` has run.
 *
 * A sign and its words stand off every leg of every tie that is drawn, and off the mark at a tie's end.
 * Where the ties run is said by the module that draws them and is read from
 * nothing else (`tieLegs()`): where a tie runs by a sign's own corner the sign takes its shape's
 * other south corner, where one runs by both the nearest place beside them that is clear, and its words the
 * first of their places that no tie runs under. The legs are said in the frame of the stage's camera; for a
 * picture that is framed its own way they are read through that change of frame. A tie says its legs from the
 * drawing after the one it is first handed over in: a sign that comes in that same drawing is drawn from the
 * next, where it stays (`tiesAwaited`). And of the places that are clear of the ties, a sign's words take the
 * one that covers least of another shape's picture: they are read as their own shape's.
 *
 * One of them beats. Its size and its ring's are numbers the graphics card reads: a beat paints nothing. While
 * the scenario plays the beat is the runtime's (`WaitSign.beat`, by the clock a video records). At rest it
 * plays three beats by the wall clock from the moment the runtime names (`restBeatsFrom`), asking for its own
 * frames meanwhile, and then stands at its fullest with one still ring, which is what every picture shows.
 * Where the playback stops or starts in the middle of a beat the sign goes from the look it had to the look it
 * gets over a fifth of a second of the wall clock (`easedLook`), never in one frame; a capture has no wall
 * clock between its frames and draws each as the runtime has it.
 *
 * The card of a wait shows for the shape or the connector the pointer rests on, and for a sign itself: its
 * disc is drawn over everything, so on a disc the sign is what is pointed at, whatever lies under it (a piece
 * of work, a neighbour: a sign stands off a shape that is smaller than the sign); its words
 * answer where nothing under them has a card of its own. This component follows the pointer for that alone,
 * against the places the last drawing laid the signs out at. A press on a disc that is let go where it went
 * down selects the sign's shape, through the door the work of a run takes its presses by
 * (`interaction.takePress`); where the disc lies on its own shape the press is the shape's, as ever.
 *
 * The signs are part of the run's picture, as the work is: drawn while presenting and exporting, never in
 * Basic. They never decide what is lit: a sign is drawn at full strength on a shape that a lens or a view has
 * stepped back; it fades only with its layer, as work does, and goes with a shape that a solid layer's sheet
 * hides. No text gives way to a sign and a sign gives way to no text; its words stand off a plate that Story
 * lays, as the shapes' names do.
 */

/** Over the lines and the marks of the shapes; under the callouts. The ring first, so that the disc lies on it. */
const RING_ORDER = 62
const SIGN_ORDER = 63
/** The card of a wait is made as the card of a piece of work is. */
const CARD_ORDER = 95
/** Seconds between two readings of the card that shows. */
const CARD_EVERY = 0.25
/** How near the frame's edge a card may stand, and how far above what it speaks for: pixels of the stage. */
const CARD_KEEP_IN = 8
const CARD_ABOVE = 10

/* ------------------------------------------------------------------ what a shape wears */

/** What one shape wears: the plates of its sign, and where they stand. */
interface Worn {
  id: ID
  disc: Plate
  /** Made when the sign first has a text, and when it first beats. */
  text: Plate | null
  ring: Plate | null
  /** What the spot below was worked out for. */
  spotOf: NodeItem | null
  spotIn: ArchDocument | null
  /** From the shape's middle, on its layer's plane, turned with the shape: the corner the sign stands at, and which one it is. */
  corner: { x: number; z: number }
  side: 'east' | 'west'
  /** The shape's other south corner, the same way: where the sign stands when a tie runs by its own. */
  across: { x: number; z: number }
  /** The box of what is drawn of the shape, in its own frame: what the sign covers no more than half of. */
  bounds: { west: number; east: number; north: number; south: number }
  /** In the frame in hand: the corner on the shape's top, the other corner there, the shape's middle there, and the corners of its box. */
  pin: Vector3
  acrossPin: Vector3
  middle: Vector3
  box: Vector3[]
  /** In the frame in hand: what is painted, how strongly, with a text, and how it beats. */
  face: SignFace
  sign: WaitSign
  opacity: number
  texted: boolean
  beats: boolean
  beat: BeatLook
}

const fade: FlowFade = { strength: 1, scale: 1 }
const point = new Vector3()
const seen = new Vector3()
const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()
const NO_LEGS: readonly TieLegAt[] = []
const NO_SHAPES: ReadonlyArray<{ id: ID; box: Box }> = []

/** A shape with a picture of its own (no zone: that is ground under others), and the eight corners of its box in the diagram. */
interface Pictured {
  id: ID
  layerId: ID
  corners: Vector3[]
}

function noRaycast(): void {
  /* nothing to press: a sign needs no pointer test of its own, its shape is enough */
}

/** Where a point of the stage's content is seen, in pixels of the stage from its top left corner; null behind the camera. Changes `world`. */
function seenAt(world: Vector3, root: Group, camera: Camera, width: number, height: number): { x: number; y: number } | null {
  world.applyMatrix4(root.matrixWorld).project(camera)
  if (!(world.z > -1 && world.z < 1)) return null
  return { x: (world.x * 0.5 + 0.5) * width, y: (0.5 - world.y * 0.5) * height }
}

/** True for a connector that hands work on: a line stands beside one of those before any other (`arrivalsOf`). */
function isHandOff(edgeId: ID): boolean {
  return connectorLook(edgeId).role === 'flow'
}

function routesOf(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  try {
    return getRoutes(doc)
  } catch {
    // A diagram whose connectors cannot be routed: every door is in the middle of its shape's west side.
    return NO_ROUTES
  }
}

/**
 * The sign that answers a pointer at a place of the page, and the part of it, against the places the last
 * drawing laid the signs out at; null where none does: off every sign, with another tool than Select in hand,
 * during a gesture and while the camera is panned.
 */
function signAnswering(clientX: number, clientY: number): SignPart | null {
  const ui = useUI.getState()
  if (ui.tool !== 'select' || ui.gesture !== null) return null
  const { left, top } = stageOrigin()
  return signPartAt(clientX - left, clientY - top)
}

export function WaitSigns() {
  const group = useRef<Group>(null)
  const wornRef = useRef<Map<ID, Worn>>(null)
  const card = useMemo(() => {
    const plate = createPlate({ order: CARD_ORDER, depthTest: false })
    plate.mesh.name = 'wait-card'
    return plate
  }, [])
  /** What the card is wanted for, since when (wall clock, ms), whether it shows, what it says and when that was last read. */
  const pointed = useRef<{ at: CardAt | null; since: number; shows: boolean; words: WaitCard | null; read: number; timer: number }>({
    at: null,
    since: 0,
    shows: false,
    words: null,
    read: 0,
    timer: 0,
  })
  useEffect(() => {
    const state = pointed.current
    return () => {
      for (const { disc, text, ring } of wornRef.current?.values() ?? []) {
        disc.dispose()
        text?.dispose()
        ring?.dispose()
      }
      wornRef.current = null
      card.dispose()
      window.clearTimeout(state.timer)
      noteSignsShown(0, 0)
      noteSignPlaces(null)
      noteWaitCardBox(null)
      noteSignsLeftOut(null, null)
      // The card went with the stage: what was lit for it is no longer.
      if (state.shows) useUI.getState().setWaitCard(null)
      state.shows = false
    }
  }, [card])

  // What a 2D canvas holds can be emptied with the graphics context, and words painted before the label font
  // arrived used a stand-in: every plate is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      for (const { disc, text, ring } of wornRef.current?.values() ?? []) {
        disc.forget()
        text?.forget()
        ring?.forget()
      }
      card.forget()
      invalidate()
    }
    again()
    void loadPlateFonts().then(again)
    return () => {
      mounted = false
    }
  }, [graphics, card])

  // What is worn is read as the frame is drawn, not through React: whatever the runtime's answer is made from
  // asks for a frame when it changes. What only this reads asks here: the switch, what the pointer is on (the
  // card), the tool in hand and a press on the stage (no card during a gesture).
  const waits = useUI((s) => s.waits)
  const overNode = useUI((s) => s.hoveredNodeId)
  const overEdge = useUI((s) => s.hoveredEdgeId)
  const tool = useUI((s) => s.tool)
  const exporting = useUI((s) => s.exporting)
  const viewMode = useUI((s) => s.viewMode)
  const drawnDoc = useDocWithShapesOnStage()
  const pressed = useVisuals((s) => s.stagePressed)
  const onWork = useVisuals((s) => s.onWork)
  useEffect(() => {
    invalidate()
  }, [waits, overNode, overEdge, tool, exporting, viewMode, drawnDoc, pressed, onWork])

  // Where the pointer is on the page, whether it is on the stage, and the sign it is on. Nothing else says
  // that the pointer came onto a sign that stands off its shape, or left it: a frame is asked for when that
  // changes, and the frame reads it again against the places of the last drawing.
  const pointer = useRef<{ x: number; y: number; on: boolean; sign: SignPart | null }>({ x: 0, y: 0, on: false, sign: null })
  useEffect(() => {
    const at = pointer.current
    const isOn = (sign: SignPart | null): void => {
      if (sign?.id === at.sign?.id && sign?.part === at.sign?.part) return
      at.sign = sign
      // The work under a disc reads it as its own frame is written: its card is not shown there.
      notePointedSign(sign)
      invalidate()
    }
    const moved = (event: PointerEvent): void => {
      at.x = event.clientX
      at.y = event.clientY
      // A finger points at nothing before it presses.
      at.on = event.pointerType !== 'touch' && isOnStage(event.target)
      isOn(at.on ? signAnswering(event.clientX, event.clientY) : null)
    }
    const wentOut = (event: PointerEvent): void => {
      // Out of the page altogether: no move says where it went.
      if (event.relatedTarget !== null) return
      at.on = false
      isOn(null)
    }
    const pressed = (event: PointerEvent): void => {
      // A finger says where it is only as it presses. A press on a panel that floats over the stage is the panel's.
      if (!isOnStage(event.target)) return
      const on = signAnswering(event.clientX, event.clientY)
      if (!pressIsSigns(on, useUI.getState().hoveredNodeId)) return
      const { id } = on
      // Taken as the press on a piece of work is: it is no press on what lies under the disc, it moves nothing
      // and starts no marquee; let go where it went down, it selects the shape the sign speaks for.
      interaction.takePress(event, () => {
        if (diagramAsDrawn().nodes[id]) useUI.getState().select({ nodeIds: [id], edgeIds: [] })
      })
    }
    window.addEventListener('pointermove', moved, { capture: true, passive: true })
    window.addEventListener('pointerdown', pressed, { capture: true })
    document.addEventListener('pointerout', wentOut, { capture: true, passive: true })
    return () => {
      window.removeEventListener('pointermove', moved, { capture: true })
      window.removeEventListener('pointerdown', pressed, { capture: true })
      document.removeEventListener('pointerout', wentOut, { capture: true })
      at.on = false
      at.sign = null
      notePointedSign(null)
    }
  }, [])

  /** The sign that beat in the last frame and how it was drawn: where the playback stops or starts in the middle of a beat it goes on from there. */
  const beatDrawn = useRef<{ id: ID | null; playing: boolean; look: BeatLook; from: BeatLook | null; since: number }>({
    id: null,
    playing: false,
    look: STILL,
    from: null,
    since: 0,
  })

  /**
   * The signs of the frame in hand, the shapes whose sign is not drawn in it at all (a layer that is a ghost,
   * a solid sheet over the shape), the card's box and what it speaks for, and the drawing they were last laid
   * out for.
   */
  const inHand = useRef<{ worn: Worn[]; unseen: ID[]; laidOutFor: number; cardPin: Vector3 | null; cardSize: { width: number; height: number }; fresh: Set<ID>; before: Set<ID> }>({
    worn: [],
    unseen: [],
    laidOutFor: -1,
    cardPin: null,
    cardSize: { width: 0, height: 0 },
    // The signs that come with the frame in hand (worn in it and not in the frame before), and those of the frame before.
    fresh: new Set(),
    before: new Set(),
  })
  const cardPin = useRef(new Vector3())
  /** The shapes of the document that have a picture of their own, made once for a document: what a sign's words keep off. */
  const pictured = useRef<{ doc: ArchDocument | null; all: Pictured[] }>({ doc: null, all: [] })
  /**
   * The frame the ties said their legs in (they say them in their own `useFrame`, with the stage's camera as it
   * stood then), and the legs as the stage sees them, kept for as long as the ties say the same list.
   */
  const tiesIn = useRef<{ projection: number[]; width: number; height: number; said: readonly TieLeg[] | null; legs: readonly TieLegAt[] }>({
    projection: new Array<number>(16).fill(0),
    width: 1,
    height: 1,
    said: null,
    legs: NO_LEGS,
  })
  const doors = useRef<{ doc: ArchDocument | null; arrivals: ReturnType<typeof arrivalsOf>; routes: ReadonlyMap<ID, RoutedEdge> }>({
    doc: null,
    arrivals: new Map(),
    routes: NO_ROUTES,
  })

  // A triangle of no size that writes nothing: it is drawn among the solid things, which come before everything
  // see-through, so its `onBeforeRender` lays the signs out before the first plate of the drawing is drawn.
  const first = useRef<Mesh | null>(null)
  useEffect(() => {
    const root = group.current
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    const material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false })
    const mesh = new Mesh(geometry, material)
    mesh.name = 'waits:first'
    mesh.visible = false
    // Before the first thing of the shapes' lines and of their names: the signs are laid out first, and whatever
    // gives way to a sign (the feature "names" sets that order) finds it in its place in the same drawing.
    mesh.renderOrder = -2
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = noRaycast
    root?.add(mesh)
    root?.add(card.mesh)
    first.current = mesh
    return () => {
      first.current = null
      root?.remove(mesh)
      root?.remove(card.mesh)
      geometry.dispose()
      material.dispose()
    }
  }, [card])

  /**
   * The pictures of the shapes on screen in the drawing in hand, each the box round its shape as the camera
   * sees it: every shape that is drawn (its layer on show and no ghost) but a zone, which is ground under
   * others. Asked only in a drawing that has a sign's words to place.
   */
  const shapesSeen = (root: Group, camera: Camera, width: number, height: number): Array<{ id: ID; box: Box }> => {
    const doc = diagramAsDrawn()
    const kept = pictured.current
    if (kept.doc !== doc) {
      kept.doc = doc
      let count = 0
      for (const node of Object.values(doc.nodes)) {
        if (node.kind === 'zone') continue
        const entry = (kept.all[count] ??= { id: node.id, layerId: node.layerId, corners: Array.from({ length: 8 }, () => new Vector3()) })
        entry.id = node.id
        entry.layerId = node.layerId
        const top = nodeStandingTopY(doc, node)
        const base = nodeBaseY(doc, node)
        let corner = 0
        for (const y of [base, top]) {
          for (const [dx, dz] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ]) {
            const turned = rotateLocal(node, (dx * node.size.width) / 2, (dz * node.size.depth) / 2)
            entry.corners[corner++].set(node.position.x + turned.x, y, node.position.z + turned.z)
          }
        }
        count++
      }
      kept.all.length = count
    }
    const shownIds = useUI.getState().shownNodeIds
    const shown = shownIds === null ? null : new Set(shownIds)
    const layers = new Map<ID, boolean>()
    const out: Array<{ id: ID; box: Box }> = []
    for (const { id, layerId, corners } of kept.all) {
      let drawn = layers.get(layerId)
      if (drawn === undefined) {
        drawn = isLayerVisible(doc, layerId) && layerPresence(layerId) >= GHOST_THRESHOLD
        layers.set(layerId, drawn)
      }
      if (!drawn || (shown !== null && !shown.has(id))) continue
      let left = Infinity
      let top = Infinity
      let right = -Infinity
      let bottom = -Infinity
      let whole = true
      for (const at of corners) {
        const spot = seenAt(point.copy(at), root, camera, width, height)
        if (!spot) {
          whole = false
          break
        }
        left = Math.min(left, spot.x)
        right = Math.max(right, spot.x)
        top = Math.min(top, spot.y)
        bottom = Math.max(bottom, spot.y)
      }
      // One that is not seen whole, or not in the frame at all, is in nobody's way.
      if (!whole || right <= 0 || left >= width || bottom <= 0 || top >= height) continue
      out.push({ id, box: { x: left, y: top, width: right - left, height: bottom - top } })
    }
    return out
  }

  /**
   * Puts the signs of the frame in hand where they are seen, once for each time the scene is drawn, with the
   * camera of that very drawing: off its shape where it would cover more than half of it, clear of every other
   * sign, and none of the "waits" signs past twenty-four. The card is held inside the frame.
   */
  const layOut = (renderer: WebGLRenderer, camera: Camera): void => {
    const hand = inHand.current
    const drawing = renderer.info.render.frame
    const root = group.current
    if (hand.laidOutFor === drawing || !root) return
    hand.laidOutFor = drawing
    const { width, height } = stageFrame
    // Where the ties of this drawing run (said by the module that draws them, and read
    // from nothing else). On the stage they are of this very frame. A capture frames its picture its own way
    // after the ties have said their legs: it sees them through that change of frame, and where the two frames
    // cannot be told apart so, not at all.
    const ties = tiesIn.current
    const said = tieLegs()
    let legs: readonly TieLegAt[] = NO_LEGS
    if (said.length > 0) {
      const through = useUI.getState().exporting ? frameChange(ties, { projection: camera.projectionMatrix.elements, width, height }) : SAME_FRAME
      if (through?.same) {
        if (ties.said !== said) {
          ties.said = said
          ties.legs = legsSeen(said, through)
        }
        legs = ties.legs
      } else if (through) legs = legsSeen(said, through)
    }
    // A tie says where it runs from the drawing after the one it is first handed over in. A sign that comes
    // with this very frame would stand, for this one drawing, where that tie is about to be drawn, and move in
    // the next: it is drawn from the next, which is asked for. The signs that stood stay as they are; and a
    // capture draws its own frames, each as the runtime has it.
    let awaited: ReadonlySet<ID> | null = null
    if (hand.fresh.size > 0 && !useUI.getState().exporting) {
      const named: ID[] = []
      const read = waitSource()
      for (const id of Object.keys(diagramAsDrawn().edges)) if (read.tied(id)) named.push(id)
      for (const tie of stageTies()) named.push(tie.id)
      if (tiesAwaited(named, said)) {
        awaited = hand.fresh
        invalidate()
      }
    }
    const asks: SignAsk[] = []
    const placed = new Map<ID, { wearing: Worn; corner: { x: number; y: number }; from: { x: number; y: number } | null; side: 'east' | 'west' }>()
    /** The shapes whose sign is in no part of this drawing: outside its frame, and left out wherever the frame is. */
    const outside = new Set<ID>()
    const left = new Set<ID>(hand.unseen)
    for (const wearing of hand.worn) {
      // Drawn as nothing until it is known to stay.
      setPlate(wearing.disc, { opacity: 0 })
      if (wearing.text) setPlate(wearing.text, { opacity: 0 })
      if (wearing.ring) setPlate(wearing.ring, { opacity: 0 })
      if (awaited?.has(wearing.id)) continue
      point.copy(wearing.pin).applyMatrix4(root.matrixWorld)
      const depth = -seen.copy(point).applyMatrix4(camera.matrixWorldInverse).z
      const corner = seenAt(point.copy(wearing.pin), root, camera, width, height)
      if (!corner) {
        outside.add(wearing.id)
        continue
      }
      const from = seenAt(point.copy(wearing.middle), root, camera, width, height)
      // The shape's picture on screen: the box round its eight corners as they are seen.
      let box: Box | null = null
      let left = Infinity
      let top = Infinity
      let right = -Infinity
      let bottom = -Infinity
      let whole = true
      for (const at of wearing.box) {
        const spot = seenAt(point.copy(at), root, camera, width, height)
        if (!spot) {
          whole = false
          break
        }
        left = Math.min(left, spot.x)
        right = Math.max(right, spot.x)
        top = Math.min(top, spot.y)
        bottom = Math.max(bottom, spot.y)
      }
      if (whole) box = { x: left, y: top, width: right - left, height: bottom - top }
      // At its fullest: the one that beats is a fifth larger then, and must not cover more than half either.
      const reach = signReach(wearing.face) * (wearing.beats ? 1 + BEAT_GROWS : 1)
      let stands: { x: number; y: number } = signStands(corner, reach, box, from)
      let side = wearing.side
      if (legs.length > 0) {
        // Off every tie: by its own corner, else by the shape's other south corner, else beside them.
        const spots = [stands]
        const across = seenAt(point.copy(wearing.acrossPin), root, camera, width, height)
        if (across) spots.push(signStands(across, reach, box, from))
        const off = signOffTies(spots, reach, box, from, legs)
        stands = off
        if (off.spot === 1) side = side === 'east' ? 'west' : 'east'
      }
      // Out of the frame: not on screen, so it neither counts among the twenty-four nor moves another.
      if (stands.x + reach <= 0 || stands.x - reach >= width || stands.y + reach <= 0 || stands.y - reach >= height) {
        outside.add(wearing.id)
        continue
      }
      asks.push({ id: wearing.id, holds: wearing.sign.sign === 'holds', pace: wearing.sign.pace, count: wearing.sign.count, depth, x: stands.x, y: stands.y, reach, shape: box })
      placed.set(wearing.id, { wearing, corner, from, side })
    }
    const stay = signsToDraw(asks)
    const standing = asks.filter((ask) => stay.has(ask.id))
    const apart = signsApart(standing, legs)
    // Only "waits" signs give way: the count is of those, what holds work up is always there.
    noteSignsShown(standing.filter((ask) => !ask.holds).length, asks.filter((ask) => !ask.holds).length)
    // What this drawing leaves out, for the rows of work (no "+N" beside a sign that says a
    // count, and the rows' own count where that sign is not drawn). The rows of this frame were written before
    // the camera of its drawing was known: where the answer changed they are right at the next frame, which
    // is asked for here; a capture draws its own frames and asks for none.
    for (const ask of asks) if (!stay.has(ask.id)) left.add(ask.id)
    if (noteSignsLeftOut(left, outside) && !useUI.getState().exporting) invalidate()
    // Where each stands in the end, the one that keeps its place first: their texts are laid out in that order.
    const laid = standing
      .map((ask) => ({ ask, at: apart.get(ask.id) ?? { x: ask.x, y: ask.y } }))
      .sort((a, b) => Number(b.ask.pace) - Number(a.ask.pace) || Number(b.ask.holds) - Number(a.ask.holds) || b.ask.count - a.ask.count)
    const discs = laid.map(({ ask, at }) => ({ id: ask.id, x: at.x, y: at.y, reach: ask.reach }))
    const texts: SignTextAsk[] = []
    for (const { ask, at } of laid) {
      const entry = placed.get(ask.id)
      if (!entry || !entry.wearing.text || !entry.wearing.texted) continue
      const size = entry.wearing.text.uniforms.size.value
      texts.push({ id: ask.id, x: at.x, y: at.y, reach: ask.reach, width: size.x, height: size.y, first: Math.min(size.y, SIGN_TEXT_HEIGHT), side: textSide(at, entry.from, entry.side) })
    }
    // Its words stand at its own shape: of the places clear of the ties, the one that covers least of another's
    // picture. And off the plates Story lays and off the lines of the lens under the
    // shapes (under the lens Waiting "closed · holds up 1" lay over its neighbour's "1 waiting"), where the last
    // drawing laid them: one that moves asks for a frame, and the words are laid again. Not off the lines in a
    // picture, whose own framing the last drawing of the stage says nothing of. With Numbers chosen only off the
    // lines that are drawn with nothing chosen too: the numbers have the room the words leave (the names' rule,
    // `linesAfter.ts`).
    const sides = signTexts(texts, discs, legs, texts.length > 0 ? shapesSeen(root, camera, width, height) : NO_SHAPES, useUI.getState().exporting ? textBoxesOf('plates') : [...textBoxesOf('plates'), ...(linesOfNothingChosen() ?? textBoxesOf('badges')), ...textBoxesOf('breaks')])
    const places = new Map<ID, SignPlace>()
    for (const { ask, at } of laid) {
      const entry = placed.get(ask.id)
      if (!entry) continue
      const { wearing, corner } = entry
      // On whole pixels, as a mark is: the shift is from where the pin is seen to the sign's middle (y up).
      const { x, y } = at
      const shiftX = x - corner.x
      const shiftY = corner.y - y
      const side = signPlateSide(wearing.face) * wearing.beat.grows
      wearing.disc.uniforms.size.value.set(side, side)
      wearing.disc.uniforms.shiftPixels.value.set(shiftX, shiftY)
      setPlate(wearing.disc, { opacity: wearing.opacity })
      const { ring } = wearing.beat
      if (wearing.ring && ring) {
        // Outside the second rim of the one that sets the pace.
        const across = wearing.face.pixels * ring.across + (wearing.face.rim ? 6 : 0)
        wearing.ring.uniforms.size.value.set(across, across)
        wearing.ring.uniforms.shiftPixels.value.set(shiftX, shiftY)
        setPlate(wearing.ring, { opacity: wearing.opacity * ring.strength })
      }
      const place = sides.get(ask.id)
      let words: SignPlace['text'] = null
      if (wearing.text && wearing.texted && place) {
        // Its lower left corner, from where the pin is seen (y up).
        const size = wearing.text.uniforms.size.value
        words = signTextBox({ x, y, reach: ask.reach, width: size.x, height: size.y, first: Math.min(size.y, SIGN_TEXT_HEIGHT) }, place)
        wearing.text.uniforms.align.value.set(0, 0)
        wearing.text.uniforms.shiftPixels.value.set(words.x - corner.x, corner.y - (words.y + words.height))
        setPlate(wearing.text, { opacity: wearing.opacity })
      }
      places.set(ask.id, { x, y, reach: ask.reach, text: words })
    }
    noteSignPlaces(places)
    // The card: over what it speaks for, and inside the frame.
    if (hand.cardPin) {
      const at = seenAt(point.copy(hand.cardPin), root, camera, width, height)
      if (at) {
        const { width: wide, height: high } = hand.cardSize
        const x = Math.max(CARD_KEEP_IN, Math.min(width - CARD_KEEP_IN - wide, at.x - wide / 2))
        let y = at.y - CARD_ABOVE - high
        // No room above: under it.
        if (y < CARD_KEEP_IN) y = Math.min(height - CARD_KEEP_IN - high, at.y + CARD_ABOVE)
        card.uniforms.shiftPixels.value.set(Math.round(x + wide / 2) - at.x, at.y - Math.round(y + high / 2))
        setPlate(card, { opacity: 1 })
        noteWaitCardBox({ x, y, width: wide, height: high })
      }
    }
  }
  const layOutFirst = (renderer: WebGLRenderer, _scene: unknown, camera: Camera): void => layOut(renderer, camera)

  useFrame(({ camera, size }, delta) => {
    const root = group.current
    if (!root) return
    const ui = useUI.getState()
    const hand = inHand.current
    // The frame every tie says its legs in, in this same round of `useFrame`.
    const ties = tiesIn.current
    camera.projectionMatrix.toArray(ties.projection)
    ties.width = size.width
    ties.height = size.height
    hand.worn.length = 0
    hand.unseen.length = 0
    hand.cardPin = null
    const start = first.current
    if (start) {
      start.visible = false
      start.onBeforeRender = layOutFirst
    }
    const worn = (wornRef.current ??= new Map<ID, Worn>())
    for (const { disc, text, ring } of worn.values()) {
      disc.hide()
      text?.hide()
      ring?.hide()
    }
    card.hide()
    // The card stands nowhere until the drawing that shows it has laid it out.
    noteWaitCardBox(null)
    const state = pointed.current
    const doc = diagramAsDrawn()
    // What shapes that are gone wore goes with them.
    for (const [id, wearing] of worn) {
      if (doc.nodes[id]) continue
      root.remove(wearing.disc.mesh)
      if (wearing.text) root.remove(wearing.text.mesh)
      if (wearing.ring) root.remove(wearing.ring.mesh)
      wearing.disc.dispose()
      wearing.text?.dispose()
      wearing.ring?.dispose()
      worn.delete(id)
    }
    // Off is today's stage; a picture without the run has none; nothing while one diagram opens into another.
    const on = ui.waits && !runHidden() && ui.diagramTransition === null
    const read = waitSource()
    const background = backgroundOf(doc)
    const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    const wearers: Array<{ id: ID; sign: WaitSign }> = []
    if (on) {
      for (const id of Object.keys(doc.nodes)) {
        const node = doc.nodes[id]
        if (!isLayerVisible(doc, node.layerId) || !isNodeShown(id)) continue
        const sign = read.sign(id)
        if (!sign) continue
        // Nothing on a layer that is a ghost or not revealed; on the others a sign fades as work does. Nor on a
        // shape that a layer's solid sheet hides from the camera: a sign is drawn over everything. Whatever
        // work is still drawn at such a shape keeps the count of its rows (`rowsCounted`).
        if (layerPresence(node.layerId) < GHOST_THRESHOLD || nodeUnderFloor(doc, node)) {
          hand.unseen.push(id)
          continue
        }
        layerPacketFade(node.layerId, fade)
        // Never the shape's emphasis: the signs do not decide what is lit, and are not stepped back with it.
        const opacity = fade.strength
        if (opacity <= 0.01) {
          hand.unseen.push(id)
          continue
        }
        let wearing = worn.get(id)
        if (!wearing) {
          const disc = createPlate({ order: SIGN_ORDER, depthTest: false })
          disc.mesh.name = `wait:${id}`
          disc.mesh.onBeforeRender = (renderer, _scene, camera) => layOut(renderer, camera)
          root.add(disc.mesh)
          wearing = {
            id,
            disc,
            text: null,
            ring: null,
            spotOf: null,
            spotIn: null,
            corner: { x: 0, z: 0 },
            side: 'east',
            across: { x: 0, z: 0 },
            bounds: drawnBounds(node),
            pin: new Vector3(),
            acrossPin: new Vector3(),
            middle: new Vector3(),
            box: Array.from({ length: 8 }, () => new Vector3()),
            face: signFace(sign),
            sign,
            opacity: 1,
            texted: false,
            beats: false,
            beat: STILL,
          }
          worn.set(id, wearing)
        }
        if (wearing.spotOf !== node || wearing.spotIn !== doc) {
          wearing.spotOf = node
          wearing.spotIn = doc
          // The doors of this drawing: where work arrives at each shape, as the line of work reads it.
          if (doors.current.doc !== doc) doors.current = { doc, arrivals: arrivalsOf(doc, isHandOff), routes: routesOf(doc) }
          const spot = waitSpot(node, doorOf(doc, node, doors.current.arrivals.get(id) ?? [], doors.current.routes))
          wearing.corner = rotateLocal(node, spot.x, spot.z)
          wearing.side = spot.side
          const other = waitSpotOn(node, spot.side === 'east' ? 'west' : 'east')
          wearing.across = rotateLocal(node, other.x, other.z)
          wearing.bounds = drawnBounds(node)
        }
        const top = nodeStandingTopY(doc, node)
        const base = nodeBaseY(doc, node)
        wearing.pin.set(node.position.x + wearing.corner.x, top, node.position.z + wearing.corner.z)
        wearing.acrossPin.set(node.position.x + wearing.across.x, top, node.position.z + wearing.across.z)
        wearing.middle.set(node.position.x, top, node.position.z)
        const { west, east, north, south } = wearing.bounds
        let corner = 0
        for (const y of [base, top]) {
          for (const [dx, dz] of [
            [west, north],
            [east, north],
            [east, south],
            [west, south],
          ]) {
            const turned = rotateLocal(node, dx, dz)
            wearing.box[corner++].set(node.position.x + turned.x, y, node.position.z + turned.z)
          }
        }
        wearing.sign = sign
        wearing.face = signFace(sign)
        wearing.opacity = opacity
        wearing.beats = false
        wearing.beat = STILL
        paintSign(wearing.disc, { face: wearing.face, background, resolution: Math.min(4, resolution * 2) })
        const uniforms = wearing.disc.uniforms
        uniforms.anchor.value.copy(wearing.pin)
        uniforms.shiftWorld.value.set(0, 0)
        uniforms.align.value.set(0.5, 0.5)
        // One size on screen at every zoom; nowhere until it is laid out for the frame that is drawn.
        setPlate(wearing.disc, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
        wearing.disc.show()
        wearing.texted = sign.text !== null && sign.text.trim() !== ''
        if (wearing.texted && sign.text !== null) {
          let plate = wearing.text
          if (!plate) {
            plate = wearing.text = createPlate({ order: SIGN_ORDER, depthTest: false })
            plate.mesh.name = `wait-text:${id}`
            root.add(plate.mesh)
          }
          paintSignText(plate, { text: sign.text, tone: sign.never ? 'bad' : sign.tone, background, resolution })
          plate.uniforms.anchor.value.copy(wearing.pin)
          plate.uniforms.shiftWorld.value.set(0, 0)
          setPlate(plate, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
          plate.show()
        }
        hand.worn.push(wearing)
        wearers.push({ id, sign })
      }
    }
    // The signs that come with this frame: worn in it, and not in the frame before.
    hand.fresh.clear()
    for (const { id } of hand.worn) if (!hand.before.has(id)) hand.fresh.add(id)
    hand.before.clear()
    for (const { id } of hand.worn) hand.before.add(id)
    // The one that beats: by the runtime's clock while the scenario plays, three times by the wall clock at
    // rest, and at its fullest after that and in every capture.
    const beating = whichBeats(wearers)
    const wearing = beating === null ? undefined : worn.get(beating)
    const now = performance.now()
    const before = beatDrawn.current
    if (wearing) {
      const rest = ui.exporting ? null : restLook(now, read.restFrom())
      const playing = wearing.sign.beat < 1
      let look = beatNow(wearing.sign.beat, rest)
      // The playback stopped or started in the middle of a beat: from the look it had to the look it gets by
      // the wall clock, not in one frame. Not for a sign that only now became the one that beats. And never in
      // a capture, whose frames have no time between them: it is drawn as the runtime has it and leaves no
      // trace here, so the stage goes on afterwards from what it last showed.
      if (!ui.exporting) {
        if (before.id !== wearing.id) before.from = null
        else if (before.playing !== playing) {
          before.from = before.look
          before.since = now
        }
        if (before.from) {
          const way = (now - before.since) / BEAT_EASE_MS
          if (way >= 1) before.from = null
          else {
            look = easedLook(before.from, look, way)
            // Nothing else draws the frames of it on a stage at rest.
            invalidate()
          }
        }
        before.id = wearing.id
        before.playing = playing
        before.look = look
      }
      wearing.beats = true
      wearing.beat = look
      if (wearing.beat.ring) {
        let plate = wearing.ring
        if (!plate) {
          plate = wearing.ring = createPlate({ order: RING_ORDER, depthTest: false })
          plate.mesh.name = `wait-ring:${wearing.id}`
          root.add(plate.mesh)
        }
        paintRing(plate, { never: wearing.face.never, background, resolution: Math.min(4, resolution * 2) })
        plate.uniforms.anchor.value.copy(wearing.pin)
        plate.uniforms.shiftWorld.value.set(0, 0)
        plate.uniforms.align.value.set(0.5, 0.5)
        setPlate(plate, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
        plate.show()
      }
      // The beats at rest are this component's own: nothing else draws a frame for them.
      if (rest !== null) invalidate()
    } else if (!ui.exporting) {
      before.id = null
      before.from = null
    }
    if (hand.worn.length === 0) {
      noteSignsShown(0, 0)
      noteSignPlaces(null)
      // No sign is laid out, so nothing is said by a drawing: what is not drawn at all is said here.
      if (noteSignsLeftOut(new Set(hand.unseen), null) && !ui.exporting) invalidate()
    }

    // The card of the wait that is pointed at: once the pointer has rested there, and never during a gesture.
    const visuals = useVisuals.getState()
    // The sign the pointer is on, where the stage is the pointer's as it is for a hover: its disc answers
    // before whatever lies under it, its words where nothing under them has a card. Read against the places
    // the last drawing laid the signs out at.
    const aim = pointer.current
    const onSign = on && aim.on && hand.worn.length > 0 ? signAnswering(aim.x, aim.y) : null
    aim.sign = onSign
    notePointedSign(onSign)
    const wanted = on
      ? cardWanted({
          hoveredNodeId: ui.hoveredNodeId,
          hoveredEdgeId: ui.hoveredEdgeId,
          tool: ui.tool,
          exporting: ui.exporting,
          busy: visuals.stagePressed || visuals.marquee !== null || visuals.connection !== null,
          onWork: visuals.onWork,
          onSign: onSign?.id ?? null,
          onDisc: onSign?.part === 'disc' ? onSign.id : null,
          // Only what carries a sign or a tie has a card: a pointer that crosses the rest of the drawing asks nothing.
          has: (at) => ('node' in at ? !!read.sign(at.node) : read.tied(at.edge)),
        })
      : null
    if (!sameCard(wanted, state.at)) {
      state.at = wanted
      state.since = now
      state.words = null
      state.read = 0
      window.clearTimeout(state.timer)
      // Nothing else draws a frame when the dwell is over.
      if (wanted) state.timer = window.setTimeout(invalidate, CARD_DWELL * 1000 + 16)
    }
    let shows = false
    if (wanted && now - state.since >= CARD_DWELL * 1000) {
      state.read -= delta
      // Read again a few times a second of the frames that are drawn anyway: a card asks for none of its own, so
      // a stage at rest stays at rest under it.
      if (state.read <= 0) {
        state.read = CARD_EVERY
        state.words = read.card(wanted)
      }
      const words = state.words
      const pin = words ? cardSpot(doc, wanted, cardPin.current) : null
      if (words && pin) {
        const size = paintCallout(card, {
          title: words.title,
          text: words.lines.join('\n'),
          tone: 'plain',
          tail: null,
          background,
          resolution: Math.max(1, Math.min(3, Math.ceil(stageFrame.pixelRatio.value))),
          lines: CARD_ROWS,
          titleLines: CARD_TITLE_ROWS,
        })
        card.uniforms.anchor.value.copy(pin)
        card.uniforms.align.value.set(0.5, 0.5)
        card.uniforms.shiftWorld.value.set(0, 0)
        setPlate(card, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
        card.show()
        hand.cardPin = pin
        hand.cardSize = size
        shows = true
      }
    }
    // What is lit for a wait is lit only while its card shows (T2.5): said when it shows, taken back when it goes.
    if (shows && wanted) useUI.getState().setWaitCard(wanted)
    else if (state.shows) useUI.getState().setWaitCard(null)
    // The playback has read what is lit for this frame already: it reads the card at the next one and eases from
    // there, asking for its own frames. Without this one the drawing would stay as it is until something else moved.
    if (shows !== state.shows) invalidate()
    state.shows = shows
    // Something is worn or said: it is laid out as the first thing of the drawing.
    if (start) start.visible = hand.worn.length > 0 || shows
  })

  return <group ref={group} />
}

/**
 * The point of the diagram a card stands over: the middle of the shape's north edge, on its top (its sign is at
 * a south corner, and stays in sight), or the place of the connector's label: the middle of its longest leg,
 * and where a person has moved the label along the line, there. Null when it is not in the drawing (any more).
 */
function cardSpot(doc: ArchDocument, at: CardAt, out: Vector3): Vector3 | null {
  if ('node' in at) {
    const node = doc.nodes[at.node]
    if (!node) return null
    const north = rotateLocal(node, 0, -node.size.depth / 2)
    return out.set(node.position.x + north.x, nodeStandingTopY(doc, node), node.position.z + north.z)
  }
  const route = drawnRoutes(doc).get(at.edge)
  if (!route) return null
  return out.set(route.labelAt.x, route.labelAt.y, route.labelAt.z)
}
