import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, Vector3 } from 'three'
import type { Camera, Group, Intersection, Object3D, Raycaster } from 'three'
import { nodeFootprint } from '../../geometry/outline'
import { backgroundOf } from '../../model/backgroundOf'
import { resolveEdgeColor, selectionColor } from '../../model/colors'
import { trailOf } from '../../model/diagrams'
import { EDGE_ATTACH_HEIGHT, nodeTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible, layerElevation } from '../../model/layers'
import type { ArchDocument, Color, EdgeItem, ID, NodeItem, Vec3 } from '../../model/types'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { goOutside } from '../../ui/inside/goOutside'
import { openRimMenu } from '../../ui/inside/rimMenu'
import { useShapesThere } from '../../ui/inside/shapeThere'
import { invalidate, stageOnPage } from '../bridge'
import { stageFrame } from '../factory/frame'
import { createPlate, loadPlateFonts, plateFontsReady, setPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { endAtShape, leavesFading, leavingLines, leavingReach } from '../edges/leavesInside'
import { setTextBoxes } from '../factory/stageText'
import { refreshHoverSoon } from '../handles/hover'
import { visibleHandles } from '../handles/registry'
import { setOnRimArrow } from '../interaction/controller'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { declareOnDrawing, placedOnDrawing } from '../stageRoom/room'
import { useGraphicsEpoch } from '../stageSurface'
import { EndDot } from './EndDot'
import { noteRimFrame } from './rimCapture'
import { startRimDrag } from './rimDrag'
import { facingAtRest } from './rimFacing'
import { arrowHeads, headsOnNames, rayOnStage, rimAhead } from './rimHit'
import type { SeenHead } from './rimHit'
import { arrowHint, clearOfPlates, clearOfShapes, inTheWay, nameAt, plateBoxAt, platePart, plateUnder, rimAt, runsAcross } from './rimLayout'
import type { NameSpan, RimArrow, SeenLine, SeenPlate, StageBox, StagePoint } from './rimLayout'
import { nameSpan, paintRimPlate } from './rimPaint'
import { onArrowLine, rimPoints } from './rimPointing'
import type { Pointing, RimUnder } from './rimPointing'
import { laidAnewUnder, moveToLookAt, restsOnStage, viewNow, viewWatch } from './rimRest'
import type { UnderWatch } from './rimRest'
import { tieEntries } from './rimReach'
import { drawnRim } from './rimSource'
import { useRim } from './rimState'

/**
 * The rim arrows of the open diagram: with the diagram inside a shape open, each connector of the shape the
 * person came through has ONE arrow in it and, just outside the box round the inside's shapes on the side it
 * meets that shape, a plate fixed in pixels that names it for the shape at its other end ("from Source control").
 *
 * - THE ARROW IS THE CONNECTOR ITSELF, in Basic and in AI factory alike: drawn at the shape of the inside it
 *   belongs to (the one its end says; while nobody has said one, the one chosen for it, and pointing then says
 *   "The app chooses"), fading toward its plate as a connector into a layer that is not shown does
 *   (`EdgesView`, `edges/leavesInside.ts`). The rim draws nothing of its own beside it: one thing is not told
 *   twice. What is drawn of that connector is the arrow for the pointer and the press (`rimReach.ts`); between
 *   its faded end and its plate nothing is drawn and nothing answers.
 * - Only where that connector cannot be drawn (a way the router has no route for) does the rim draw a short
 *   arrow of its own under the plate, in the connector's colour, dashes and width, with a line to its shape:
 *   plain where the shape is said, faint and dotted where it is chosen.
 * - THE LINK: a rim arrow leads to the shape it is named for, in the diagram above. A press without travel on
 *   the arrow or on the words of its plate, whose name is underlined, leaves this diagram and stands at that
 *   shape (`goOutside`); "Go back" returns.
 * - TWO handles, the arrow and its plate. Drag either onto a shape to say where the connector goes in or comes
 *   out (`rimDrag.ts`): the arrow's end is carried as a connector's end is, that handle's dot under the pointer
 *   (`EndDot.tsx`), and that dot stands at its end at its shape while the pointer is on the arrow, the pointer a hand. Press the ring's square on the plate, or use the stage's menu on it, for the list, whose
 *   first row goes to the shape outside. A finger's tap anywhere on the plate opens the list, and the arrow
 *   takes no tap: a finger never leaves by a slip. Pointing says what a press does, in the canvas's own tooltip
 *   as the chip has, and only where the rim has the press (`rimPointing.ts`): under a connection dot or a handle
 *   of a shape that stands on an arrow's line the dot has it, and the rim says and shows nothing.
 *
 * A rim arrow is no shape and no connector of the inside: nothing here is in the document, the selection or a
 * count, and nothing of it is drawn in a capture, an export or while presenting (`InsideLayer`). In 3D each
 * stands at the height of the sheet its shape stands on (not said: the active layer's) and its plate faces the
 * camera; it goes with that layer (hidden, a ghost under the camera, under a solid sheet).
 *
 * The plate takes its press before a connector's reach and before a shape that stands in front of it
 * (`rimHit.ts`): it answers the scene's ray test itself, on the stage as it is seen.
 *
 * In the scene: the group `inside-rim`; for each arrow a group `inside-rim-arrow:<connector>.<end>` (empty
 * where the connector itself is drawn; else the rim's own line, head and tie) and a mesh `inside-rim-plate:<connector>.<end>` whose `userData` says `words` (the whole of them), `drawn` (what the plate shows), `said` and
 * `box` (pixels of the stage, y down), and `gave` where the stage's room stood it.
 *
 * WHERE A PLATE STANDS IS THE STAGE'S ROOM'S TO SAY: the rim says each plate's home by
 * one declaration, the room stands it before anything is placed in the frame (clear of the bars and cards a
 * plate gives way to, whole inside the free part of the stage), and the plate is drawn where the room answered.
 */

/** Plates are drawn over the lines and the shapes, as the stage's other small plates are. */
const PLATE_ORDER = 62
/** The arrowhead, in units of the diagram: at least this long, and longer on a thick connector. */
const HEAD_LENGTH = 22
/** How wide a head is for its length. */
const HEAD_SPREAD = 0.42
/** A rim arrow lies above its sheet at the height the inside's connectors attach at: its line meets a shape as theirs do, clear of the grid. */
const LIFT = EDGE_ATTACH_HEIGHT
/** The faint dotted line of the rim's own arrow to the shape chosen for it. */
const CHOSEN_OPACITY = 0.5

const world = new Vector3()
const projected = new Vector3()

/** A unit triangle in the sheet's plane, its tip at the origin, pointing along +X. */
const HEAD = (() => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, -1, 0, HEAD_SPREAD, -1, 0, -HEAD_SPREAD]), 3))
  geometry.setIndex([0, 1, 2])
  return geometry
})()

