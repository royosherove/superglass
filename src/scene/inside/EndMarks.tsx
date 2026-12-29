import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Camera, Group, MeshBasicMaterial, Object3D } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor, mix, resolveEdgeColor } from '../../model/colors'
import { footprintBounds, nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isEdgeShown } from '../../store/selectors'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { canBeLedTo } from '../../ui/inside/ends'
import { shapeThere } from '../../ui/inside/shapeThere'
import { lineCardWanted } from '../../ui/whatIs/wanted'
import { textBoxes } from '../factory/stageText'
import { drawnRoutes } from '../handles/carried'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { BADGE_MARK, BADGE_PLATE } from '../nodes/badgeGeometry'
import { noRaycast } from '../nodes/constants'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { END_REACH_PX, endMarksOf, endOfLine, heldMarks, MARK_PX, markOnBox, markOnLine, markShows, marksUnder, NO_MARKS, placeOfMark, wordsOfMarks } from './markLayout'
import type { EndMark, MarkRoom, OnScreen, SeenMark } from './markLayout'

/**
 * The end marks of the open diagram: beside every end that says a shape inside its shape, a small plate fixed
 * in pixels with the glyph of the chip such a shape wears, in the connector's tone. Beside the end and never
 * on the line, so that it reads neither as an arrowhead nor as a bar across the line. Pointing at it, or at
 * the last pixels of the end, says where the connector leads ("Goes in at PR event, inside CI pipeline.") in
 * the canvas's own tooltip, as the chip does.
 *
 * The plate faces the camera, so it is the same 14 px in the flat view and in 3D. It stands off its own line
 * also where the line turns a few pixels before its end, and no two plates share a pixel: ends that meet their
 * shape at one point carry a plate each, and each says its own sentence. Among the texts of the stage it gives
 * way as a connector's tag does: it moves to the other side of its line, then back along the line until it is
 * clear of them (and of its shape and the other connectors of its shape), and is not drawn only where no such
 * place is clear.
 *
 * A mark is only a mark: it takes no press and stops no event (what is pointed at is worked out from where the
 * marks were last drawn), so an end is grabbed exactly as it was. A mark the pointer is on is in hand, as its
 * connector is: one that shows only while its connector is pointed at stays while the pointer goes to it. It
 * goes with its layer (hidden, a ghost under the camera, cut away, under a solid sheet) and with a connector
 * that "show only" took off the stage.
 */

/** Drawn over the lines and the shapes, as the stage's other small plates are (it asks the floor itself). */
const MARK_ORDER = 60
/** Turns a piece that lies flat, facing up, to face along +Z with its north end up. */
const UPRIGHT: [number, number, number] = [Math.PI / 2, 0, 0]
/** A muted mark (the shape said takes no part in a run) is this far toward the background. */
const MUTED = 0.6

const world = new Vector3()
const sight = new Vector3()
const stretch = new Vector3()
const point = new Vector3()
const right = new Vector3()
const up = new Vector3()

/** Screen pixels per world unit at a point of the stage, for the camera as it is. */
function pixelsAt(camera: Camera, at: Vector3, viewportHeight: number): number {
  if (camera instanceof PerspectiveCamera) {
    const distance = world.copy(at).sub(camera.position).dot(camera.getWorldDirection(sight))
    return viewportHeight / (2 * Math.max(distance, 1e-3) * Math.tan(MathUtils.degToRad(camera.fov) / 2))
  }
  return (camera as Camera & { zoom: number }).zoom
}

