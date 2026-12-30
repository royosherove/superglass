import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { Camera, Group, WebGLRenderer } from 'three'
import { runReader, stageScope, stationLook, useRun } from '../../factory'
import type { Badge } from '../../factory'
import { backgroundOf } from '../../model/backgroundOf'
import { outcomeTone, TONE_COLORS } from '../../model/factory'
import type { Tone } from '../../model/factory'
import { nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { captionFloats } from '../../model/labelFloats'
import { isLayerVisible, isNodeEditable } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { FactoryLens } from '../../store/uiStore'
import { invalidate } from '../bridge'
import type { FlowFade } from '../flow/flowFade'
import { layerPacketFade } from '../flow/layerFade'
import { DOT_SIDES } from '../interaction/dots'
import { placeDot } from '../interaction/view/dotPlacement'
import { useVisuals } from '../interaction/visuals'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { lineOverShape, lineWaits, readableNameBox } from '../names'
import { useLowView } from '../nodes/labelView'
import { nameStep } from '../nodes/nameStep'
import { diagramAsDrawn } from '../stage/drawn'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import { useGraphicsEpoch } from '../stageSurface'
import { isNumbersLine, LINE_RIM, paintBadge, paintMark } from './badgePaint'
import type { BarPart } from './badgePaint'
import { badgeBox, badgeClears, badgeSpot, badgesToDraw, clearOfDots, DOT_REACH, keptApart, liesOn, markBox, markSpot, pinUnder } from './badgeRules'
import type { BadgeAsk } from './badgeRules'
import { stageFrame } from './frame'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import type { Plate } from './plate'
import type { Box } from './plateLayout'
import { captionIsBare, setTextBoxes, stageBars, textBoxes } from './stageText'

/**
 * What a shape shows (docs/design/ai-factory-spec.md, 6.1 to 6.4): the line of its numbers or the badge of
 * the lens in use under it, and a mark at its north-east corner when something is wrong there. The runtime's
 * `stationLook(id)` says what to print (`badge`) and whether to mark (`mark`), with a run on the stage and
 * without one; this draws every one it is given and hides none by a rule of its own, but for what only the
 * scene knows: the layer a shape is on, how many lines a stage can carry and which of two that would lie on
 * each other gives way (`badgesToDraw`).
 *
 * A line hangs under its shape, and under its name where the name lies there: never on the work, which stands
 * on the shape's north edge. "Under" is as the shape is seen: with the camera on the far side of a shape, or a
 * shape turned half round, the line stands under whatever of the shape and its name is lowest on screen, and
 * never on them. It is one size on screen at every zoom, its words 11 pixels high, and it stands on whole
 * pixels, as a mark does: words between two pixels are soft. While its shape shows its connection dots (it is
 * pointed at, or the only one selected: the very moments Build shows its line) the line hangs clear of them.
 *
 * Lines and marks are drawn over everything, as every other text of the run is: a connector or a shape that
 * stands nearer the camera never strikes through words that are there to be read.
 *
 * Where each is seen depends on the camera, so the lines are laid out as the frame is drawn, with the camera
 * of that very drawing: an export frames its picture its own way after every `useFrame` has run. They are laid
 * out before anything see-through is drawn (`onBeforeRender` of a mesh of no size that is drawn among the solid
 * things), so that the tags on connectors, which give way to the lines, are laid out after them in the same
 * drawing: a picture exported in one frame has no second drawing to put a tag right in.
 */

/** Drawn after the work and before the callouts. */
const BADGE_ORDER = 60
/** The marks, over the lines. */
const MARK_ORDER = 61

const fade: FlowFade = { strength: 1, scale: 1 }

const TONE_ORDER: Record<Tone, number> = { good: 0, plain: 1, warn: 2, bad: 3 }

const NO_BOXES: readonly Box[] = Object.freeze([])

/** The diagram on the stage as the run names it: '' while the run is of the open diagram alone. */
function pictureScope(): string {
  return useRun.getState().alone ? '' : stageScope()
}

/**
 * The stretches of a badge's bar, for the two lenses whose bar is more than one stretch: where the time went
 * (the wait hatched, then the work) and how visits ended (one stretch for each outcome, in its tone's colour).
 * Read from the record, for a badge that does not bring its stretches itself (see `givenParts`).
 */
function barParts(overlay: FactoryLens, nodeId: ID, badge: Badge): BarPart[] | null {
  if (overlay !== 'time' && overlay !== 'outcomes') return null
  const reader = runReader()
  if (!reader) return null
  const scope = pictureScope()
  const stationId = scope ? `${scope}/${nodeId}` : nodeId
  const { time, followCase } = useRun.getState()
  try {
    if (overlay === 'outcomes') {
      const outcomes = Object.entries(reader.station(stationId, time).outcomes).filter((entry) => entry[1] > 0)
      const all = outcomes.reduce((sum, entry) => sum + entry[1], 0)
      if (all <= 0) return null
      return outcomes
        .map(([name, count]) => ({ tone: outcomeTone(name), share: count / all }))
        .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
        .map((part) => ({ share: part.share, color: TONE_COLORS[part.tone], hatched: false }))
    }
    let waited = 0
    let worked = 0
    if (followCase !== null) {
      for (const span of reader.caseOf(followCase).spans) {
        if (span.kind === 'move' || span.at !== stationId || span.start >= time) continue
        const seconds = Math.min(span.end, time) - span.start
        if (span.kind === 'work') worked += seconds
        else waited += seconds
      }
    } else {
      const totals = reader.station(stationId, time)
      waited = totals.waited
      worked = totals.worked
    }
    const all = waited + worked
    const filled = Math.max(0, Math.min(1, badge.fill ?? 0))
    if (all <= 0) return null
    return [
      { share: (filled * waited) / all, color: null, hatched: true },
      { share: (filled * worked) / all, color: null, hatched: false },
    ]
  } catch {
    // A record the reader cannot read at this moment: the bar is one stretch, as far as it is filled.
    return null
  }
}

/**
 * The stretches of its bar that a badge brings itself (`Badge.parts`: a share, a tone, and whether it is
 * hatched), in their order and each in its tone's colour. A plain stretch of any bar but the outcomes' takes
 * the colour of the badge's words: plain is a colour among outcomes, and no colour at all for time. Null when
 * the badge brings none.
 */
function givenParts(overlay: FactoryLens, badge: Badge): BarPart[] | null {
  const given = (badge as { parts?: unknown }).parts
  if (!Array.isArray(given) || given.length === 0) return null
  const parts: BarPart[] = []
  for (const part of given as Array<{ share?: unknown; tone?: unknown; hatched?: unknown }>) {
    if (typeof part?.share !== 'number' || !Number.isFinite(part.share)) continue
    const tone: Tone = typeof part.tone === 'string' && part.tone in TONE_COLORS ? (part.tone as Tone) : 'plain'
    parts.push({ share: part.share, color: tone === 'plain' && overlay !== 'outcomes' ? null : TONE_COLORS[tone], hatched: part.hatched === true })
  }
  return parts.length > 0 ? parts : null
}

/** What one shape wears: the plate of its line or badge, the plate of its mark, and where they hang. */
interface Worn {
  id: ID
  /** Made when the shape first has something to print, and when it is first marked. */
  badge: Plate | null
  mark: Plate | null
  /** What the bar's stretches were last worked out for, and what they came to. */
  partsFor: string
  parts: BarPart[] | null
  /** What the two spots below were worked out for: the shape as it was, and whether its name lay under it. */
  spotsOf: NodeItem | null
  nameLay: boolean
  /** From the shape's middle, on its layer's plane, turned with the shape: where the line hangs, where the mark stands. */
  under: { x: number; z: number }
  corner: { x: number; z: number }
  /** From where the line hangs to each point it stands under: the corners of the shape and of its name, turned with the shape. */
  clears: Array<{ x: number; z: number }>
  /** In the frame in hand: the points its line and its mark are pinned to, in the stage's content. */
  linePin: Vector3
  markPin: Vector3
  /** In the frame in hand: has a line, has a mark, how strongly they are drawn, and whether the line never gives way. */
  lined: boolean
  marked: boolean
  opacity: number
  kept: boolean
  /** In the frame in hand: the empty rim round its words, by which two lines of numbers may meet; 0 for a chip. */
  rim: number
  /** In the frame in hand: the shape shows its connection dots, and its line hangs clear of them. */
  dotted: boolean
  /** In the frame in hand: the chip of a diagram inside lies in the shape's north-east corner, and the mark stands just outside it. */
  outside: boolean
}

const point = new Vector3()
const seen = new Vector3()
const dot = new Vector3()

function noRaycast(): void {
  /* nothing to press: it is not even seen */
}

/** Where a point of the stage's content is seen, in pixels of the stage from its top left corner; null behind the camera. Changes `world`. */
function seenAt(world: Vector3, root: Group, camera: Camera, width: number, height: number): { x: number; y: number } | null {
  world.applyMatrix4(root.matrixWorld).project(camera)
  if (!(world.z > -1 && world.z < 1)) return null
  return { x: (world.x * 0.5 + 0.5) * width, y: (0.5 - world.y * 0.5) * height }
}

/**
 * The points a shape's line stands under (`badgeClears`), from where the line hangs
 * (`Worn.under`). `step`: the shape's name lies this far south of where it rests.
 */
function clearsFrom(node: NodeItem, nameLies: boolean, under: { x: number; z: number }, step = 0): Array<{ x: number; z: number }> {
  return badgeClears(node, nameLies, step).map((clear) => ({ x: clear.x - under.x, z: clear.z - under.z }))
}

/**
 * The points a line stands under in the drawing in hand: `Worn.clears`, but for a shape whose name has stepped
 * out of the way of the ring the shape wears while it is lit in front of a room (`nameStep`). Its line hangs
 * under the name where it is, not where it rests: the name of what a slide is about is not printed over.
 */
function clearsNow(entry: Worn): Array<{ x: number; z: number }> {
  const step = nameStep(entry.id)
  return step > 0 && entry.spotsOf ? clearsFrom(entry.spotsOf, entry.nameLay, entry.under, step) : entry.clears
}

export function StationBadges() {
  const group = useRef<Group>(null)
  const wornRef = useRef<Map<ID, Worn>>(null)
  useEffect(
    () => () => {
      for (const { badge, mark } of wornRef.current?.values() ?? []) {
        badge?.dispose()
        mark?.dispose()
      }
      wornRef.current = null
      // Nothing of the lines is on the stage any more: what gave way to them need not.
      setTextBoxes('badges', NO_BOXES)
    },
    [],
  )

  // What a 2D canvas holds can be emptied with the graphics context, and words painted before the label font
  // arrived used a stand-in: every plate is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      for (const { badge, mark } of wornRef.current?.values() ?? []) {
        badge?.forget()
        mark?.forget()
      }
      invalidate()
    }
    again()
    void loadPlateFonts().then(again)
    return () => {
      mounted = false
    }
  }, [graphics])

  // A name that lies under its shape stands up over it when the camera is near level: the line then hangs
  // from the shape itself. A change of that moves the lines, so it asks for a frame.
  const low = useLowView()
  const lowView = useRef(low)
  useEffect(() => {
    lowView.current = low
    invalidate()
  }, [low])
  const lastDoc = useRef<ArchDocument | null>(null)

  // What is printed and marked is read as the frame is drawn, not through React, and with no run on the stage
  // nothing else moves: whatever the runtime's answer is made from asks for a frame when it changes. That is the
  // document, what advice has to say, the lens and the view, the selection and the shape under the pointer (the
  // quiet line of 6.3), Build's dock (the marks of what is worth fixing), and presenting (no marks then).
  const drawnDoc = useDocWithShapesOnStage()
  const advice = useRun((s) => s.advice)
  const lens = useUI((s) => s.lens)
  const view = useUI((s) => s.factoryView)
  const selected = useUI((s) => s.selection.nodeIds)
  const pointed = useUI((s) => s.hoveredNodeId)
  const dockOpen = useUI((s) => s.dock.build.open)
  const presenting = useUI((s) => s.presenting)
  const viewMode = useUI((s) => s.viewMode)
  useEffect(() => {
    invalidate()
  }, [drawnDoc, advice, lens, view, selected, pointed, dockOpen, presenting, viewMode])

  // The line of a shape that shows its connection dots hangs clear of them: the shape the pointer is on or near
  // (the interaction module's answer) and the tool in hand move lines too.
  const dotHost = useVisuals((s) => s.dotHostId)
  const tool = useUI((s) => s.tool)
  useEffect(() => {
    invalidate()
    // The selection's own toolbar lands a moment after the selection changes, and may go under the shape: one
    // more frame then, so that a line that would lie under it is laid out again.
    const later = window.setTimeout(invalidate, 400)
    return () => window.clearTimeout(later)
  }, [dotHost, tool, selected])

  /** The shapes that wear something in the frame in hand, and the drawing they were last laid out for. */
  const inHand = useRef<{ worn: Worn[]; laidOutFor: number }>({ worn: [], laidOutFor: -1 })

  // A triangle of no size that writes nothing: it is drawn among the solid things, which come before everything
  // see-through, so its `onBeforeRender` lays the lines out before the first plate of the drawing is drawn.
  const first = useRef<Mesh | null>(null)
  useEffect(() => {
    const root = group.current
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    const material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false })
    const mesh = new Mesh(geometry, material)
    mesh.name = 'badges:first'
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = noRaycast
    root?.add(mesh)
    first.current = mesh
    return () => {
      first.current = null
      root?.remove(mesh)
      geometry.dispose()
      material.dispose()
    }
  }, [])

  /**
   * Puts the lines and the marks of the frame in hand where they belong and decides which lines give way, once
   * for each time the scene is drawn: called before the first plate of the drawing is drawn, with the camera
   * of that very drawing. Where the lines stand goes to `setTextBoxes`, for what gives way to them.
   */
  const layOut = (renderer: WebGLRenderer, camera: Camera): void => {
    const hand = inHand.current
    const drawing = renderer.info.render.frame
    const root = group.current
    if (hand.laidOutFor === drawing || !root) return
    hand.laidOutFor = drawing
    const { width, height } = stageFrame
    const doc = diagramAsDrawn()
    const lines: Array<{ ask: BadgeAsk; plate: Plate; opacity: number; spot: { x: number; y: number } }> = []
    for (const entry of hand.worn) {
      if (entry.marked && entry.mark) {
        const mark = entry.mark.uniforms
        const corner = seenAt(point.copy(entry.markPin), root, camera, width, height)
        // On the corner as it is seen, on whole pixels: the shift is from the corner to the plate's middle (y up).
        if (corner) {
          const box = markBox(corner, mark.size.value.x, entry.outside)
          mark.shiftPixels.value.set(box.x + box.width / 2 - corner.x, corner.y - (box.y + box.height / 2))
        }
      }
      const plate = entry.badge
      if (!entry.lined || !plate) continue
      // Drawn as nothing until it is known to stay: it is in the list of things to draw by now.
      setPlate(plate, { opacity: 0 })
      // With a choice of "Shapes show" on the names stand first and the lines have the room they leave: a line with none waits (the names' rule, `placeLines`). The line of a shape in a person's hand never waits: the names never say it of one.
      if (lineWaits(entry.id)) continue
      point.copy(entry.linePin).applyMatrix4(root.matrixWorld)
      const depth = -seen.copy(point).applyMatrix4(camera.matrixWorldInverse).z
      point.project(camera)
      if (!(point.z > -1 && point.z < 1)) continue
      const spot = { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height }
      // Under every corner of its shape and of its name as they are seen, not only under the spot it hangs from.
      const { linePin } = entry
      const clears = clearsNow(entry).map((clear) => seenAt(point.set(linePin.x + clear.x, linePin.y, linePin.z + clear.z), root, camera, width, height))
      // And under the shape's readable name where that stands under the shape in this drawing: picture, name, line.
      const named = readableNameBox(entry.id)
      if (named) clears.push({ x: named.x, y: named.y + named.height }, { x: named.x + named.width, y: named.y + named.height })
      const pin = pinUnder(spot, clears)
      const size = plate.uniforms.size.value
      // Over its shape where the names say so: with a choice of "Shapes show" on, a line with no room under its shape's name hangs over the shape where that place is free (the names' rule, `linesAfter.ts`).
      let box = lineOverShape(entry.id) ?? badgeBox(pin, { width: size.x, height: size.y })
      // And clear of its shape's connection dots while they are up, where the interaction module puts them for this camera.
      const dotted = entry.dotted ? doc.nodes[entry.id] : undefined
      if (dotted) {
        const dots = DOT_SIDES.map((side) => {
          placeDot(doc, dotted, side, camera, stageFrame, dot)
          return seenAt(dot, root, camera, width, height)
        })
        const under = clearOfDots(box, dots)
        if (under !== box) {
          // Under the dot, unless a bar of the interface stands there (the selection's own toolbar, gone under
          // the shape for want of room above it): then beside the dot, where it can be read.
          const bars = captionIsBare(useUI.getState()) ? NO_BOXES : stageBars()
          const beside = bars.some((bar) => liesOn(under, bar)) ? clearOfDots(box, dots, DOT_REACH, true) : under
          box = bars.some((bar) => liesOn(beside, bar)) ? under : beside
        }
      }
      // Out of the frame: not on screen, so it neither counts among the sixty nor makes another give way.
      if (box.x >= width || box.x + box.width <= 0 || box.y >= height || box.y + box.height <= 0) continue
      lines.push({ ask: { id: entry.id, box, depth, kept: entry.kept, rim: entry.rim }, plate, opacity: entry.opacity, spot })
    }
    const asks = lines.map((line) => line.ask)
    // Kept lines never give way: where one would cover words of another, the farther hangs under the nearer.
    const lower = keptApart(asks)
    for (const ask of asks) ask.box = lower.get(ask.id) ?? ask.box
    const stay = badgesToDraw(asks, textBoxes('badges'))
    const drawn: Box[] = []
    for (const { ask, plate, opacity, spot } of lines) {
      if (!stay.has(ask.id)) continue
      // From where the pin is seen to the middle of the plate's top (y up): the box is on whole pixels.
      plate.uniforms.shiftPixels.value.set(ask.box.x + ask.box.width / 2 - spot.x, spot.y - ask.box.y)
      setPlate(plate, { opacity })
      drawn.push(ask.box)
    }
    setTextBoxes('badges', drawn)
  }
  const layOutFirst = (renderer: WebGLRenderer, _scene: unknown, camera: Camera): void => layOut(renderer, camera)

  useFrame(() => {
    const root = group.current
    if (!root) return
    const ui = useUI.getState()
    const hand = inHand.current
    hand.worn.length = 0
    const start = first.current
    if (start) {
      start.visible = false
      start.onBeforeRender = layOutFirst
    }
    const worn = (wornRef.current ??= new Map<ID, Worn>())
    for (const { badge, mark } of worn.values()) {
      badge?.hide()
      mark?.hide()
    }
    if (ui.diagramTransition !== null) {
      setTextBoxes('badges', NO_BOXES)
      return
    }
    const doc = diagramAsDrawn()
    if (lastDoc.current !== doc) {
      lastDoc.current = doc
      // What shapes that are gone wore goes with them.
      for (const [id, { badge, mark }] of worn) {
        if (doc.nodes[id]) continue
        if (badge) root.remove(badge.mesh)
        if (mark) root.remove(mark.mesh)
        badge?.dispose()
        mark?.dispose()
        worn.delete(id)
      }
    }
    const overlay = ui.lens[ui.factoryView]
    const background = backgroundOf(doc)
    const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    const in3d = ui.viewMode === '3d'
    const { followCase } = useRun.getState()
    const chosen = ui.selection.nodeIds
    // The shapes that show their connection dots (`ConnectionDots.tsx`): the one the pointer is on or near and
    // the only one selected, while the Select tool is in hand.
    const dotsUp = ui.tool === 'select'
    const dotsAt = dotsUp ? useVisuals.getState().dotHostId : null
    const dotsOnly = dotsUp && chosen.length === 1 ? chosen[0] : null
    let othersBack = false
    for (const id of Object.keys(doc.nodes)) {
      const node = doc.nodes[id]
      if (!isLayerVisible(doc, node.layerId) || !isNodeShown(id)) continue
      const look = stationLook(id)
      if (look.emphasis < 0.999) othersBack = true
      const badge = look.badge
      const mark = look.mark
      if (!badge && !mark) continue
      // Nothing is printed on a layer that is a ghost or not revealed; on the others a line fades as work does.
      // Nor on a shape that a layer's solid sheet hides from the camera: these plates are drawn over everything.
      if (layerPresence(node.layerId) < GHOST_THRESHOLD || nodeUnderFloor(doc, node)) continue
      layerPacketFade(node.layerId, fade)
      const opacity = fade.strength * look.emphasis
      if (opacity <= 0.01) continue
      let wearing = worn.get(id)
      if (!wearing) {
        wearing = {
          id,
          badge: null,
          mark: null,
          partsFor: '',
          parts: null,
          spotsOf: null,
          nameLay: true,
          under: { x: 0, z: 0 },
          corner: { x: 0, z: 0 },
          clears: [],
          linePin: new Vector3(),
          markPin: new Vector3(),
          lined: false,
          marked: false,
          opacity: 1,
          kept: false,
          rim: 0,
          dotted: false,
          outside: false,
        }
        worn.set(id, wearing)
      }
      // The rule of `NodeLabel`: a name under its shape lies there unless the view is low or the shape says otherwise.
      const nameLies = !(in3d && (lowView.current || captionFloats(node)))
      if (wearing.spotsOf !== node || wearing.nameLay !== nameLies) {
        wearing.spotsOf = node
        wearing.nameLay = nameLies
        const corner = markSpot(node)
        wearing.under = badgeSpot(node, nameLies)
        wearing.corner = rotateLocal(node, corner.x, corner.z)
        wearing.clears = clearsFrom(node, nameLies, wearing.under)
      }
      wearing.opacity = opacity
      wearing.lined = false
      wearing.marked = false
      // Lit while others are stepped back, selected, or pointed at: decided once every shape has been asked.
      wearing.kept = chosen.includes(id) || ui.hoveredNodeId === id || look.emphasis >= 0.999
      wearing.dotted = (id === dotsAt || id === dotsOnly) && isNodeEditable(doc, node)
      wearing.outside = !!node.explodesTo
      if (badge) {
        let plate = wearing.badge
        if (!plate) {
          plate = wearing.badge = createPlate({ order: BADGE_ORDER, depthTest: false })
          plate.mesh.name = `badge:${id}`
          plate.mesh.onBeforeRender = (renderer, _scene, camera) => layOut(renderer, camera)
          root.add(plate.mesh)
        }
        // The stretches of the bar: the badge's own when it brings them, else worked out from the record, and
        // then only when what the badge says has changed.
        let parts = givenParts(overlay, badge)
        if (!parts) {
          const partsFor = `${overlay}|${badge.text}|${badge.fill}|${followCase}`
          if (wearing.partsFor !== partsFor) {
            wearing.partsFor = partsFor
            wearing.parts = barParts(overlay, id, badge)
          }
          parts = wearing.parts
        }
        paintBadge(plate, { overlay, text: badge.text, tone: badge.tone, fill: badge.fill, parts, background, set: badge.set === true, resolution })
        wearing.rim = isNumbersLine(overlay) ? LINE_RIM : 0
        // Under the shape, and under its name where the name lies there: on the plane of its layer.
        wearing.linePin.set(node.position.x + wearing.under.x, nodeBaseY(doc, node), node.position.z + wearing.under.z)
        const uniforms = plate.uniforms
        uniforms.anchor.value.copy(wearing.linePin)
        uniforms.shiftWorld.value.set(0, 0)
        uniforms.shiftPixels.value.set(0, 0)
        uniforms.align.value.set(0.5, 1)
        // One size on screen at every zoom; nowhere until it is laid out for the frame that is drawn.
        setPlate(plate, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
        plate.show()
        wearing.lined = true
      }
      if (mark) {
        let plate = wearing.mark
        if (!plate) {
          plate = wearing.mark = createPlate({ order: MARK_ORDER, depthTest: false })
          plate.mesh.name = `mark:${id}`
          plate.mesh.onBeforeRender = (renderer, _scene, camera) => layOut(renderer, camera)
          root.add(plate.mesh)
        }
        paintMark(plate, { tone: mark, background, resolution })
        // At the shape's north-east corner, on its top.
        wearing.markPin.set(node.position.x + wearing.corner.x, nodeStandingTopY(doc, node), node.position.z + wearing.corner.z)
        const uniforms = plate.uniforms
        uniforms.anchor.value.copy(wearing.markPin)
        uniforms.shiftWorld.value.set(0, 0)
        uniforms.shiftPixels.value.set(0, 0)
        uniforms.align.value.set(0.5, 0.5)
        setPlate(plate, { inWorld: 0, minPixels: 0, maxGrowth: 1, opacity })
        plate.show()
        wearing.marked = true
      }
      hand.worn.push(wearing)
    }
    let lines = 0
    for (const wearing of hand.worn) {
      // A shape that is lit is kept only while something else is stepped back: with everything lit, none is.
      if (!othersBack) wearing.kept = chosen.includes(wearing.id) || ui.hoveredNodeId === wearing.id
      if (wearing.lined) lines++
    }
    // No line to be drawn: say here that none stands on the stage.
    if (lines === 0) setTextBoxes('badges', NO_BOXES)
    // Something is worn: it is laid out as the first thing of the drawing.
    if (start) start.visible = hand.worn.length > 0
  })

  return <group ref={group} />
}