/** A point of the world on the canvas, in pixels from its top left corner. */
function toStage(at: Vector3, camera: Camera, size: { width: number; height: number }): StagePoint {
  projected.copy(at).project(camera)
  return { x: ((projected.x + 1) / 2) * size.width, y: ((1 - projected.y) / 2) * size.height }
}

/** The height a rim arrow lies at: over its sheet, where connectors run. */
/** Chooses, for the camera as it stands, the sides of a shape that face it: the arrows nobody placed keep to those. Asked as the rim appears and whenever the view has come to rest out of a person's hand, never while it moves (`rimFacing.ts`). */
function faceCamera(camera: Camera): void {
  camera.updateMatrixWorld()
  const { elements } = camera.matrixWorld
  const was = useRim.getState().facing
  // The camera looks down its own third axis: that axis, in the world, points from what it looks at toward it.
  const facing = facingAtRest(was, { x: elements[8], y: elements[9], z: elements[10] })
  if (facing !== was) useRim.setState({ facing })
}

function heightOf(doc: ArchDocument, arrow: RimArrow): number {
  return layerElevation(doc, arrow.layerId ?? doc.groundLayerId) + LIFT
}

/** The layer a rim arrow goes with: its shape's, or the active one, or the ground. */
function layerOf(doc: ArchDocument, arrow: RimArrow): ID {
  return arrow.layerId && doc.layers.some((layer) => layer.id === arrow.layerId) ? arrow.layerId : doc.groundLayerId
}

/** The outline of a shape at its top face, as a closed path: marks the shape a carried plate is over. */
function outlinePath(doc: ArchDocument, node: NodeItem): Array<[number, number, number]> {
  const y = nodeTopY(doc, node)
  const outline = nodeFootprint(node)
  return [...outline, outline[0]].map((p) => {
    const o = rotateLocal(node, p.x, p.z)
    return [node.position.x + o.x, y, node.position.z + o.z]
  })
}

const CURSORS: Record<Pointing, string> = { square: 'grab', link: 'pointer', arrow: 'grab' }

/** The canvas shows what a press under the pointer does. Answers how to take that back. */
function showCursor(canvas: HTMLCanvasElement, cursor: string): () => void {
  canvas.style.cursor = cursor
  return () => {
    // An empty value hands the cursor back to whatever the stage asks for (a drag sets its own).
    if (canvas.style.cursor === cursor) canvas.style.cursor = ''
  }
}

interface Worn {
  plate: Plate
  /** The plate's width on the stage, as it was last painted. */
  width: number
  /** Where the name of the shape outside stands on it. */
  name: NameSpan | null
}

/** Where the plates and the arrows' lines were last drawn, and the heads of the arrows that move a selected shape: for pointing and pressing. */
interface Seen {
  plates: SeenPlate[]
  lines: SeenLine[]
  heads: SeenHead[]
}

