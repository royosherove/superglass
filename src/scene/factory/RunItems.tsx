import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, OrthographicCamera } from 'three'
import { connectorLook, graphOfRun, playhead, runReader, stagePicture, stageScope, stationLook, useRun } from '../../factory'
import { stationIdOf } from '../../factory/engine/stationId'
import { setPointedWork } from '../../commands/pointedWork'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { backgroundOf } from '../../model/backgroundOf'
import { isDark } from '../../model/colors'
import { workKind } from '../../model/factory'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { workSays } from '../../runDebug/workWords'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { bridge, invalidate } from '../bridge'
import { createConnectorFades, createLayerWatch, layerPacketFade, watchLayers } from '../flow/layerFade'
import { linearColor } from '../flow/packetBuffers'
import { drawnRoutes } from '../handles/carried'
import { interaction } from '../interaction'
import { diagramAsDrawn } from '../stage/drawn'
import { useGraphicsEpoch } from '../stageSurface'
import { arrivalsOf, ITEM_SIZE, spritesFor, writeItems } from './itemBuffers'
import type { ItemCounts, ItemScene, ItemView } from './itemBuffers'
import { createItemMeshes } from './itemMeshes'
import type { ItemHit } from './itemMeshes'
import { connectorOnStage, setItemPlaces } from './itemPlaces'
import { createPlate, loadPlateFonts } from './plate'
import { paintCallout } from './platePaint'
import { stageFrame } from './frame'
import { stageMarkOf } from './stageMarks'
import { CARD_DWELL, rowsCounted } from './waitRules'
import { pointedSign, signGaveWay, signOutOfFrame, waitSource } from './waitSource'

/**
 * The work of a run on the stage (docs/design/ai-factory-core.md, 5.3 and 5.4): every item of the picture as a
 * small tile, in one draw call (see `itemMeshes.ts`), rewritten on every frame that is drawn while a run is on
 * the stage. Pointing at a tile shows a card from the record; a click follows its piece of work and selects
 * nothing.
 */

const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()
const NOTHING: ItemCounts = { sprites: 0, faint: 0, unseen: 0 }

function routesOf(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  try {
    return drawnRoutes(doc)
  } catch {
    // A diagram whose connectors cannot be routed has nothing for work to ride.
    return NO_ROUTES
  }
}

/** True for a connector that hands work on: a line stands beside one of those before any other (`arrivalsOf`). */
function isHandOff(edgeId: ID): boolean {
  return connectorLook(edgeId).role === 'flow'
}

/** What the tile on a shape with a diagram inside stands for: how much work is in there now, and where that is. */
function doorwayCard(nodeId: ID): CardWords | null {
  const inside = stagePicture()?.stations.get(nodeId)?.inside ?? 0
  if (!(inside > 0)) return null
  const name = (diagramAsDrawn().nodes[nodeId]?.label ?? '').replace(/\s+/g, ' ').trim()
  const where = name === '' ? 'this shape' : name
  const click = inside === 1 ? 'Click to follow it.' : 'Click to follow the one that went in first.'
  return {
    title: inside === 1 ? '1 piece of work inside' : `${inside} pieces of work inside`,
    text: `${inside === 1 ? 'It is' : 'They are'} in the diagram inside ${where}. ${click}`,
  }
}

/**
 * The piece of work a click on that tile takes in hand: of those the picture shows inside the shape, the one
 * that went in first. The record keeps each one's whole stay in there as one span at the shape.
 */
function firstInside(nodeId: ID): number | null {
  const frame = stagePicture()
  const reader = runReader()
  if (!frame || !reader) return null
  const door = stationIdOf(nodeId, stageScope())
  let first: number | null = null
  let earliest = Infinity
  for (const item of frame.resting) {
    // What is inside a shape is shown at that shape, as being worked on.
    if (item.nodeId !== nodeId || item.doing !== 'working') continue
    const wentIn = reader.caseOf(item.case).spans.findLast((span) => span.at === door && span.start <= frame.time)?.start ?? item.since
    if (wentIn < earliest) {
      earliest = wentIn
      first = item.case
    }
  }
  return first
}

/** The words of a card: its title and its text, and whether the text ends with what the work waits for. */
interface CardWords {
  title: string
  text: string
  /** The line more of a piece of work that stands still (T2.5): its card then lights the chain of that wait. */
  waits?: boolean
}

