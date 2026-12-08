import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, WebGLRenderer } from 'three'
import { stagePicture, stationLook, useRun } from '../../factory'
import type { Callout } from '../../factory'
import { runHidden } from '../../factory/stage'
import { footprintCorners, nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, Color, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isEdgeShown, isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import type { FlowFade } from '../flow/flowFade'
import { layerPacketFade } from '../flow/layerFade'
import { drawnRoutes } from '../handles/carried'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { captionBlock, footprintSouth } from '../nodes/labelLayout'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { badgeRise, ITEM_SIZE, tileHalfOnScreen } from './itemBuffers'
import { itemPlace } from './itemPlaces'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import type { Plate } from './plate'
import { CALLOUT_APART, CALLOUT_TAIL, placeCallouts, PLATES_MOST, platesInOrder, seenInFrame } from './plateLayout'
import type { Box, CalloutAsk, Tail } from './plateLayout'
import { paintCallout, paintLeader } from './platePaint'
import type { CalloutSize } from './platePaint'
import { setTextBoxes, stageBars, textBoxesOf } from './stageText'

/**
 * Callouts (docs/design/ai-factory-core.md, 5.3; docs/design/ai-factory-spec.md, 6.4): small plates pinned to
 * a shape, a connector or a piece of work, with a title, one or two lines and a tone. They face the camera,
 * keep one size on screen, keep out of each other's way and stay inside the frame. Drawn in the scene, so an
 * exported picture or video has them.
 *
 * Five at the most, in their order: the name tag on a piece of work, then the open view's as it gave them,
 * then the others; one whose pin is not seen in the frame (the camera looks elsewhere) is not drawn and takes
 * none of the five places. They keep off the caption and the legend plate, which never give way, and off the
 * bars and cards of the interface that float on the stage, under which they could not be read; one that finds
 * no free place in the frame is left out, but never one of the first two. Nothing is printed on a layer that
 * is a ghost or not revealed.
 *
 * Where each plate goes depends on where its pin is seen, so the plates are laid out as the frame is drawn,
 * from the camera it is drawn with (`onBeforeRender` of the first plate): an export frames the picture its own
 * way after every `useFrame` has run (a picture fitted to the diagram zooms and shifts the projection), and
 * plates laid out for the stage's view would stand on the wrong shapes and on each other there.
 */

/** Drawn over the work and what shapes show, under the caption. */
const CALLOUT_ORDER = 80
/** The line from a plate that stands away from its pin: under every plate, so it crosses none of their words. */
const LEADER_ORDER = 79
const LEADER_WIDTH = 1.5
/**
 * How many plates are made ready for a frame. Which pins are seen in the frame is known only as it is drawn,
 * with the camera of that drawing (a picture has its own framing), and what joins the scene then is not in
 * that frame: so more are ready than are drawn, and the first five whose pin is in the frame are.
 */
const PLATES_READY = PLATES_MOST * 3
/** A callout says its piece in one or two lines under its title. */
const CALLOUT_LINES = 2
/** Room kept above a shape for the work on it, in pixels of the stage at least, and above one that has none. */
const WORK_ROOM = 14
const BARE_ROOM = 4
/** Room kept under a shape for the line it wears there (its badge), in pixels of the stage. */
const LINE_ROOM = 24
/** A line drawn under the middle of a shape that begins this near its name, above or under, is the shape's own. */
const LINE_NEAR = 8
const LINE_FAR = 48

interface Shown {
  plate: Plate
  /** The line that leads to its pin when it cannot stand beside it; drawn as nothing otherwise. */
  leader: Plate
  tail: Tail
  tailAt: number
  /** The plate's size without its tail, as last painted. */
  size: CalloutSize
  /** What it shows in the frame in hand; null while it is not on the stage. */
  callout: Callout | null
  /** The point of the diagram it hangs from. */
  at: Vector3
}

const point = new Vector3()
const anchor = new Vector3()

/** Where a point of the stage's content is seen, in pixels of the stage from its top left corner; null behind the camera. */
function seenAt(world: Vector3, root: Group, camera: Camera, width: number, height: number): { x: number; y: number } | null {
  point.copy(world).applyMatrix4(root.matrixWorld).project(camera)
  if (!(point.z > -1 && point.z < 1)) return null
  return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height }
}