/** One arrow that has a plate, as the camera shows it. */
interface InView {
  arrow: RimArrow
  /** What its plate hangs in: where the arrow's own points are said. */
  parent: Object3D
  /** The height it lies at. */
  y: number
  /** Where it is on the stage, with its plate's home and the point of the drawing the plate hangs at; null where it goes with its layer: hidden, a ghost under the camera, under a solid sheet. */
  shown: { presence: number; outerOn: StagePoint; innerOn: StagePoint; home: StageBox; anchor: { x: number; z: number } } | null
}


/** The events of the page that carry the pointer's place in whole pixels, where its moves and presses carry parts of one. */
const IN_WHOLE_PIXELS = ['wheel', 'click', 'dblclick'] as const
/** The events of the page at which a held button lets go of the pointer: it rises, or its press is cancelled. */
const RISES = ['pointerup', 'pointercancel'] as const
/** The events with which the canvas hears a pointer come over it that did not move there by itself. */
const COMES_OVER = ['pointerover', 'pointerenter'] as const

export function RimArrows() {
  const doc = useDocApart()
  const factory = useUI((s) => s.appMode === 'factory')
  const activeLayerId = useUI((s) => s.activeLayerId)
  const live = useUI((s) => s.tool === 'select')
  // An arrow says the names that the stage draws: read again where a phase or a step of a story draws others.
  useShapesThere()
  const arrows = drawnRim(doc, factory, activeLayerId)
  // The connectors that the stage draws fading from their shapes: the rim draws no line of its own to those.
  // An arrow in the hand: its line is drawn where it would be let go.
  const drag = useRim((s) => s.drag)
  // In the 3D view an arrow nobody placed keeps to the sides of its shape that face the camera.
  const facing = useRim((s) => s.facing)
  const leaving = leavingLines(doc, arrows, drag, facing)
  const flat = useUI((s) => s.viewMode === '2d')
  // What is drawn of each, from its shape to where it has faded out: where its arrow's line to the shape answers.
  const reaches = useMemo(() => new Map(leaving.map((line) => [line.key, leavingReach(doc, line, flat)])), [doc, leaving, flat])
  // Where each name stands: at the rim, or at its arrow's line where the arrow stands at its shape.
  const names = useMemo(() => {
    const atShape = new Set(leaving.filter((line) => line.atShape).map((line) => line.key))
    return new Map(arrows.map((arrow) => [arrow.key, nameAt(arrow, reaches.get(arrow.key), atShape.has(arrow.key))]))
  }, [arrows, reaches, leaving])
  const hovered = useRim((s) => s.hovered)
  const canvas = useThree((s) => s.gl.domElement)
  const get = useThree((s) => s.get)
  // The plates and the lines of the arrows by key: one map each for the life of the layer.
  const [worn] = useState(() => new Map<string, Worn>())
  const [groups] = useState(() => new Map<string, Group>())
  const seen = useRef<Seen>({ plates: [], lines: [], heads: [] })
  const [pointing, setPointing] = useState<Pointing | null>(null)
  /** The pointer's last word over the canvas with no button held, as the page gave it: a move, the rise of a button that left it at rest there, or its coming over the canvas. Where a press would go down. */
  const moved = useRef<PointerEvent | null>(null)
  /** What the pointing effect says of the pointer where it rests, for the frame in which the view has come to rest. */
  const speak = useRef<(() => void) | null>(null)
  const [watch] = useState(viewWatch)
  /** A button of the pointer is held: the view may be in a hand that turns it, even in a frame in which it stands. */
  const held = useRef(false)
  /** The sides that face the camera are chosen for the view as it stands. */
  const faced = useRef(false)
  /** What the pointing effect finds of the rim where the pointer rests, as one word for the frame's step to hold against the frame before. */
  const underNow = useRef<(() => string | null) | null>(null)
  const [underWatch] = useState((): UnderWatch => ({ under: null, stirred: false }))
  /** Puts the scene's last event where the pointer is: the stage's look for a pointer at rest replays it, as a press would go down there (`moveToLookAt`). */
  const [heardAtPointer] = useState(() => () => {
    const { lastEvent } = get().internal
    lastEvent.current = moveToLookAt(lastEvent.current, moved.current) ?? lastEvent.current
  })
  const latest = useRef({ arrows, doc, names })
  // In the step in which the frame's own closure is set: a render's arrows stand before the next pass of the stage's room.
  useLayoutEffect(() => {
    latest.current = { arrows, doc, names }
  })

  /** The rim for the camera as it stands: every arrow that has a plate, with its plate's home. One function for the life of the layer, as `get`, `worn` and `latest` each are one thing. */
  const [view] = useState(() => (): InView[] => {
    const { camera, size } = get()
    const { arrows: drawn, doc: of, names: stand } = latest.current
    const homes: StageBox[] = []
    const inView: InView[] = []
    // What a name at its arrow keeps off: reckoned once for a view, and only where such a name stands.
    let inItsWay: StageBox[] | null = null
    for (const arrow of drawn) {
      const mine = worn.get(arrow.key)
      const parent = mine?.plate.mesh.parent
      if (!mine || !parent) continue
      const layerId = layerOf(of, arrow)
      const presence = layerPresence(layerId)
      const y = heightOf(of, arrow)
      const at = stand.get(arrow.key) ?? arrow
      const outer = parent.localToWorld(world.set(at.outer.x, y, at.outer.z)).clone()
      if (!isLayerVisible(of, layerId) || presence < GHOST_THRESHOLD || pointUnderFloor(camera, outer.x, outer.y, outer.z, of)) {
        inView.push({ arrow, parent, y, shown: null })
        continue
      }
      const outerOn = toStage(outer, camera, size)
      const innerOn = toStage(parent.localToWorld(world.set(at.inner.x, y, at.inner.z)), camera, size)
      const beyond = plateBoxAt(outerOn, innerOn, mine.width)
      // A name at its arrow's line stands on no shape and on no connector's head; the rim's own places are clear of both.
      const atItsLine = at.outer !== arrow.outer
      const clear = atItsLine ? clearOfShapes(beyond, (inItsWay ??= inTheWay(of, (point) => toStage(parent.localToWorld(world.set(point.x, point.y, point.z)), camera, size))), runsAcross(outerOn, innerOn)) : beyond
      // Beyond its arrow, and clear of the homes of the plates before it (two connectors on one side of the shape).
      const home = clearOfPlates(clear, homes, at.side)
      homes.push(home)
      inView.push({ arrow, parent, y, shown: { presence, outerOn, innerOn, home, anchor: at.outer } })
    }
    return inView
  })

  /** The view the room's pass asked for in this frame, kept for the frame's own step, which draws exactly it. */
  const asked = useRef<InView[] | null>(null)
  /** What the stage's room is told of the plates in every pass: each drawn plate's key and home. */
  const [wish] = useState(() => () => {
    asked.current = view()
    return asked.current.flatMap(({ arrow, shown }) => (shown ? [{ key: arrow.key, home: shown.home }] : []))
  })
  const stands = arrows.length > 0
  // Said ONCE, for as long as there are arrows. A layout effect: no frame is drawn between the mount and the declaration, in which a plate would stand at its home and then move.
  useLayoutEffect(() => (stands ? declareOnDrawing('rim-plate', wish) : undefined), [stands, wish])
  // As the rim appears its arrows stand on the sides that face the camera at once: none is seen to change sides.
  useLayoutEffect(() => {
    if (stands) faceCamera(get().camera)
  }, [stands, get])

  useFrame(({ camera, size }) => {
    noteRimFrame()
    const plates: SeenPlate[] = []
    const lines: SeenLine[] = []
    // Reckoned here only in a frame in which the room's pass asked for nothing (no reading of the page: a stage without a size): there, and only there, a plate stands at its home.
    const inView = asked.current ?? view()
    asked.current = null
    for (const { arrow, parent, y, shown } of inView) {
      const mine = worn.get(arrow.key)
      const group = groups.get(arrow.key)
      if (!mine) continue
      // It goes with its layer: hidden, a ghost under the camera, under a solid sheet.
      if (!shown) {
        mine.plate.hide()
        if (group) group.visible = false
        continue
      }
      if (group) group.visible = true
      const { presence, outerOn, innerOn, home, anchor } = shown
      const stood = placedOnDrawing('rim-plate', arrow.key)
      const box = stood?.box ?? home
      const { uniforms } = mine.plate
      uniforms.anchor.value.set(anchor.x, y, anchor.z)
      uniforms.align.value.set(0.5, 0.5)
      uniforms.shiftPixels.value.set(box.x + box.width / 2 - outerOn.x, outerOn.y - (box.y + box.height / 2))
      setPlate(mine.plate, { pinned: 1, inWorld: 0, opacity: presence })
      mine.plate.show()
      // Where it stands, for whoever looks at the scene: pixels of the stage, y down.
      mine.plate.mesh.name = `inside-rim-plate:${arrow.key}`
      mine.plate.mesh.userData = { words: arrow.words, drawn: arrow.drawn, said: arrow.said, box, ...(stood ? { gave: stood.gave } : {}) }
      plates.push({ key: arrow.key, ...box, name: mine.name ?? undefined })
      // The arrow itself is the link: the connector drawn fading at its shape, or the rim's own shaft with its head and its line to a shape.
      const says = arrowHint(arrow)
      const reach = reaches.get(arrow.key)
      if (!reach) lines.push({ key: arrow.key, part: 'shaft', ax: outerOn.x, ay: outerOn.y, bx: innerOn.x, by: innerOn.y, words: says })
      const onStage = (point: Vec3): StagePoint => toStage(parent.localToWorld(world.set(point.x, point.y, point.z)), camera, size)
      lines.push(...tieEntries(arrow, reach, y, onStage, says))
    }
    // The head of an arrow that moves a selected shape wins over a link but on its name and ring; one that
    // lies there is drawn faint (`rimHit.ts`).
    const page = stageOnPage()
    const heads = page ? arrowHeads(visibleHandles(), page.toPage(0, 0)) : []
    seen.current = { plates, lines, heads }
    const faint = headsOnNames(heads, plates)
    if (faint.join() !== useRim.getState().faint.join()) useRim.setState({ faint })
    // The names of the shapes, the lines under them and the connectors' tags keep off the plates.
    setTextBoxes('doors', plates)
    // The view moved under a pointer that may be at rest, or the rim's own lines were laid anew under it (what
    // is drawn of a fading connector, some frames after a zoom rests). In the one frame that sees the view stand
    // again, and in the frame of the new lines, the scene looks where the pointer is, as a press would go down
    // there, and the rim says what it finds (`rimRest.ts`). The stage draws on demand: the frame in which the
    // view is seen to stand is asked for.
    if (latest.current.arrows.length === 0) return
    camera.updateMatrixWorld()
    const found = viewNow(watch, camera.matrixWorld.elements, camera.projectionMatrix.elements)
    if (found === 'moves') invalidate()
    // The sides that face the camera are chosen once the view stands with no button held: never while it moves, and not in a hand that has stopped turning it for a moment.
    if (found === 'moves') faced.current = false
    else if (!faced.current && !held.current) {
      faced.current = true
      faceCamera(camera)
    }
    const anew = laidAnewUnder(underWatch, underNow.current?.() ?? null)
    if (found !== 'rested' && !anew) return
    heardAtPointer()
    refreshHoverSoon()
    speak.current?.()
  })

  // With the rim gone (the diagram was left, a capture began) nothing keeps off where it stood.
  useEffect(
    () => () => {
      setTextBoxes('doors', [])
      useRim.setState({ hovered: null, faint: [], facing: null })
    },
    [],
  )

  // The cursor says what a press does: the ring's square and the arrow are taken hold of, the words lead somewhere.
  const shown = drag ? null : pointing
  useEffect(() => (shown ? showCursor(canvas, CURSORS[shown]) : undefined), [canvas, shown])
  // Pointing at a plate or an arrow says what a press does, and the faint dotted line that the app chooses, in
  // the canvas's own tooltip, as the chip's hint is: where the rim has the press, and nowhere else (`rimPoints`).
  useEffect(() => {
    let mine: string | null = null
    const clear = () => {
      if (mine !== null && canvas.title === mine) canvas.removeAttribute('title')
      mine = null
    }
    const at = (e: MouseEvent): StagePoint => {
      const rect = canvas.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    /** What the pointer is on, and what that says. */
    const pointedAt = (where: StagePoint): RimUnder | null => {
      const { plate, line } = rimAt(seen.current, where.x, where.y)
      const arrow = plate && latest.current.arrows.find((one) => one.key === plate.key)
      if (plate && arrow) return platePart(plate, where.x) === 'square' ? { key: arrow.key, on: 'square', words: arrow.listHint } : { key: arrow.key, on: 'link', words: arrow.hint }
      return line ? { key: line.key, on: 'arrow', words: line.words } : null
    }
    /** Where the pointer was last seen over the canvas with no button held. */
    let where: StagePoint | null = null
    const say = () => {
      const found = where ? pointedAt(where) : null
      // On an arrow's own line the arrow is what a press takes: the connection dots of its shape step aside there.
      setOnRimArrow(onArrowLine(found))
      const under = rimPoints(found, useRim.getState().hovered)
      setPointing(under?.on ?? null)
      const words = under?.words ?? null
      if (words === mine) return
      clear()
      // Something else may be speaking through the canvas already (the chip): it keeps the word.
      if (words !== null && !canvas.title) {
        canvas.title = words
        mine = words
      }
    }
    speak.current = say
    underNow.current = () => {
      const under = where ? pointedAt(where) : null
      return under && `${under.key} ${under.on} ${under.words}`
    }
    const onMove = (e: PointerEvent) => {
      underWatch.stirred = true
      moved.current = e.buttons === 0 ? e : null
      where = moved.current ? at(moved.current) : null
      say()
    }
    // The scene hears of a move after the canvas has (its events are the stage's, round the canvas): who has the
    // pointer is known a moment after where it is.
    const unheard = useRim.subscribe((now, before) => {
      if (now.hovered !== before.hovered) say()
    })
    // The stage's menu on a plate is the plate's list: the press and the menu are taken before the stage hears of them.
    const plateAt = (e: MouseEvent): SeenPlate | null => {
      if (e.target !== canvas) return null
      const where = at(e)
      return plateUnder(seen.current.plates, where.x, where.y)
    }
    const onDown = (e: PointerEvent) => {
      held.current = true
      if (e.button === 2 && plateAt(e)) e.stopPropagation()
    }
    const onMenu = (e: MouseEvent) => {
      const plate = plateAt(e)
      const arrow = plate ? latest.current.arrows.find((one) => one.key === plate.key) : undefined
      if (!arrow) return
      e.preventDefault()
      e.stopPropagation()
      openRimMenu(arrow.edgeId, arrow.end, { x: e.clientX, y: e.clientY }, arrow.words)
    }
    const onLeave = () => {
      underWatch.stirred = true
      moved.current = null
      where = null
      say()
    }
    const topmost = (x: number, y: number) => document.elementFromPoint(x, y)
    /**
     * The rim takes the pointer's place from an event of the canvas that leaves it at rest there: the event
     * stands as the scene's last, the scene looks there and the rim says what it finds. It is no move of the
     * pointer: what is laid anew under it afterwards is still looked at.
     */
    const take = (e: PointerEvent) => {
      moved.current = e
      where = at(e)
      get().internal.lastEvent.current = e
      refreshHoverSoon()
      say()
    }
    let soon = 0
    /**
     * A key rose, or a button on a thing of the page: what stood over the stage may have gone (Escape, a menu's
     * row) and who has the press may have turned (Space let go). In the next frame, the page laid, the scene
     * looks again where the rim knows the pointer at rest on the stage. Where it knows no place (the thing had
     * taken the pointer, and the page says nothing as it goes) the rim says nothing until the pointer moves.
     */
    const lookSoon = () => {
      cancelAnimationFrame(soon)
      soon = requestAnimationFrame(() => {
        if (!where || latest.current.arrows.length === 0 || !restsOnStage(moved.current, canvas, topmost)) return
        heardAtPointer()
        refreshHoverSoon()
        say()
      })
    }
    /**
     * A button rose or a press was cancelled. On the canvas, the pointer then at rest
     * on the stage: the rim takes its place from the rise itself, whatever the drag was (the moves of a held
     * button are the drag's and gave the rim none). On a thing of the page: that thing may go with the press.
     */
    const onRise = (e: PointerEvent) => {
      // A hand that turned the view has let go: the frame asked for here chooses the sides that face the camera.
      held.current = e.buttons !== 0
      if (!held.current) invalidate()
      if (e.target !== canvas) lookSoon()
      else if (latest.current.arrows.length > 0 && restsOnStage(e, canvas, topmost)) take(e)
    }
    /** The pointer comes over the canvas with no button held: a thing of the page that stood over the stage has gone from under it, or it comes in from a panel. Heard as a move is. */
    const onOver = (e: PointerEvent) => {
      if (latest.current.arrows.length > 0 && e.buttons === 0) take(e)
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    for (const type of COMES_OVER) canvas.addEventListener(type, onOver)
    // In the capture: a control of the stage that stops a rise still lets the rim hear it.
    for (const type of RISES) window.addEventListener(type, onRise, true)
    window.addEventListener('keyup', lookSoon)
    // Heard by the window after the scene has heard them on the stage: whoever asks for a look next (a press that
    // ended, a handle that came) has it made where the pointer is.
    for (const type of IN_WHOLE_PIXELS) window.addEventListener(type, heardAtPointer)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('contextmenu', onMenu, true)
    return () => {
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      for (const type of COMES_OVER) canvas.removeEventListener(type, onOver)
      for (const type of RISES) window.removeEventListener(type, onRise, true)
      window.removeEventListener('keyup', lookSoon)
      cancelAnimationFrame(soon)
      for (const type of IN_WHOLE_PIXELS) window.removeEventListener(type, heardAtPointer)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('contextmenu', onMenu, true)
      unheard()
      clear()
      setOnRimArrow(false)
      moved.current = null
      speak.current = null
      underNow.current = null
    }
  }, [canvas, get, heardAtPointer, underWatch])

  if (arrows.length === 0) return null
  const frame = trailOf(doc)[trailOf(doc).length - 1]
  const background = backgroundOf(doc)
  const dragged = drag ? arrows.find((arrow) => arrow.key === drag.key) : undefined
  // The line that follows an arrow in the hand over nothing begins where the arrow's name stands.
  const draggedFrom = dragged && (names.get(dragged.key) ?? dragged).inner
  const over = drag?.overId ? doc.nodes[drag.overId] : undefined
  const lit = selectionColor(background)
  // The pointer is on an arrow: its end at its shape shows the handle of a connector's end, which can be taken.
  const pointed = !drag && pointing === 'arrow' ? leaving.find((line) => line.key === hovered) : undefined
  const taken = pointed && endAtShape(pointed)
  // The end in the hand wears its dot where the arrow now meets a shape's outline, and at the pointer over nothing.
  const carriedLine = drag ? leaving.find((line) => line.key === drag.key) : undefined
  const heldAt = drag ? (carriedLine ? endAtShape(carriedLine) : drag.point) : null

  return (
    <group name="inside-rim">
      {arrows.map((arrow) => {
        const edge = frame?.edges[arrow.edgeId]
        if (!edge) return null
        return (
          <RimArrowView
            key={arrow.key}
            arrow={arrow}
            edge={edge}
            y={heightOf(doc, arrow)}
            background={background}
            hot={hovered === arrow.key || drag?.key === arrow.key}
            live={live}
            factory={factory}
            fading={leavesFading(leaving, arrow)}
            worn={worn}
            groups={groups}
            seen={seen}
            size={() => get().size}
            canvas={canvas}
          />
        )
      })}
      {/* The arrow in hand: over nothing a line follows the pointer from its name's place; the shape it would land on lights, and the arrow itself is drawn at that shape. */}
      {drag && dragged && draggedFrom && drag.point && !over && (
        <Line
          points={[
            [draggedFrom.x, heightOf(doc, dragged), draggedFrom.z],
            [drag.point.x, drag.point.y, drag.point.z],
          ]}
          color={lit}
          lineWidth={2}
          opacity={0.9}
          transparent
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
          renderOrder={PLATE_ORDER - 2}
          frustumCulled={false}
        />
      )}
      {heldAt && <EndDot at={heldAt} held />}
      {taken && <EndDot at={taken} held={false} />}
      {over && (
        <>
          <Line points={outlinePath(doc, over)} color={lit} lineWidth={8} opacity={0.28} transparent depthTest={false} depthWrite={false} toneMapped={false} renderOrder={PLATE_ORDER - 2} frustumCulled={false} />
          <Line points={outlinePath(doc, over)} color={lit} lineWidth={3} transparent depthTest={false} depthWrite={false} toneMapped={false} renderOrder={PLATE_ORDER - 1} frustumCulled={false} />
        </>
      )}
    </group>
  )
}

interface RimArrowViewProps {
  arrow: RimArrow
  edge: EdgeItem
  y: number
  background: Color
  hot: boolean
  /** The plate takes presses: with the Select tool. */
  live: boolean
  factory: boolean
  /** Its connector is drawn fading from its shape (`edges/leavesInside.ts`): that is its arrow, and the rim draws none of its own. */
  fading: boolean
  worn: Map<string, Worn>
  groups: Map<string, Group>
  seen: { current: Seen }
  size: () => { width: number; height: number }
  canvas: HTMLCanvasElement
}

function RimArrowView({ arrow, edge, y, background, hot, live, factory, fading, worn, groups, seen, size, canvas }: RimArrowViewProps) {
  const tone = resolveEdgeColor(edge, background)
  // The connector's width, read as pixels of the stage and never under a pixel and a half: a line thinner than
  // a pixel breaks into dots when the drawing is small.
  const width = Math.max(1.5, Math.min(4, Number(edge.style?.width) || 2))
  const dash = edge.style?.dash ?? 'solid'
  const epoch = useGraphicsEpoch()
  const [fonts, setFonts] = useState(plateFontsReady())
  const [resolution, setResolution] = useState(() => Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value))))
  const plate = useMemo(() => createPlate({ order: PLATE_ORDER, depthTest: false }), [])

  useEffect(() => {
    if (fonts) return
    let on = true
    void loadPlateFonts().then(() => {
      if (on) setFonts(true)
    })
    return () => {
      on = false
    }
  }, [fonts])
  // The plate is painted for the pixels of this screen: on another screen it is painted again.
  useFrame(() => {
    const now = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    if (now !== resolution) setResolution(now)
  })
  // Graphics that came back have lost what was painted.
  useEffect(() => {
    plate.forget()
  }, [plate, epoch])
  useEffect(() => {
    const entry: Worn = { plate, width: paintRimPlate(plate, { words: arrow.drawn, link: arrow.link, tone, background, hot, said: arrow.said !== null, resolution, fonts }), name: nameSpan(arrow.drawn, arrow.link) }
    worn.set(arrow.key, entry)
    invalidate()
  }, [plate, worn, arrow.key, arrow.drawn, arrow.link, arrow.said, tone, background, hot, resolution, fonts, epoch])
  useEffect(
    () => () => {
      worn.delete(arrow.key)
      plate.dispose()
    },
    [plate, worn, arrow.key],
  )

  // The plate and the arrow answer the scene's ray test themselves, where they were last drawn: before
  // everything real, and its plate and its shaft before the arrow that lifts a selected shape, but for that
  // arrow's head (`rimAhead`).
  const raycast = useMemo(
    () =>
      function (this: Object3D, raycaster: Raycaster, hits: Intersection[]): void {
        const camera = raycaster.camera
        if (!camera) return
        const ahead = rimAhead(seen.current, arrow.key, rayOnStage(raycaster.ray, camera, size()))
        if (ahead === null) return
        hits.push({ distance: ahead, point: raycaster.ray.origin.clone(), object: this })
      },
    [arrow.key, seen, size],
  )
  // A plate that goes away under the pointer is never told that the pointer left.
  useEffect(
    () => () => {
      if (useRim.getState().hovered === arrow.key) useRim.setState({ hovered: null })
    },
    [arrow.key],
  )

  const onPress = (e: ThreeEvent<PointerEvent>) => {
    const down = e.nativeEvent
    const rect = canvas.getBoundingClientRect()
    // What the press is on is asked where it WENT DOWN: one that comes up a little further on is still that part's.
    const plate = plateUnder(seen.current.plates, down.clientX - rect.left, down.clientY - rect.top)
    const part = plate?.key === arrow.key ? platePart(plate, down.clientX - rect.left) : 'arrow'
    const finger = down.pointerType === 'touch'
    // The arrow takes no tap: a finger never leaves by a slip.
    if (finger && part === 'arrow') return
    startRimDrag(e, {
      key: arrow.key,
      edgeId: arrow.edgeId,
      end: arrow.end,
      y,
      factory,
      onTap: (up) => {
        // The ring's square, and a finger anywhere on the plate: the list, under the plate.
        if (plate && (finger || part === 'square')) {
          const now = canvas.getBoundingClientRect()
          openRimMenu(arrow.edgeId, arrow.end, { x: now.left + plate.x, y: now.top + plate.y + plate.height + 4 }, arrow.words)
          return
        }
        // The link: out of this diagram, to the shape it is named for.
        goOutside({ edgeId: arrow.edgeId, end: arrow.end }, undefined, up, Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) >= 1)
      },
    })
  }

  // The rim's own arrow, where the connector itself is not drawn, runs along its side's way: in toward the drawing, or out away from it.
  const from = arrow.points === 'in' ? arrow.outer : arrow.inner
  const to = arrow.points === 'in' ? arrow.inner : arrow.outer
  const length = Math.hypot(to.x - from.x, to.z - from.z) || 1
  const dx = (to.x - from.x) / length
  const dz = (to.z - from.z) / length
  const head = Math.max(HEAD_LENGTH, width * 6)
  const dashes = dash === 'dashed' ? { dashed: true, dashSize: 12, gapSize: 9 } : dash === 'dotted' ? { dashed: true, dashSize: 3, gapSize: 7 } : { dashed: false }

  return (
    <>
      <group
        ref={(group) => {
          if (group) groups.set(arrow.key, group)
          else groups.delete(arrow.key)
        }}
        name={`inside-rim-arrow:${arrow.key}`}
        visible={false}
      >
        {!fading && (
          <>
            <Line
              points={[
                [from.x, y, from.z],
                [to.x - dx * head * 0.9, y, to.z - dz * head * 0.9],
              ]}
              color={tone}
              lineWidth={width}
              toneMapped={false}
              {...dashes}
            />
            <mesh geometry={HEAD} position={[to.x, y, to.z]} rotation={[0, Math.atan2(-dz, dx), 0]} scale={head}>
              <meshBasicMaterial color={tone} toneMapped={false} side={DoubleSide} />
            </mesh>
          </>
        )}
        {/* Said: a plain line to its shape. */}
        {arrow.tie && arrow.said !== null && !fading && (
          <Line
            key="said"
            points={[
              [arrow.inner.x, y, arrow.inner.z],
              [arrow.tie.x, y, arrow.tie.z],
            ]}
            color={tone}
            lineWidth={1.5}
            toneMapped={false}
          />
        )}
        {/* Not said: faint and dotted, to the shape chosen for it. */}
        {arrow.tie && arrow.said === null && !fading && (
          <Line
            key="chosen"
            points={[
              [arrow.inner.x, y, arrow.inner.z],
              [arrow.tie.x, y, arrow.tie.z],
            ]}
            color={tone}
            lineWidth={1.25}
            toneMapped={false}
            transparent
            opacity={CHOSEN_OPACITY}
            dashed
            dashSize={4}
            gapSize={8}
          />
        )}
      </group>
      <primitive object={plate.mesh} />
      {live && (
        <object3D
          name={`inside-rim-press:${arrow.key}`}
          raycast={raycast}
          onPointerDown={onPress}
          onPointerOver={(e: ThreeEvent<PointerEvent>) => {
            // Nothing behind a plate is pointed at while the pointer is on it.
            e.stopPropagation()
            useRim.setState({ hovered: arrow.key })
          }}
          onPointerOut={() => {
            if (useRim.getState().hovered === arrow.key) useRim.setState({ hovered: null })
          }}
        />
      )}
    </>
  )
}