/**
 * What the record says of a piece of work up to now: what it is, where it has been, its waits and its cost;
 * and, where it stands still for something elsewhere, one line more that says what for (`waitCard`, the
 * runtime's: "In line at Reviewers, 86 ahead of it. Reviewers is closed until Mon 09:00.").
 */
function cardOf(hit: ItemHit): CardWords | null {
  if (hit.doorway !== undefined) return doorwayCard(hit.doorway)
  const own = ownCardOf(hit)
  if (!own || !useUI.getState().waits) return own
  const more = (waitSource().card({ item: hit.item })?.lines ?? []).filter((line) => line.trim() !== '')
  return more.length > 0 ? { title: own.title, text: `${own.text}\n${more.join('\n')}`, waits: true } : own
}

/** What the record says of a piece of work up to now (`workSays`): what it is, then where it has been, its waits and its cost. */
function ownCardOf(hit: ItemHit): CardWords | null {
  const reader = runReader()
  if (!reader) return null
  let found: ReturnType<typeof reader.caseOf>
  try {
    found = reader.caseOf(hit.case)
  } catch {
    return null
  }
  const said = workSays(found, hit.item, playhead().time, graphOfRun().stations, diagramAsDrawn(), reader.totals().cost)
  return said && { title: said.title, text: said.been === '' ? said.sums : `${said.been}. ${said.sums}` }
}

const NO_SHAPES: readonly ID[] = []

/** The shapes the tile under the pointer stands against: asked on pointer events, and only over a tile. */
function shapesOf(hit: ItemHit): readonly ID[] {
  if (hit.doorway !== undefined) return [hit.doorway]
  const frame = stagePicture()
  if (!frame) return NO_SHAPES
  for (const item of frame.resting) if (item.item === hit.item) return [item.nodeId]
  for (const item of frame.moving) {
    if (item.item !== hit.item) continue
    const edge = diagramAsDrawn().edges[item.edgeId]
    return edge ? [edge.source.nodeId, edge.target.nodeId] : NO_SHAPES
  }
  return NO_SHAPES
}

const forward = new Vector3()
const cardAt = new Vector3()

function readView(camera: Camera, view: { plan: boolean; eye: [number, number, number]; forward: [number, number, number] }): void {
  camera.getWorldDirection(forward)
  view.eye[0] = camera.position.x
  view.eye[1] = camera.position.y
  view.eye[2] = camera.position.z
  view.forward[0] = forward.x
  view.forward[1] = forward.y
  view.forward[2] = forward.z
  view.plan = (camera as OrthographicCamera).isOrthographicCamera === true && forward.y < -0.999
}

/** Seconds between two readings of the record for the card of the piece of work under the pointer. */
const CARD_EVERY = 0.25
/** The most rows the words of a card take: what the record says, and with the line more of work that stands still. */
const CARD_LINES = 3
const CARD_LINES_WAITING = 7

