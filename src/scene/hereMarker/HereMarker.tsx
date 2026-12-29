import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, Object3D } from 'three'
import { stationLook } from '../../factory/stage'
import { DEFAULT_MARKER } from '../../hereMarker/choice'
import { SIZE_PX } from '../../hereMarker/outline'
import { countOf, hopNow, lieOn, routeMiddle, sameBox, standingOf } from '../../hereMarker/place'
import type { Around, Bearer, Box, Side, Size } from '../../hereMarker/place'
import { backgroundOf } from '../../model/backgroundOf'
import { nodeStandingTopY } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { nodeWorking } from '../../sim/pulse'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { onBarPlacedAnew } from '../../ui/chrome/barPlaced'
import { markerInUse, onMarkerChange } from '../../ui/settings/markerChoices'
import { invalidate } from '../bridge'
import { seenAt, shapeIsDrawn } from '../breakpoints/BreakMarks'
import { shownNameBox } from '../breakpoints/nameOf'
import { stageFrame } from '../factory/frame'
import { createPlate, setPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import { signPlace } from '../factory/waitSource'
import { drawnRoutes } from '../handles/carried'
import { ORDER } from '../handles/metrics'
import { GHOST_OPACITY, presenceOpacity } from '../layerDive'
import { nodeRise } from '../layerMotion/motion'
import { ownName } from '../nodes/ownName'
import { workBand } from '../nodes/ring'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { useGraphicsEpoch } from '../stageSurface'
import { bearerNow, strengthNow } from './bearing'
import { shapeCorners } from './corners'
import { paintMarker } from './herePaint'
import { asSaid, boxSeen, fromPicture, labelSeen } from './measure'
import type { OnStage } from './measure'
import { neighboursSeen } from './neighbours'

/**
 * The marker on what is selected, a drop above it like the "you are here" marker of a map, so that the
 * selected item stands out on a diagram: ONE
 * plate, one size on the screen at any zoom, flat and in 3D, in both interfaces, over the item that bears it
 * (./bearing.ts): what another part of the app points out, what a going has just shown, what is selected. It
 * hops as it comes to an item and then stands, so that the stage comes to rest; where a person chose that it
 * pulses always, it hops for as long as it shows and the stage is drawn frame after frame.
 *
 * It is the person's aid and not the drawing's, as the selection's outline is: in no picture or film but one, and
 * nothing of it is saved. A film of a recording that shows the hover, and Play, show it over the neighbour that the
 * hand pointed at in the card: by the usual choice, whole and at rest, with nothing of what the person at the page
 * chose, selected or points at. It says where it stands as the stage's texts do (`setTextBoxes('here', …)`): its
 * standing box, the same through a hop, so that nothing is laid out again while it hops. The plates and the
 * bar over a selection keep off it; NO NAME DOES: the marker
 * keeps off its own shape's name and lies on the names and shapes behind. Once it has landed, a marker that lies
 * on a neighbour's words or shape is SEEN THROUGH, since it must not hide what it points
 * beside: its rims and a band of its own colour say where it is, and what is behind it is read through its
 * middle (./neighbours.ts, ./herePaint.ts).
 *
 * WHERE IT STANDS is src/hereMarker/place.ts's to say, from what this frame measures. The plate is pinned to
 * a point of the item in the diagram, so the graphics card carries it with the camera of the very frame; how
 * far its tip stands from where that point is seen is handed over in pixels.
 */

/** Over the selection's outline, every name's plate and the breakpoints' marks; under the selection's handles and 3D controls, which are seen whole over the marker. */
export const HERE_ORDER = ORDER.line - 50

/** What the scene shows of the item that bears the marker. */
interface Seen {
  /** The point of the item, in the diagram, that the plate is pinned to. */
  anchor: Vec3
  around: Pick<Around, 'item' | 'own' | 'ring' | 'sign'>
}

/** How far the ring of a shape at work reaches outside the shape, at the top of its beat; 0 where the shape wears none. */
function ringReach(id: ID): number {
  const working = nodeWorking(id)
  if (!working) return 0
  const look = stationLook(id)
  return workBand(stageFrame.width, look.tint !== null, (look.lit ?? 0) > 0, working.own, 1).outer
}

/**
 * Where the shape's readable name stands: as the stage's book has it (../breakpoints/nameOf.ts) and, where the
 * second layout of a drawing has moved a name in hand from the place the book was told (scene/names), as its
 * plate is drawn (../nodes/ownName.ts, which asks by something that hangs on the shape's own object, named as
 * scene/nodes/NodeMesh.tsx names it). The marker lies on neither.
 */
function ownNameSeen(scene: Object3D, id: ID, onStage: OnStage): Box | null {
  const hangs = scene.getObjectByName(`node:${id}`)?.children[0]
  const said = shownNameBox(scene, id) ?? (hangs ? ownName(hangs) : null)
  return said && onStage(said)
}

/**
 * Whether the marker can stand over the shape. In a film over a faded one too: there the layers fade with the way of
 * the camera, where on the page the view that went out to the neighbour left them whole, and the marker stood.
 */
function canBear(doc: ArchDocument, node: NodeItem): boolean {
  if (!useUI.getState().exporting) return shapeIsDrawn(doc, node)
  return isLayerVisible(doc, node.layerId) && isNodeShown(node.id) && presenceOpacity(node.layerId) >= GHOST_OPACITY && !nodeUnderFloor(doc, node)
}

function shapeSeen(doc: ArchDocument, id: ID, scene: Object3D, root: Group, camera: Camera, stage: Size, onStage: OnStage): Seen | null {
  const node = doc.nodes[id]
  if (!node || !canBear(doc, node)) return null
  const rise = nodeRise(id)
  const item = boxSeen(shapeCorners(doc, node, rise), root, camera, stage)
  if (!item) return null
  const sign = signPlace(id)
  return {
    anchor: { x: node.position.x, y: nodeStandingTopY(doc, node) + rise, z: node.position.z },
    around: { item, own: ownNameSeen(scene, id, onStage), ring: ringReach(id), sign: sign && { x: sign.x - sign.reach, y: sign.y - sign.reach, width: sign.reach * 2, height: sign.reach * 2 } },
  }
}

function connectorSeen(doc: ArchDocument, id: ID, root: Group, camera: Camera, stage: Size): Seen | null {
  const edge = doc.edges[id]
  const route = drawnRoutes(doc).get(id)
  const from = edge && doc.nodes[edge.source.nodeId]
  const to = edge && doc.nodes[edge.target.nodeId]
  if (!route || !from || !to || !isLayerVisible(doc, from.layerId) || !isLayerVisible(doc, to.layerId)) return null
  const anchor = routeMiddle(route.samples.length >= 2 ? route.samples : route.points)
  const item = anchor && boxSeen([anchor], root, camera, stage)
  return item ? { anchor, around: { item, own: labelSeen(route.labelAt, edge.label, connectorTextSize(edge, doc.settings), root, camera, stage), ring: 0, sign: null } } : null
}

/** What the scene shows of the item that bears the marker; null where it is not drawn or not seen. */
function seenOf(bearer: Bearer, doc: ArchDocument, scene: Object3D, root: Group, camera: Camera, stage: Size, onStage: OnStage): Seen | null {
  return bearer.kind === 'shape' ? shapeSeen(doc, bearer.id, scene, root, camera, stage, onStage) : connectorSeen(doc, bearer.id, root, camera, stage)
}

const pinned = new Vector3()

/** What the marker was placed against in a drawing: where its shape's name stood, and for how many drawings in a row that name has stood elsewhere since. */
interface Against {
  scene: Object3D
  id: ID
  own: Box | null
  onStage: OnStage
  again: number
}

/** A marker and a name that go on moving each other (the marker moves the bar, the bar the names) are left as they stand after this many drawings in a row. */
const PLACED_AGAIN_MOST = 8

export function HereMarker() {
  const group = useRef<Group>(null)
  const plate = useRef<Plate | null>(null)
  /** The item the marker came to last, and when: its hops are counted from then. */
  const arrived = useRef<{ id: ID; at: number } | null>(null)
  /** The item the marker stood at in the last drawing, how it came to bear it, and on which side it stood. */
  const stood = useRef<{ id: ID; by: Bearer['by']; side: Side } | null>(null)
  const against = useRef<Against | null>(null)

  useEffect(() => {
    const root = group.current
    const made = createPlate({ order: HERE_ORDER, depthTest: false })
    made.mesh.name = 'here-marker'
    // The names are laid out in the drawing itself, after every frame's work (scene/names), and the marker's
    // plate is drawn after them: where its own name then stands elsewhere than the marker was placed against,
    // one more drawing places it again. Nothing else would: the stage may be at rest.
    made.mesh.onBeforeRender = () => {
      const placed = against.current
      if (!placed) return
      placed.again = sameBox(placed.own, ownNameSeen(placed.scene, placed.id, placed.onStage)) ? 0 : placed.again + 1
      if (placed.again > 0 && placed.again <= PLACED_AGAIN_MOST) invalidate()
    }
    root?.add(made.mesh)
    plate.current = made
    return () => {
      plate.current = null
      setTextBoxes('here', [])
      root?.remove(made.mesh)
      made.dispose()
    }
  }, [])

  // What a 2D canvas holds can be emptied with the graphics context: the picture is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    plate.current?.forget()
    invalidate()
  }, [graphics])

  // Nothing else draws a frame for a choice made in Settings.
  useEffect(() => onMarkerChange(invalidate), [])

  // Nor when the bar over a selection is placed anew, in the pass after a drawing: a name steps aside for the
  // bar, and the marker keeps off its own shape's name. A frame asked for in that pass is lost where the drawing was the last one asked for (the frame loop has
  // counted already and stops): it is asked for once the pass has ended.
  useEffect(
    () =>
      onBarPlacedAnew(() => {
        if (stood.current) queueMicrotask(invalidate)
      }),
    [],
  )

  // Nor when a going's mark ends, at the next key or press, wherever it lands: the marker goes back to what is selected.
  useEffect(() => {
    const ask = (): void => {
      if (stood.current?.by === 'ringed') invalidate()
    }
    window.addEventListener('keydown', ask, true)
    window.addEventListener('pointerdown', ask, true)
    return () => {
      window.removeEventListener('keydown', ask, true)
      window.removeEventListener('pointerdown', ask, true)
    }
  }, [])

  // Nor, surely, when the selection changes, a hand begins or ends its work on the item, a picture has been taken, or a recording that is played names another neighbour.
  const selection = useUI((s) => s.selection)
  const gesture = useUI((s) => s.gesture)
  const editing = useUI((s) => s.editing)
  const inFilm = useUI((s) => s.exporting)
  const filmed = useUI((s) => s.filmCard?.neighbour)
  useEffect(() => {
    invalidate()
  }, [selection, gesture, editing, inFilm, filmed])

  useFrame(({ camera, size, scene }) => {
    const root = group.current
    const made = plate.current
    if (!root || !made) return
    const ui = useUI.getState()
    const doc = withShapesOnStage(useDoc.getState().doc)
    const marker = ui.exporting ? DEFAULT_MARKER : markerInUse()
    const bearer = marker.shown === 'never' || ui.diagramTransition !== null ? null : bearerNow()
    if (!bearer) arrived.current = null
    const onStage = ui.exporting ? fromPicture(size) : asSaid
    const seen = bearer && seenOf(bearer, doc, scene, root, camera, size, onStage)
    const was = bearer && stood.current?.id === bearer.id ? stood.current.side : null
    const standing = seen && standingOf({ ...seen.around, marks: textBoxesOf('breaks'), size: SIZE_PX[marker.size], stage: size, was })
    const at = seen && seenAt(pinned.set(seen.anchor.x, seen.anchor.y, seen.anchor.z), root, camera, size.width, size.height)
    if (!bearer || !seen || !standing || !at) {
      made.hide()
      stood.current = null
      against.current = null
      setTextBoxes('here', [])
      return
    }
    const count = countOf(bearer, ui.selection.nodeIds, ui.selection.edgeIds)
    const now = performance.now()
    if (arrived.current?.id !== bearer.id) arrived.current = { id: bearer.id, at: now }
    const strength = strengthNow()
    const hop = hopNow({ pulses: ui.exporting ? 'off' : marker.pulses, by: bearer.by, elapsed: now - arrived.current.at, lessMotion: prefersReducedMotion(), standsBack: strength < 1 })
    // Whole while it lands, so that it is found; from then on what it lies on is read through it, also while it hops on.
    const through = hop.landed && neighboursSeen(doc, drawnRoutes(doc), bearer, seen.around.own, root, camera, size, onStage).some((box) => lieOn(standing.box, box))
    paintMarker(made, { marker, canvas: backgroundOf(doc), side: standing.side, count, through, resolution: Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value * 2))) })
    // A hop lifts the picture away from the item: up where the marker stands over it, down where it stands under it.
    const away = standing.side === 'down' ? 1 : -1
    made.uniforms.anchor.value.copy(pinned.set(seen.anchor.x, seen.anchor.y, seen.anchor.z))
    made.uniforms.shiftPixels.value.set(standing.tip.x - at.x, at.y - standing.tip.y + away * (hop.lift ?? 0))
    setPlate(made, { pinned: 1, opacity: strength })
    made.show()
    Object.assign(made.mesh.userData, { box: standing.box, tip: standing.tip, side: standing.side, count, through })
    stood.current = { id: bearer.id, by: bearer.by, side: standing.side }
    against.current = bearer.kind === 'shape' ? { scene, id: bearer.id, own: seen.around.own, onStage, again: against.current?.id === bearer.id ? against.current.again : 0 } : null
    setTextBoxes('here', [standing.box])
    if (hop.lift !== null) invalidate()
  }, -1)

  return <group ref={group} />
}