/** What a callout is pinned to: the point its plate hangs from, and the box on the stage it must stand beside. */
function pinOf(callout: Callout, doc: ArchDocument, root: Group, camera: Camera, width: number, height: number, out: Vector3): Box | null {
  const at = callout.at
  if ('node' in at) {
    const node = doc.nodes[at.node]
    if (!node || !isLayerVisible(doc, node.layerId) || !isNodeShown(node.id)) return null
    const top = nodeStandingTopY(doc, node)
    const base = nodeBaseY(doc, node)
    out.set(node.position.x, top, node.position.z)
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const corner of footprintCorners(node)) {
      for (const y of [base, top]) {
        const seen = seenAt(anchor.set(corner.x, y, corner.z), root, camera, width, height)
        if (!seen) return null
        minX = Math.min(minX, seen.x)
        maxX = Math.max(maxX, seen.x)
        minY = Math.min(minY, seen.y)
        maxY = Math.max(maxY, seen.y)
      }
    }
    // Above the shape there may be the work on it: the plate stands clear of that too, by as much as it takes
    // there and no more (half the shape's height on screen is a long way in the 3D view).
    const look = stationLook(node.id)
    const e = camera.projectionMatrix.elements
    const depth = e[11] === -1 ? Math.max(1, -anchor.copy(out).applyMatrix4(root.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z) : 1
    const unit = (e[5] * height * 0.5) / depth
    const plan = (camera as { isOrthographicCamera?: boolean }).isOrthographicCamera === true && camera.matrixWorld.elements[9] > 0.999
    let room = BARE_ROOM
    if (look.now && (look.now.working > 0 || look.now.inside > 0)) room = Math.max(WORK_ROOM, (badgeRise(node, look.now, plan) - (plan ? 4 : 0)) * unit)
    // Under the shape, for a plate that hangs there: its name where it lies there, and the line it wears under that.
    const name = captionBlock(node)
    if (name) {
      const south = footprintSouth(node) + name.gap
      for (const dx of [-name.width / 2, name.width / 2]) {
        for (const dz of [south, south + name.depth]) {
          const o = rotateLocal(node, dx, dz)
          const seen = seenAt(anchor.set(node.position.x + o.x, base, node.position.z + o.z), root, camera, width, height)
          if (!seen) continue
          minX = Math.min(minX, seen.x)
          maxX = Math.max(maxX, seen.x)
          maxY = Math.max(maxY, seen.y)
        }
      }
    }
    let under = 0
    if (look.badge) {
      under = LINE_ROOM
      // Where the line was really drawn in the last frame says it exactly: a chip with a bar is taller than the
      // numbers line, and in a turned view the line hangs under the lower end of the name as it is seen. Not in
      // a picture, whose own framing the last frame of the stage says nothing of.
      const middle = (minX + maxX) / 2
      for (const line of useUI.getState().exporting ? [] : textBoxesOf('badges')) {
        if (line.x <= middle && line.x + line.width >= middle && line.y >= maxY - LINE_NEAR && line.y <= maxY + LINE_FAR) under = Math.max(under, line.y + line.height - maxY)
      }
    }
    return { x: minX, y: minY - room, width: maxX - minX, height: maxY - minY + room + under }
  }
  if ('edge' in at) {
    const edge = doc.edges[at.edge]
    const from = edge ? doc.nodes[edge.source.nodeId] : undefined
    const to = edge ? doc.nodes[edge.target.nodeId] : undefined
    if (!edge || !from || !to || !isLayerVisible(doc, from.layerId) || !isLayerVisible(doc, to.layerId) || !isEdgeShown(edge)) return null
    let route
    try {
      route = drawnRoutes(doc).get(edge.id)
    } catch {
      route = undefined
    }
    if (!route) return null
    const middle = route.pointAt(0.5)
    out.set(middle.x, middle.y, middle.z)
    const seen = seenAt(out, root, camera, width, height)
    return seen ? { x: seen.x - 5, y: seen.y - 5, width: 10, height: 10 } : null
  }
  if (!itemPlace(at.item, out)) return null
  const seen = seenAt(out, root, camera, width, height)
  if (!seen) return null
  // As large as the tile is drawn there (never under its floor nor over its ceiling on screen), and a little more.
  const e = camera.projectionMatrix.elements
  const depth = e[11] === -1 ? Math.max(1, -anchor.copy(out).applyMatrix4(root.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z) : 1
  const half = tileHalfOnScreen(ITEM_SIZE / 2, (e[5] * height * 0.5) / depth) + 3
  return { x: seen.x - half, y: seen.y - half, width: half * 2, height: half * 2 }
}

const fade: FlowFade = { strength: 1, scale: 1 }

/**
 * True when something may be printed on a layer: it is neither a ghost under a camera that dived through it
 * nor waiting to be revealed (§4.9), and work on it is drawn at all (`layerPacketFade`: none on a layer that
 * is out of focus).
 */
function layerPrints(layerId: ID): boolean {
  if (layerPresence(layerId) < GHOST_THRESHOLD) return false
  layerPacketFade(layerId, fade)
  return fade.strength > 0
}

/** The layer a piece of work is on in the picture of this frame: its shape's, or that of the nearer end of its connector. */
function layerOfWork(item: number, doc: ArchDocument): ID | null {
  const picture = stagePicture()
  if (!picture) return null
  for (const resting of picture.resting) {
    if (resting.item === item) return doc.nodes[resting.nodeId]?.layerId ?? null
  }
  for (const moving of picture.moving) {
    if (moving.item !== item) continue
    const edge = doc.edges[moving.edgeId]
    const end = edge ? (moving.t < 0.5 ? edge.source.nodeId : edge.target.nodeId) : undefined
    return (end !== undefined ? doc.nodes[end]?.layerId : undefined) ?? null
  }
  return null
}

/**
 * True when what a callout is pinned to is on the stage: its shape, its connector or its piece of work, on a
 * layer that is shown and that prints.
 */
function onStage(callout: Callout, doc: ArchDocument): boolean {
  const at = callout.at
  if ('node' in at) {
    const node = doc.nodes[at.node]
    return !!node && isLayerVisible(doc, node.layerId) && isNodeShown(node.id) && layerPrints(node.layerId)
  }
  if ('edge' in at) {
    const edge = doc.edges[at.edge]
    const from = edge ? doc.nodes[edge.source.nodeId] : undefined
    const to = edge ? doc.nodes[edge.target.nodeId] : undefined
    return (
      !!edge && !!from && !!to && isLayerVisible(doc, from.layerId) && isLayerVisible(doc, to.layerId) && isEdgeShown(edge) && layerPrints(from.layerId) && layerPrints(to.layerId)
    )
  }
  if (!itemPlace(at.item, anchor)) return false
  const layer = layerOfWork(at.item, doc)
  return layer === null || layerPrints(layer)
}

/**
 * One plate for each callout of each owner: two owners may use one id (`setCallouts(owner, …)` replaces the
 * callouts of one owner, so an id is its owner's). `nth`: which of the callouts of that owner and id it is.
 */
function plateKey(callout: Callout & { owner?: string }, seen: Map<string, number>): string {
  const name = `${callout.owner ?? ''}\u0000${callout.id}`
  const nth = seen.get(name) ?? 0
  seen.set(name, nth + 1)
  return `${name}\u0000${nth}`
}

/**
 * True when the floating toolbar of the selection stands where a callout would go: above the shape or the
 * connector it is pinned to, when that is what is selected. The plate goes under its pin then. Not in an
 * export: there is no toolbar in a picture.
 */
function toolbarAbove(callout: Callout): boolean {
  const ui = useUI.getState()
  if (ui.exporting) return false
  const at = callout.at
  if ('node' in at) return ui.selection.nodeIds.includes(at.node)
  if ('edge' in at) return ui.selection.edgeIds.includes(at.edge)
  return false
}

/** True when the bars and cards of the interface float on the stage: not in a picture, for an audience or with the interface hidden. */
function interfaceShown(): boolean {
  const ui = useUI.getState()
  return ui.showUI && !ui.exporting && !ui.presenting
}

/** The bars and cards on the stage are looked at this often while plates are drawn. */
const BARS_EVERY = 250

export function Callouts() {
  const group = useRef<Group>(null)
  const shownRef = useRef<Map<string, Shown>>(null)
  useEffect(
    () => () => {
      for (const { plate, leader } of shownRef.current?.values() ?? []) {
        plate.dispose()
        leader.dispose()
      }
      shownRef.current = null
      setTextBoxes('plates', [])
    },
    [],
  )

  // The callouts come from the store, which asks for no frame by itself; their order follows the open view.
  const callouts = useRun((s) => s.callouts)
  const view = useUI((s) => s.factoryView)
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      for (const { plate, leader } of shownRef.current?.values() ?? []) {
        plate.forget()
        leader.forget()
      }
      invalidate()
    }
    again()
    void loadPlateFonts().then(again)
    return () => {
      mounted = false
    }
  }, [callouts, view, graphics])

  const some = callouts.length > 0
  useEffect(() => {
    if (!some) return
    // A bar or a card that comes, goes or grows on the stage draws no frame of the scene: looked for here, and
    // `stageBars` asks for the frame in which the plates are laid out again.
    const timer = window.setInterval(() => {
      if (interfaceShown()) stageBars()
    }, BARS_EVERY)
    return () => window.clearInterval(timer)
  }, [some])

  /** The plates of the frame in hand, in the order their callouts were asked for, and what they are painted with. */
  const inHand = useRef<{ plates: Shown[]; background: Color; resolution: number; laidOutFor: number }>({ plates: [], background: '#000000', resolution: 1, laidOutFor: -1 })

  const paint = (entry: Shown, callout: Callout): void => {
    const { background, resolution } = inHand.current
    entry.size = paintCallout(entry.plate, { title: callout.title, text: callout.text, tone: callout.tone ?? 'plain', tail: entry.tail, tailAt: entry.tailAt, background, resolution, lines: CALLOUT_LINES })
  }

  /**
   * Puts every plate of the frame in hand where it belongs, once for each time the scene is drawn: called as
   * the first of them is about to be drawn, with the camera of that very drawing.
   */
  const layOut = (renderer: WebGLRenderer, camera: Camera): void => {
    const hand = inHand.current
    const drawing = renderer.info.render.frame
    const root = group.current
    if (hand.laidOutFor === drawing || !root) return
    hand.laidOutFor = drawing
    const { doc } = useDoc.getState()
    const { width, height } = stageFrame
    const frame = { width, height }
    const pins: Array<{ entry: Shown; ask: CalloutAsk; seen: { x: number; y: number } }> = []
    for (const entry of hand.plates) {
      const callout = entry.callout
      if (!callout) continue
      // The first five, in their order, whose pin this camera sees in its frame.
      const avoid = pins.length < PLATES_MOST ? pinOf(callout, doc, root, camera, width, height, entry.at) : null
      // (Nor one whose pin a layer's solid sheet hides from this camera: the plate goes with what it is pinned to.)
      const seen = avoid && seenInFrame(avoid, frame) && !pointUnderFloor(camera, entry.at.x, entry.at.y, entry.at.z) ? seenAt(entry.at, root, camera, width, height) : null
      // Behind this camera, wholly outside its frame or past the five: it is in the list of things to draw by
      // now, so it is drawn as nothing.
      setPlate(entry.plate, { opacity: avoid && seen ? 1 : 0 })
      setPlate(entry.leader, { opacity: 0 })
      if (avoid && seen) pins.push({ entry, ask: { avoid, width: entry.size.width, height: entry.size.height, under: toolbarAbove(callout) }, seen })
    }
    // The caption and the legend plate never give way: no plate goes on them, nor on the mark of a breakpoint
    // (scene/breakpoints). Nor under a bar or a card of the interface that floats on the stage, where it could
    // not be read.
    const places = placeCallouts(
      pins.map((pin) => pin.ask),
      CALLOUT_APART,
      frame,
      [...textBoxesOf('caption'), ...textBoxesOf('legend'), ...textBoxesOf('breaks'), ...textBoxesOf('here'), ...(interfaceShown() ? stageBars() : [])],
    )
    const boxes: Box[] = []
    pins.forEach((pin, index) => {
      const { entry, ask, seen } = pin
      const place = places[index]
      if (place.out) {
        // No free place in the frame: left out of this frame.
        setPlate(entry.plate, { opacity: 0 })
        return
      }
      boxes.push({ x: place.x, y: place.y, width: ask.width, height: ask.height })
      if (entry.callout && (place.tail !== entry.tail || Math.abs(place.tailAt - entry.tailAt) > 0.002)) {
        // Its tail is somewhere else now: painted again, the same size.
        entry.tail = place.tail
        entry.tailAt = place.tailAt
        paint(entry, entry.callout)
      }
      const uniforms = entry.plate.uniforms
      uniforms.anchor.value.copy(entry.at)
      uniforms.align.value.set(0.5, 0.5)
      // From where the pin is seen to the middle of the plate; the quad has room for a tail on every side.
      uniforms.shiftPixels.value.set(place.x + ask.width / 2 - seen.x, seen.y - (place.y + ask.height / 2))
      const gap = place.leader ?? 0
      if (gap < 2) return
      // Sent away from its pin: a line from the tip of its tail straight to what it is pinned to.
      const lead = entry.leader.uniforms
      const { avoid } = ask
      lead.anchor.value.copy(entry.at)
      if (place.tail === 'down' || place.tail === 'up') {
        // Upright: its upper end is the tip of a tail that points down, or the lower edge of the pin.
        const top = place.tail === 'down' ? place.y + ask.height + CALLOUT_TAIL - 1 : avoid.y + avoid.height
        lead.align.value.set(0.5, 1)
        lead.size.value.set(LEADER_WIDTH, gap + 1)
        lead.shiftPixels.value.set(place.x + ask.width * place.tailAt - seen.x, seen.y - top)
      } else {
        // Lying: its left end is the right edge of the pin, or the tip of a tail that points right.
        const left = place.tail === 'left' ? avoid.x + avoid.width : place.x + ask.width + CALLOUT_TAIL - 1
        lead.align.value.set(0, 0.5)
        lead.size.value.set(gap + 1, LEADER_WIDTH)
        lead.shiftPixels.value.set(left - seen.x, seen.y - (place.y + ask.height * place.tailAt))
      }
      setPlate(entry.leader, { opacity: 0.85 })
    })
    setTextBoxes('plates', boxes)
  }

  // After the work has been written for the frame (priority -1): a callout pinned to a piece of it needs its place.
  useFrame(() => {
    const root = group.current
    if (!root) return
    const { callouts: wanted, run } = useRun.getState()
    const ui = useUI.getState()
    const shown = (shownRef.current ??= new Map<string, Shown>())
    const hand = inHand.current
    hand.plates.length = 0
    for (const entry of shown.values()) {
      entry.plate.hide()
      entry.leader.hide()
      entry.callout = null
    }
    const drop = (entry: Shown): void => {
      root.remove(entry.plate.mesh, entry.leader.mesh)
      entry.plate.dispose()
      entry.leader.dispose()
    }
    // With no run on the stage a callout pinned to a shape or a connector is drawn all the same (Build pins one
    // to a finding before anything has run). A picture that is taken without the run (`hideRun`) is another
    // thing: it is without the run's callouts too, with a run on the stage or with none. So is a run with no
    // picture of it (a record that cannot be read at this moment draws nothing).
    if (runHidden() || (run && !stagePicture()) || wanted.length === 0 || ui.diagramTransition !== null) {
      // Plates of callouts that are gone go with them.
      if (wanted.length === 0 && shown.size > 0) {
        for (const entry of shown.values()) drop(entry)
        shown.clear()
      }
      setTextBoxes('plates', [])
      return
    }
    const { doc } = useDoc.getState()
    hand.background = doc.settings.background
    hand.resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    // In their order, those whose pin is on the stage: the first five of them that are seen in the frame are
    // drawn (`layOut`).
    const keys = new Map<string, number>()
    const asked = new Set<string>()
    for (const callout of platesInOrder(wanted, ui.factoryView)) {
      const key = plateKey(callout, keys)
      asked.add(key)
      if (hand.plates.length >= PLATES_READY || !onStage(callout, doc)) continue
      let entry = shown.get(key)
      if (!entry) {
        const plate = createPlate({ order: CALLOUT_ORDER, depthTest: false })
        const leader = createPlate({ order: LEADER_ORDER, depthTest: false })
        entry = { plate, leader, tail: 'down', tailAt: 0.5, size: { width: 0, height: 0 }, callout: null, at: new Vector3() }
        // Laid out as the scene is drawn, whichever of them is drawn first. The line is there from the start,
        // drawn as nothing until it is needed: what joins the scene while a frame is drawn is not in that frame.
        plate.mesh.onBeforeRender = leader.mesh.onBeforeRender = (renderer, _scene, camera) => layOut(renderer, camera)
        shown.set(key, entry)
        root.add(leader.mesh, plate.mesh)
      }
      entry.callout = callout
      paint(entry, callout)
      paintLeader(entry.leader, hand.background)
      // Nowhere until it is laid out for the frame that is drawn.
      setPlate(entry.plate, { opacity: 0 })
      setPlate(entry.leader, { opacity: 0 })
      entry.plate.show()
      entry.leader.show()
      hand.plates.push(entry)
    }
    // Plates of callouts that are no longer asked for.
    if (shown.size > asked.size) {
      for (const [key, entry] of shown) {
        if (asked.has(key)) continue
        drop(entry)
        shown.delete(key)
      }
    }
    if (hand.plates.length === 0) setTextBoxes('plates', [])
  })

  return <group ref={group} />
}