export function EndMarks() {
  const doc = useDoc((s) => s.doc)
  const factory = useUI((s) => s.appMode === 'factory')
  // Read again where the stage draws a shape under another name: the open diagram's, and in a phase one inside another shape.
  const onStage = useDocWithShapesOnStage()
  const phase = useUI((s) => s.phaseHolds?.phase)
  const marks = useMemo(() => endMarksOf(doc, factory, shapeThere), [doc, factory, onStage, phase])
  const canvas = useThree((s) => s.gl.domElement)
  const invalidate = useThree((s) => s.invalidate)
  // The marks' groups by key: one map for the life of the layer, filled as the marks mount.
  const [groups] = useState(() => new Map<string, Group>())
  /** Where the marks were last drawn, for pointing. */
  const seen = useRef<SeenMark[]>([])
  /** Where the pointer rests on the canvas with no button down, or null. */
  const pointer = useRef<OnScreen | null>(null)
  /**
   * The marks in hand under the pointer (`heldMarks`). A mark that shows only while its connector is pointed
   * at stands 13 px off the line, beyond the connector's own reach, and must not go as the pointer reaches it.
   */
  const held = useRef<ReadonlySet<string>>(NO_MARKS)

  useFrame(({ camera, size }) => {
    const drawn: SeenMark[] = []
    if (marks.length > 0) placeMarks(doc, marks, groups, camera, size, held.current, drawn)
    seen.current = drawn
    // The stage may have moved under a pointer that rests: what it is on is asked where the marks stand now.
    const at = pointer.current
    const now = heldMarks(held.current, at ? marksUnder(drawn, at.x, at.y) : [])
    if (now !== held.current) {
      held.current = now
      invalidate()
    }
  })

  // Pointing at a mark, or at the last pixels of its end, says where the connector leads, as the chip's hint does.
  useEffect(() => {
    let mine: string | null = null
    const clear = () => {
      if (mine !== null && canvas.title === mine) canvas.removeAttribute('title')
      mine = null
    }
    const hold = (under: readonly SeenMark[]) => {
      const now = heldMarks(held.current, under)
      if (now === held.current) return
      held.current = now
      // The stage draws only when asked: the mark that came into hand, or left it, is drawn again.
      invalidate()
    }
    const onMove = (e: PointerEvent) => {
      pointer.current = e.buttons === 0 ? { x: e.offsetX, y: e.offsetY } : null
      const under = e.buttons === 0 ? marksUnder(seen.current, e.offsetX, e.offsetY) : []
      hold(under)
      // Where the card of a connector comes, its tiles say where the ends lead (src/ui/neighbours/LineEnds.tsx): the canvas says nothing
      // beside that card. Asked only where a mark is under the pointer: with none there is no word of the canvas to keep back.
      const carded = under.length > 0 ? lineCardWanted() : null
      const words = wordsOfMarks(carded === null ? under : under.filter((mark) => mark.key !== `${carded}.source` && mark.key !== `${carded}.target`))
      if (words === mine) return
      clear()
      // Something else may be speaking through the canvas already (the chip): it keeps the word.
      if (words !== null && !canvas.title) {
        canvas.title = words
        mine = words
      }
    }
    const onLeave = () => {
      pointer.current = null
      hold([])
      clear()
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    return () => {
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      onLeave()
    }
  }, [canvas, invalidate])

  if (marks.length === 0) return null
  return (
    <group name="inside-end-marks">
      {marks.map((mark) => (
        <Mark key={mark.key} mark={mark} doc={doc} register={groups} />
      ))}
    </group>
  )
}

/** Puts every mark where its end is now, at its size in pixels, and notes where it was drawn. */
function placeMarks(doc: ArchDocument, marks: readonly EndMark[], groups: Map<string, Group>, camera: Camera, size: { width: number; height: number }, held: ReadonlySet<string>, drawn: SeenMark[]): void {
  const routes = drawnRoutes(doc)
  const ui = useUI.getState()
  for (const mark of marks) {
    const group = groups.get(mark.key)
    if (!group?.parent) continue
    const edge = doc.edges[mark.edgeId]
    const route = routes.get(mark.edgeId)
    const line = route ? endOfLine(route.samples, mark.end) : null
    const presence = layerPresence(mark.layerId)
    if (!edge || !route || !line || !isLayerVisible(doc, mark.layerId) || presence < GHOST_THRESHOLD || !isEdgeShown(edge)) {
      group.visible = false
      continue
    }
    // The stage shrinks and grows its content while a diagram opens or closes: the mark is part of that content.
    const parent = group.parent
    const scale = stretch.setFromMatrixScale(parent.matrixWorld).x || 1
    const tip = parent.localToWorld(point.set(line.tip.x, line.tip.y, line.tip.z)).clone()
    if (pointUnderFloor(camera, tip.x, tip.y, tip.z, doc)) {
      group.visible = false
      continue
    }
    const pixels = pixelsAt(camera, tip, size.height) * scale
    // The connector as it is seen, and how long it is on screen along the line as it is drawn.
    const seen = (samples: readonly Vec3[]): OnScreen[] => samples.map((sample) => toScreen(parent.localToWorld(point.set(sample.x, sample.y, sample.z)), camera, size))
    const seenLine = seen(route.samples)
    let length = 0
    for (let i = 1; i < seenLine.length; i++) length += Math.hypot(seenLine[i].x - seenLine[i - 1].x, seenLine[i].y - seenLine[i - 1].y)
    // From the tip of this end backward.
    if (mark.end === 'target') seenLine.reverse()
    const inHand =
      held.has(mark.key) ||
      ui.selection.edgeIds.includes(mark.edgeId) ||
      ui.selection.nodeIds.includes(mark.shapeId) ||
      ui.hoveredEdgeId === mark.edgeId ||
      ui.hoveredNodeId === mark.shapeId
    // The last pixels of the end as they are seen, and the way the line runs into the shape there.
    const tipOn = toScreen(tip, camera, size)
    const back = toScreen(
      parent.localToWorld(point.set(line.tip.x - (line.into.x * END_REACH_PX) / pixels, line.tip.y, line.tip.z - (line.into.z * END_REACH_PX) / pixels)),
      camera,
      size,
    )
    const run = Math.hypot(tipOn.x - back.x, tipOn.y - back.y)
    const into = run > 1e-3 ? { x: (tipOn.x - back.x) / run, y: (tipOn.y - back.y) / run } : { x: 1, y: 0 }
    // The plate stands beside the end and off its own line: where the line turns a few pixels before its end,
    // the place beside the end on the side of choice is ON the line, and the other side is taken. Ends that meet
    // their shape at one point carry a plate each (the later ones on the other side, then further back). Among
    // the texts of the stage the mark gives way as a connector's tag does: it stands on the other side of its
    // line where a name, a plate or the caption is on the side of choice, and where one is on both it steps
    // back along its line until it is clear of them (a shape's readable name stands on the end of a connector
    // that leaves it northward: an end that says a shape still carries its mark). Only where no place on its
    // half of the line is clear is it not drawn, unless its connector or its shape is in hand.
    let way: ((place: OnScreen) => boolean) | null = null
    const room: MarkRoom = {
      drawn,
      underText: (place) => underText(place.x, place.y),
      // Round a bend a place beside the line may be on a shape (the end's own, or its neighbour) or on another
      // connector of the end's shape, which leaves it close by: worked out only for a mark that steps back.
      inTheWay: (place) => {
        if (!way) {
          const bodies: Array<{ x: number; y: number; width: number; height: number }> = []
          for (const id in doc.nodes) {
            const node = doc.nodes[id]
            if (id === mark.shapeId || (canBeLedTo(node) && isLayerVisible(doc, node.layerId))) bodies.push(seenBox(doc, node, parent, camera, size))
          }
          const lines: OnScreen[][] = []
          for (const id in doc.edges) {
            const other = doc.edges[id]
            if (id === mark.edgeId || (other.source.nodeId !== mark.shapeId && other.target.nodeId !== mark.shapeId)) continue
            const samples = routes.get(id)?.samples
            if (samples) lines.push(seen(samples))
          }
          way = (at) => bodies.some((body) => markOnBox(body, at)) || lines.some((line) => markOnLine(line, at))
        }
        return way(place)
      },
    }
    const end = { key: mark.key, words: mark.words, tipX: tipOn.x, tipY: tipOn.y, backX: back.x, backY: back.y }
    const middle = markShows(length, inHand) ? placeOfMark(seenLine, length, into, mark.words, inHand, room) : null
    if (!middle) {
      group.visible = false
      // Its end still answers the pointer: on its last pixels the mark comes into hand, is drawn and says its
      // sentence, so that ends which share those pixels in a crowded corner all speak.
      drawn.push({ ...end, x: tipOn.x, y: tipOn.y, noPlate: true })
      continue
    }
    // The plate faces the camera, at its size in pixels, the same in the flat view and in 3D: from the tip, so
    // many pixels to the camera's right and up.
    const worldPixels = pixels / scale
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    point
      .copy(tip)
      .addScaledVector(right, (middle.x - tipOn.x) / worldPixels)
      .addScaledVector(up, (tipOn.y - middle.y) / worldPixels)
    parent.worldToLocal(point)
    group.visible = true
    group.position.copy(point)
    group.quaternion.copy(camera.quaternion)
    group.scale.setScalar(MARK_PX / 2 / pixels)
    for (const child of group.children) {
      const material = (child as unknown as { material?: MeshBasicMaterial }).material
      if (material && material.opacity !== presence) material.opacity = presence
    }
    drawn.push({ ...end, x: middle.x, y: middle.y })
  }
}

/** True when a plate with its middle here would lie over a text of the stage (where each was drawn in the last frame). */
function underText(x: number, y: number): boolean {
  const half = MARK_PX / 2
  for (const box of textBoxes()) {
    if (x + half > box.x && x - half < box.x + box.width && y + half > box.y && y - half < box.y + box.height) return true
  }
  return false
}

/** The box round a shape as it is seen (its footprint from its foot to its top), in pixels of the canvas. */
function seenBox(doc: ArchDocument, node: NodeItem, parent: Object3D, camera: Camera, size: { width: number; height: number }): { x: number; y: number; width: number; height: number } {
  const foot = footprintBounds(node)
  const base = nodeBaseY(doc, node)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const y of [base, base + nodeStandingHeight(node)]) {
    for (const x of [foot.minX, foot.maxX]) {
      for (const z of [foot.minZ, foot.maxZ]) {
        const on = toScreen(parent.localToWorld(point.set(x, y, z)), camera, size)
        minX = Math.min(minX, on.x)
        minY = Math.min(minY, on.y)
        maxX = Math.max(maxX, on.x)
        maxY = Math.max(maxY, on.y)
      }
    }
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** A point of the world on the canvas, in pixels from its top left corner. */
function toScreen(at: Vector3, camera: Camera, size: { width: number; height: number }): { x: number; y: number } {
  world.copy(at).project(camera)
  return { x: ((world.x + 1) / 2) * size.width, y: ((1 - world.y) / 2) * size.height }
}

function Mark({ mark, doc, register }: { mark: EndMark; doc: ArchDocument; register: Map<string, Group> }) {
  const edge = doc.edges[mark.edgeId]
  const background = backgroundOf(doc)
  const tone = edge ? resolveEdgeColor(edge, background) : inkFor(background)
  const plate = mark.muted ? mix(tone, background, MUTED) : tone
  const glyph = mark.muted ? mix(inkFor(plate), plate, 0.35) : inkFor(plate)
  return (
    <group
      ref={(group) => {
        if (group) register.set(mark.key, group)
        else register.delete(mark.key)
      }}
      name="inside-end-mark"
      visible={false}
    >
      {/* The chip's pieces lie flat, facing up, their top to the north: stood up, they face whoever the group faces. */}
      <mesh geometry={BADGE_PLATE} rotation={UPRIGHT} raycast={noRaycast} renderOrder={MARK_ORDER}>
        <meshBasicMaterial color={plate} toneMapped={false} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh geometry={BADGE_MARK} rotation={UPRIGHT} raycast={noRaycast} renderOrder={MARK_ORDER + 1}>
        <meshBasicMaterial color={glyph} toneMapped={false} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  )
}