export function RunItems() {
  const meshes = useMemo(() => createItemMeshes(), [])
  const card = useMemo(() => {
    const plate = createPlate({ order: 95, depthTest: false })
    plate.mesh.name = 'work-card'
    return plate
  }, [])
  useEffect(() => {
    setItemPlaces(meshes)
    // Is a piece of work drawn under this place of the page? The same test the pointer's own ray makes, so
    // that a connection dot under a tile steps aside for it (the interaction module asks on pointer events).
    interaction.setWorkProbe((clientX, clientY) => {
      const root = bridge.root
      if (!root) return false
      const canvas = root.gl.domElement.getBoundingClientRect()
      return meshes.itemAt(clientX - canvas.left, clientY - canvas.top, root.camera, canvas.width, canvas.height) !== null
    })
    // The shapes a tile stands against: where its work rests, or the two ends of the connector it rides. A
    // shape made of artwork is picked by a solid larger than its picture; a tile seen through the air of that
    // solid is the pointer's all the same (`itemMeshes.ts`).
    meshes.setShapesOf(shapesOf)
    return () => {
      meshes.setShapesOf(null)
      interaction.setWorkProbe(null)
      setPointedWork(null)
      setItemPlaces(null)
      meshes.dispose()
      card.dispose()
    }
  }, [meshes, card])

  // What a 2D canvas holds can be emptied with the graphics context, and words painted before the label font
  // arrived used a stand-in: both are painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    meshes.atlas.repaint()
    card.forget()
    invalidate()
    let mounted = true
    void loadPlateFonts().then(() => {
      if (!mounted) return
      meshes.atlas.repaint()
      card.forget()
      invalidate()
    })
    return () => {
      mounted = false
    }
  }, [meshes, card, graphics])

  const layers = useRef(createLayerWatch())
  const fades = useMemo(() => createConnectorFades(), [])
  const view = useRef<ItemView & { eye: [number, number, number]; forward: [number, number, number] }>({ plan: false, eye: [0, 0, 0], forward: [0, 0, -1] })
  const arrivals = useRef<{ doc: ArchDocument | null; of: Map<ID, EdgeItem[]> }>({ doc: null, of: new Map() })
  const ring = useRef('')
  /**
   * The piece of work under the pointer, what its card says and when that was last read from the record; since
   * when the pointer has been on it (the wall clock, in milliseconds), and whether the chain of its wait is lit
   * for its card (`useUI.waitCard`).
   */
  const hover = useRef<{ hit: ItemHit | null; words: CardWords | null; read: number; since: number; lit: boolean; timer: number }>({
    hit: null,
    words: null,
    read: 0,
    since: 0,
    lit: false,
    timer: 0,
  })
  useEffect(() => {
    const pointed = hover.current
    return () => {
      window.clearTimeout(pointed.timer)
      if (pointed.lit) useUI.getState().setWaitCard(null)
      pointed.lit = false
    }
  }, [])

  // Runs after the playback has been advanced (priority -2) and before the shapes read their looks (0).
  useFrame(({ camera, invalidate: again }, delta) => {
    const frame = stagePicture()
    const pointed = hover.current
    /** What is lit for the wait of the work under the pointer is lit only while its card says that wait. */
    const light = (lit: boolean, item: number): void => {
      if (lit) useUI.getState().setWaitCard({ item })
      else if (pointed.lit) useUI.getState().setWaitCard(null)
      // The playback has read what is lit for this frame already: it reads the card at the next one.
      if (lit !== pointed.lit) invalidate()
      pointed.lit = lit
    }
    if (!frame) {
      meshes.show(NOTHING)
      card.hide()
      light(false, -1)
      if (pointed.hit) setPointedWork(null)
      pointed.hit = null
      return
    }
    const doc = diagramAsDrawn()
    const ui = useUI.getState()
    const routes = routesOf(doc)
    if (arrivals.current.doc !== doc) arrivals.current = { doc, of: arrivalsOf(doc, isHandOff) }
    const background = backgroundOf(doc)
    const dark = isDark(background)
    if (ring.current !== background) {
      ring.current = background
      meshes.setRing(linearColor(dark ? '#ffffff' : '#16181d'))
    }
    // A fading layer moves on a little with every frame, and whoever moves it may run after this: ask for one
    // more frame, so the work never rests on a value that was still on its way.
    if (watchLayers(doc, layers.current)) again()
    fades.begin(doc)
    readView(camera, view.current)
    const plain = layers.current.plain
    const markOf = stageMarkOf()
    const scene: ItemScene = {
      doc,
      routes,
      arrivals: arrivals.current.of,
      kind: (id) => workKind(doc, id),
      // Work that has left a marked shape keeps that shape's mark, whatever kind it is now.
      mark: markOf && ((piece) => markOf(piece, frame.time)),
      cells: meshes.atlas,
      dark,
      nodeDrawn: (node: NodeItem) => isLayerVisible(doc, node.layerId) && isNodeShown(node.id),
      // No work on a connector that is still drawing itself, as with packets.
      edgeDrawn: (edge: EdgeItem) => connectorOnStage(doc, edge),
      edgeFade: plain ? null : fades.read,
      layerFade: plain ? null : layerPacketFade,
      view: view.current,
      // While something else is lit, work is stepped back with the shape it is at or the connector it is on.
      nodeEmphasis: (id) => stationLook(id).emphasis,
      edgeEmphasis: (id) => connectorLook(id).emphasis,
      // Where a shape's sign says how many stand there, its rows say no count of the rest. A
      // sign that the last drawing left out leaves its shape the rows' counts; one that only stood outside the
      // stage's frame does so on the stage, and says nothing of a picture, which is framed its own way.
      counted: ui.waits ? (id) => rowsCounted(waitSource().sign(id), { gaveWay: signGaveWay(id), outOfFrame: signOutOfFrame(id), picture: ui.exporting }) : null,
    }
    meshes.atlas.begin()
    meshes.show(writeItems(frame, scene, meshes.buffersFor(spritesFor(frame))))

    // The card of the piece of work under the pointer: read from the record a few times a second. Not under
    // the disc of a sign: a disc is drawn over the work, so the sign is what is pointed at there, and its card
    // says the wait (`WaitSigns.tsx`).
    const hit = ui.exporting || (ui.waits && pointedSign()?.part === 'disc') ? null : pointed.hit
    if (!hit || !meshes.placeOfHit(hit, cardAt)) {
      card.hide()
      light(false, -1)
      return
    }
    pointed.read -= delta
    if (pointed.words === null || pointed.read <= 0) {
      pointed.read = CARD_EVERY
      pointed.words = cardOf(hit)
    }
    if (!pointed.words) {
      card.hide()
      light(false, -1)
      return
    }
    const waits = pointed.words.waits === true
    // The chain of its wait is lit once the pointer has rested on the work, not while it only passes (T2.5).
    light(waits && performance.now() - pointed.since >= CARD_DWELL * 1000, hit.item)
    paintCallout(card, {
      title: pointed.words.title,
      text: pointed.words.text,
      tone: 'plain',
      tail: null,
      background,
      resolution: Math.max(1, Math.min(3, Math.ceil(stageFrame.pixelRatio.value))),
      lines: waits ? CARD_LINES_WAITING : CARD_LINES,
    })
    card.uniforms.anchor.value.copy(cardAt)
    card.uniforms.align.value.set(0.5, 0)
    card.uniforms.shiftWorld.value.set(0, ITEM_SIZE / 2)
    card.uniforms.shiftPixels.value.set(0, 2)
    card.show()
  }, -1)

  const point = (e: ThreeEvent<PointerEvent>): void => {
    // Whatever shape is under the tile is not what the pointer is on.
    e.stopPropagation()
    const hit = meshes.hit()
    const pointed = hover.current
    if (hit?.item === pointed.hit?.item && hit?.doorway === pointed.hit?.doorway) return
    pointed.hit = hit
    pointed.words = null
    pointed.since = performance.now()
    // Nothing else draws a frame when the pointer has rested there long enough for its wait to be lit.
    window.clearTimeout(pointed.timer)
    if (hit) pointed.timer = window.setTimeout(invalidate, CARD_DWELL * 1000 + 16)
    // The key that follows "the piece of work under the pointer" has no pointer event of its own to ask. The
    // tile that stands for the work inside a shape is no piece of work to follow.
    // With it, the shape the tile stands at, where that is one shape: a right click on the tile is a right click on that shape.
    const stands = hit ? shapesOf(hit) : NO_SHAPES
    setPointedWork(hit && hit.doorway === undefined ? hit.case : null, stands.length === 1 ? stands[0] : null)
    invalidate()
  }
  const leave = (): void => {
    if (!hover.current.hit) return
    hover.current.hit = null
    setPointedWork(null)
    invalidate()
  }
  const press = (e: ThreeEvent<PointerEvent>): void => {
    const hit = meshes.hit()
    if (!hit) return
    const { doorway } = hit
    if (doorway !== undefined) {
      // The tile that stands for the work inside a shape stands for the shape and for that work: a click selects
      // the shape, as a click on the shape would, and takes in hand the piece that went in first, as a click on
      // its own tile would; the press starts no marquee and no pan, and a double-click drops no box.
      interaction.takePress(e, () => {
        if (diagramAsDrawn().nodes[doorway]) useUI.getState().select({ nodeIds: [doorway], edgeIds: [] })
        const piece = firstInside(doorway)
        if (piece !== null) useRun.getState().follow(piece)
      })
      return
    }
    // A click follows the piece of work; the press starts no marquee, no move and no pan, and selects nothing.
    interaction.takePress(e, () => useRun.getState().follow(hit.case))
  }

  return (
    <>
      <primitive
        object={meshes.mesh}
        onPointerDown={press}
        onPointerMove={point}
        onPointerOver={point}
        onPointerOut={leave}
        onDoubleClick={(e: ThreeEvent<MouseEvent>) => e.stopPropagation()}
      />
      <primitive object={card.mesh} />
    </>
  )
}
