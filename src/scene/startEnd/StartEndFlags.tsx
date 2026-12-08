import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { LinearMipmapLinearFilter, Mesh, Vector3 } from 'three'
import type { Group, Object3D, ShaderMaterial } from 'three'
import { useRun } from '../../factory'
import { nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { flagBox, sizeForRoom } from '../../startEnd/flag/forms'
import type { FlagKind, FlagSize } from '../../startEnd/flag/forms'
import { FIRST_SEAT, flagSeats, NAME_SEATS } from '../../startEnd/flag/seats'
import type { FlagSeat } from '../../startEnd/flag/seats'
import { frameAt, motionInUse, phaseOf, untilNextStep, waves } from '../../startEnd/flag/wave'
import type { FlagChoice } from '../../startEnd/flag/choice'
import type { PointsOfShape } from '../../startEnd/points'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { flagChoice, useFlagChoice } from '../../ui/settings/startEndChoices'
import { pointsOnPage } from '../../ui/startEnd/onPage'
import { invalidate } from '../bridge'
import { seenAt, shapeIsDrawn } from '../breakpoints/BreakMarks'
import { HOLD_MS, MARK_ORDER, markCorners, markStands, sameView } from '../breakpoints/breakRules'
import type { Rest } from '../breakpoints/breakRules'
import { shownNameBox } from '../breakpoints/nameOf'
import { stageFrame } from '../factory/frame'
import { createPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { liesOn } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { lineScale } from '../factory/signRules'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { useGraphicsEpoch } from '../stageSurface'
import { plainThere, roomOnPage, unitAt } from './scaleThere'
import { neverCovered, shapeRooms } from './standsThere'
import type { StageSeen } from './standsThere'
import { flagPictures, paintFlag } from './startEndPaint'
import type { FlagLook } from './startEndPaint'

/**
 * The start flags and the end flags on the stage, like the flags of a race, flying a little in the wind: on
 * every shape that is a start point or an end point of the open diagram (`pointsOnPage`, the ONE
 * door to which shapes those are) a pole stands with its foot on the shape's north-west corner, at the height
 * of the shape's top, and its cloth flies to the right: green with a play sign for a start, chequered for an
 * end, both cloths on one pole for a shape that is both. At 100 per cent and nearer it has its table's size
 * (Large where the shape has room, Medium where it is small, and never larger than a person chose in Settings);
 * zoomed out it shrinks with its shape, at the drawing's own scale, a little flag still while its shape is 16
 * pixels across and a plain mark on a smaller one (./scaleThere.ts).
 * Flat and in 3D, upright, drawn over the names and the breakpoints' marks and under the handles, and taking
 * no pointer.
 *
 * A FLAG KEEPS OFF WHAT STANDS, NOTHING STEPS ASIDE FOR A FLAG. Of its own places, in their order
 * (src/startEnd/flag/seats.ts), it takes the first that is whole on the stage and clear of what it keeps off
 * (`seatOf`): no readable name, no wait's sign, no resting work, no breakpoint's mark, no warning mark or chip,
 * no flag placed before it, no line under a shape and no neighbour's shape. It says its own boxes to the
 * stage's book under `starts`, which is in no answer of the whole book (`textBoxes`).
 *
 * AND IT IS NEVER DRAWN OVER THE CAPTION'S PLATE OR THE LEGEND, which stand still on the page while a film's
 * camera moves the drawing under them: a place under one of them is no place of a flag, also while the view
 * moves, and a flag with no other place is not drawn in that drawing.
 *
 * AT REST A FLAG'S PLACE IS ASKED ANEW AT EVERY DRAWING, so the same drawing in the same view shows every flag
 * at the same place whatever happened before, and a flag is back on its north-west corner as soon as that is
 * free. Nothing a flag keeps off is placed by a flag, so a place asked anew turns nothing. While the view moves
 * a flag holds the place it has (names sweep over its places then); while a run plays it leaves a place only
 * when something comes to stand there. It is placed after the breakpoints' marks in the same drawing (this
 * component is mounted after theirs; both frames have one priority), so a breakpoint set on a flagged shape
 * moves the flag, never the mark.
 *
 * IT WAVES A LITTLE AND THE STAGE RESTS (src/startEnd/flag/wave.ts): the wave is four painted pictures
 * (./startEndPaint.ts); a flag is a stamp of one, and a step of the wave swaps the stamp's picture. A flag asks
 * for ONE drawing a step, by a timer, never for a drawing at every frame.
 *
 * A fact of the drawing, so it is in a picture and a film, standing still. A drawing with no start and no end,
 * and every drawing while "Shown" is "Never", has nothing of this in its scene (`takeDown`) and is asked no drawing.
 */

/** Over the names and both of the breakpoints' marks; under the cards of a run (95) and the handles. */
const FLAG_ORDER = MARK_ORDER + 2

const NO_POINTS: ReadonlyMap<ID, PointsOfShape> = new Map()

/** What a stamp shows where it is drawn: whose flag it is, at which of its places, over which point of the diagram, and which picture. */
interface Standing {
  shape: ID
  seat: number
  room: { width: number; height: number }
  /** The corner of the shape the pole stands on, on the stage's content; where the flag stands at its shape's name, the corner it falls back to. */
  place: Vector3
  picture: Plate | null
}

/** What a flag remembers from one drawing to the next: which of its places it took, its size, which cloths it flew and since when it stands. */
interface Stood {
  seat: number
  size: FlagSize
  kind: FlagKind
  since: number
}

/** The corners of `markCorners` a flag reads: north-west, south-west, (north-east, which is no place of a flag), south-east. */
const NORTH_WEST = 0
const SOUTH_WEST = 1
const SOUTH_EAST = 3
/** Which corner of `markCorners` the pole stands on at each of a flag's places; at its shape's name, the corner it falls back to. */
const CORNER_OF_SEAT = [NORTH_WEST, NORTH_WEST, NORTH_WEST, SOUTH_EAST, SOUTH_WEST, NORTH_WEST]
const NO_CORNERS = { northWest: null, southEast: null, southWest: null }

/**
 * Stands a stamp where its flag stands, as large as its room is there, at the moment it is drawn. On a corner the graphics card pins it to that
 * point of the diagram. At its shape's name it is fixed to the page where the name stands in THIS drawing (the
 * names are laid out after the flags choose their places), so that flag and name move as one.
 */
function standNow(standing: Standing, scene: Object3D): void {
  if (!standing.picture) return
  const { uniforms } = standing.picture
  const name = NAME_SEATS.has(standing.seat) ? shownNameBox(scene, standing.shape) : null
  const seat = name ? flagSeats(NO_CORNERS, name, standing.room)[standing.seat] : null
  if (seat) uniforms.anchor.value.set(seat.foot.x / stageFrame.width, 1 - seat.foot.y / stageFrame.height, 0)
  else uniforms.anchor.value.copy(standing.place)
  uniforms.pinned.value = seat ? 0 : 1
  // Stamps of one picture differ in size too: zoomed out each is drawn as small as the drawing is where it stands.
  uniforms.size.value.set(standing.room.width, standing.room.height)
}

/** One flag on the stage: a quad that takes its picture's material and hands the graphics card its own place as it is drawn. */
function newStamp(first: Plate): Mesh {
  const stamp = new Mesh(first.mesh.geometry, first.mesh.material)
  const standing: Standing = { shape: '', seat: FIRST_SEAT, room: { width: 0, height: 0 }, place: new Vector3(), picture: null }
  stamp.userData.standing = standing
  stamp.frustumCulled = false
  stamp.matrixAutoUpdate = false
  stamp.renderOrder = FLAG_ORDER
  stamp.raycast = first.mesh.raycast
  // Stamps of one picture share its material: each says where it stands at the moment it is drawn.
  stamp.onBeforeRender = (_renderer, scene) => {
    standNow(standing, scene)
    ;(stamp.material as ShaderMaterial).uniformsNeedUpdate = true
  }
  return stamp
}

/** What the flags are drawn with: a painted picture for every look in use, and the stamps that are in the scene. */
interface Drawing {
  pictures: Map<string, Plate>
  stamps: Mesh[]
}

/** The picture of a look: a plate of its own for each cloth, size and step of the wave, made when it is first asked for and painted once for the look. */
function pictureOf(made: Drawing, look: FlagLook): Plate {
  const key = `${look.kind}|${look.size}|${look.frame}|${look.plain}`
  let picture = made.pictures.get(key)
  if (!picture) {
    picture = createPlate({ order: FLAG_ORDER, depthTest: false })
    // Zoomed out a flag is drawn smaller than it is painted: its picture is smoothed down to that size.
    picture.texture.generateMipmaps = true
    picture.texture.minFilter = LinearMipmapLinearFilter
    picture.mesh.userData.shows = { kind: look.kind, size: look.size, frame: look.frame, plain: look.plain }
    made.pictures.set(key, picture)
  }
  paintFlag(picture, look)
  return picture
}

/** The stamp at a place of the list: made, and put on the stage, when the list is shorter. */
function stampAt(made: Drawing, root: Group, index: number, picture: Plate): Mesh {
  let stamp = made.stamps[index]
  if (!stamp) {
    stamp = newStamp(picture)
    stamp.name = `start-end:${index}`
    made.stamps.push(stamp)
    root.add(stamp)
  }
  return stamp
}

/**
 * Says where a flag stands from this drawing on, and shows it with its picture: its shape, its place among
 * `flagSeats`, the corner its pole stands on, and, for whoever looks (a test, a script), the room it takes on
 * the page (`userData.box`, as the names say theirs) and what it shows (`userData.shows`).
 */
function standAt(stamp: Mesh, picture: Plate, at: { shape: ID; seat: number; room: { width: number; height: number }; box: Box | null }, corner: Vector3): void {
  const standing = stamp.userData.standing as Standing
  standing.shape = at.shape
  standing.seat = at.seat
  standing.room = at.room
  standing.place.copy(corner)
  standing.picture = picture
  stamp.material = picture.mesh.material
  stamp.userData.box = at.box
  stamp.userData.shows = picture.mesh.userData.shows
  stamp.visible = true
}

/**
 * What a flag keeps off, as the last drawing had it. `never`: what is never covered where a place is clear of
 * it (`neverCovered`), and every flag placed before this one. `lines`: the lines under shapes, which a flag may
 * lie on where its shape has no place clear of them.
 */
interface KeptOff {
  never: Box[]
  lines: readonly Box[]
  /** The caption's plate and the legend: a place under one of them is no place of a flag. */
  plates: readonly Box[]
}

function keptOff(doc: ArchDocument, stage: StageSeen): KeptOff {
  return { never: neverCovered(doc, stage), lines: textBoxesOf('badges'), plates: [...textBoxesOf('caption'), ...textBoxesOf('legend')] }
}

/**
 * Which of its places a flag takes: the first, in their order, that is whole on the stage and clear of
 * everything. Where its shape has none, it gives up a step at a time: first it may hide a neighbour's shape,
 * then lie on a line under a shape; and only where every place lies on something that is never covered it
 * stands where it covers least (`markStands`, the one rule of a mark's place).
 *
 * `was` is the place it holds: none at rest, where its place is asked anew. With `fast` (the view moves) it
 * keeps that place while the stage's edge does not cut it; else (a run plays) while nothing it would keep off
 * at one of the three steps has come to stand there.
 */
function seatOf(seats: ReadonlyArray<FlagSeat | null>, off: KeptOff, neighbours: readonly Box[], frame: { width: number; height: number }, was: number | null, fast: boolean): number {
  const whole = (seat: FlagSeat | null): seat is FlagSeat => seat !== null && seat.box.x >= 0 && seat.box.y >= 0 && seat.box.x + seat.box.width <= frame.width && seat.box.y + seat.box.height <= frame.height
  const held = was === null ? null : (seats[was] ?? null)
  if (was !== null && fast && whole(held)) return was
  for (const kept of [[off.never, off.lines, neighbours], [off.never, off.lines], [off.never]]) {
    const clear = (seat: FlagSeat | null): boolean => whole(seat) && !kept.some((boxes) => boxes.some((other) => liesOn(seat.box, other)))
    if (was !== null && clear(held)) return was
    const first = seats.findIndex(clear)
    if (first >= 0) return first
  }
  return markStands(seats, [...off.never, ...off.lines], frame, was)
}

/** Hides the stamps of the list from a place on: the flags that are not drawn. */
function hideFrom(stamps: readonly Mesh[], first: number): void {
  for (let index = first; index < stamps.length; index++) stamps[index].visible = false
}

/** Takes every flag out of the scene and lets its pictures go: a drawing with no flag has nothing of this in it. */
function takeDown(made: Drawing, root: Group): void {
  for (const stamp of made.stamps) root.remove(stamp)
  for (const picture of made.pictures.values()) picture.dispose()
  made.stamps.length = 0
  made.pictures.clear()
}

/** The cloths a shape flies. */
function kindOf(points: PointsOfShape): FlagKind {
  if (points.start && points.end) return 'both'
  return points.start ? 'start' : 'end'
}

const place = new Vector3()

/** Whether the stage is drawn anyway: a run plays in AI factory, or Basic's data flow runs. */
function somethingPlays(): boolean {
  return useUI.getState().appMode === 'factory' ? useRun.getState().playing : useSim.getState().playing
}

/** What the flags remember from one drawing to the next. */
interface Memory {
  /** What each flag remembers of the last drawing it stood in. */
  stood: Map<ID, Stood>
  /** The view of the last drawing with a flag in it: the view moves where the next differs from it. */
  rested: Rest | null
  /** When the view last moved, by the wall clock. */
  movedAt: number
  /** Flat or 3D in the last drawing: a turn between them stands every flag anew. */
  viewed: string | null
  /** The one drawing a waving flag has asked for: at the wave's next step, or when the view has come to rest. */
  asked: ReturnType<typeof setTimeout> | null
}

/** The shapes that wear a flag in this drawing: none while "Shown" is "Never" (which shapes are points is not asked then) and while a diagram opens or closes. */
function pointsToFlag(shown: FlagChoice['shown'], inTransition: boolean): ReadonlyMap<ID, PointsOfShape> {
  return shown === 'never' || inTransition ? NO_POINTS : pointsOnPage()
}

/** A drawing with no flag: nothing of the flags is in the scene or in the book, and nothing is remembered. While a diagram opens or closes the flags are only hidden: they stand again in a moment, with the pictures they had. */
function standNone(made: Drawing, root: Group, memory: Memory, inTransition: boolean): void {
  if (inTransition) hideFrom(made.stamps, 0)
  else takeDown(made, root)
  memory.stood.clear()
  memory.rested = null
  setTextBoxes('starts', [])
}

/** How the view stands in this drawing against the last: whether it is moving (for `HOLD_MS` from its last change, as the breakpoints' frame reckons it) and whether it turned between flat and 3D. */
function viewNow(memory: Memory, { root, camera, size }: StageSeen, doc: ArchDocument, now: number): { moving: boolean; turned: boolean } {
  const rest: Rest = { stop: null, drawing: doc, names: [], view: [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements, ...root.matrixWorld.elements, size.width, size.height] }
  if (memory.rested !== null && !sameView(memory.rested, rest)) memory.movedAt = now
  memory.rested = rest
  const { viewMode } = useUI.getState()
  const turned = memory.viewed !== null && memory.viewed !== viewMode
  memory.viewed = viewMode
  return { moving: now - memory.movedAt < HOLD_MS, turned }
}

/**
 * Stands every flag of this drawing at its place with its picture, in the map's one order, and says their boxes
 * to the book. True where a flag waves by itself (it newly stands, or "Keeps waving"): the wave's next step is
 * then a drawing of the flags' own asking.
 */
function standFlags(made: Drawing, memory: Memory, stage: StageSeen, points: ReadonlyMap<ID, PointsOfShape>, chosen: FlagChoice, view: { moving: boolean; turned: boolean }, now: number): boolean {
  const { root, camera, size, scene } = stage
  const { doc } = useDoc.getState()
  const motion = motionInUse(chosen.motion, prefersReducedMotion(), useUI.getState().exporting)
  const plays = somethingPlays()
  const stirring = view.moving || plays
  const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value * 2)))
  const see = (node: NodeItem, top: number, corner: { x: number; z: number }) => seenAt(place.set(node.position.x + corner.x, top, node.position.z + corner.z), root, camera, size.width, size.height)

  const off = keptOff(doc, stage)
  const rooms = shapeRooms(doc, stage)
  const neighbours: Box[] = []
  const boxes: Box[] = []
  const shown = new Set<ID>()
  let used = 0
  let wavesAlone = false
  for (const [id, pointsOfShape] of points) {
    const node = doc.nodes[id]
    if (!node || !shapeIsDrawn(doc, node)) continue
    shown.add(id)
    const kind = kindOf(pointsOfShape)
    const was = memory.stood.get(id) ?? null
    const top = nodeStandingTopY(doc, node)
    const corners = markCorners(node)
    const seen = corners.map((corner) => see(node, top, corner))
    const across = seen.flatMap((corner) => (corner ? [corner.x] : []))
    const width = across.length > 0 ? Math.max(...across) - Math.min(...across) : 0
    // The drawing's own scale where the pole stands: zoomed out a flag shrinks with its shape, in every drawing.
    const northWest = corners[NORTH_WEST]
    const unit = unitAt(place.set(node.position.x + northWest.x, top, node.position.z + northWest.z), root, camera, size.width, size.height)
    // The size of the table follows the room the shape has at 100 per cent, in steps, up to the most a person chose, and only when the view has come to rest.
    const flagSize = was !== null && view.moving ? was.size : sizeForRoom(width / (lineScale(unit) || 1), was?.size ?? null, chosen.size)
    const room = roomOnPage(flagBox(flagSize, kind), unit, rooms.get(id))
    // On a shape that is very small on the page a flag is a plain mark, which does not wave.
    const plain = plainThere(rooms.get(id))
    const places = flagSeats({ northWest: seen[NORTH_WEST], southEast: seen[SOUTH_EAST], southWest: seen[SOUTH_WEST] }, shownNameBox(scene, id), room)
    const seats: (FlagSeat | null)[] = places.map((seat) => (seat && off.plates.some((plate) => liesOn(seat.box, plate)) ? null : seat))
    neighbours.length = 0
    for (const [other, box] of rooms) if (other !== id) neighbours.push(box)
    // At rest the place is asked anew; while the stage stirs the flag has a hold on the place it took.
    const over = seatOf(seats, off, neighbours, size, stirring ? (was?.seat ?? null) : null, view.moving)
    // A flag newly stands when its shape was no start and no end in the last drawing, when it flies another cloth, and when the view turned between flat and 3D.
    const since = was !== null && was.kind === kind && !view.turned ? was.since : now
    memory.stood.set(id, { seat: over, size: flagSize, kind, since })
    // Every place it has lies under the caption's plate or the legend: the flag is not drawn in this drawing.
    if (places[over] && !seats[over]) continue
    if (!plain && waves(now, motion, since, false)) wavesAlone = true
    const frame = plain ? 0 : frameAt(now, phaseOf(id), motion, since, stirring)

    const picture = pictureOf(made, { kind, size: flagSize, start: chosen.start, colour: chosen.colour, end: chosen.end, frame, resolution, plain })
    const corner = corners[CORNER_OF_SEAT[over]]
    const box = seats[over]?.box ?? null
    standAt(stampAt(made, root, used++, picture), picture, { shape: id, seat: over, room, box }, place.set(node.position.x + corner.x, top, node.position.z + corner.z))
    if (box) {
      boxes.push(box)
      // Every flag placed joins what the next one keeps off: the flags are placed in the map's one order.
      off.never.push(box)
    }
  }
  hideFrom(made.stamps, used)
  for (const id of memory.stood.keys()) if (!shown.has(id)) memory.stood.delete(id)
  root.userData.pictures = flagPictures()
  // Other boxes than before ask the book for one more drawing: whoever keeps off the flags lays out against the new ones.
  setTextBoxes('starts', boxes)
  return wavesAlone
}

/** Asks for the ONE next drawing the flags need: at the wave's next step where a flag waves by itself; else, where the view moved, when it has come to rest (the flags return to picture one, take the size of their room and their place anew). */
function askNext(memory: Memory, wavesAlone: boolean, moving: boolean, now: number): void {
  const wait = wavesAlone && !document.hidden ? untilNextStep(now) : moving ? HOLD_MS - (now - memory.movedAt) : null
  if (wait !== null) memory.asked = setTimeout(invalidate, wait + 1)
}

export function StartEndFlags() {
  const group = useRef<Group>(null)
  const drawing = useRef<Drawing | null>(null)
  const remembered = useRef<Memory>({ stood: new Map(), rested: null, movedAt: Number.NEGATIVE_INFINITY, viewed: null, asked: null })

  useEffect(() => {
    const root = group.current
    const memory = remembered.current
    const made: Drawing = { pictures: new Map(), stamps: [] }
    drawing.current = made
    return () => {
      drawing.current = null
      if (memory.asked !== null) clearTimeout(memory.asked)
      setTextBoxes('starts', [])
      if (root) takeDown(made, root)
    }
  }, [])

  // What a 2D canvas holds can be emptied with the graphics context: every picture is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    const pictures = drawing.current?.pictures
    if (!pictures || pictures.size === 0) return
    for (const picture of pictures.values()) picture.forget()
    invalidate()
  }, [graphics])

  // Nothing else draws a frame when a choice of Settings changes, when a run or the data flow stops (the flags return to picture one), or when the window comes to the front again. Not as the stage is made: a drawing with no flag is asked nothing.
  const choice = useFlagChoice()
  const runPlays = useRun((s) => s.playing)
  const flowPlays = useSim((s) => s.playing)
  const mounted = useRef(false)
  useEffect(() => {
    if (mounted.current) invalidate()
    mounted.current = true
  }, [choice, runPlays, flowPlays])
  useEffect(() => {
    document.addEventListener('visibilitychange', invalidate)
    return () => document.removeEventListener('visibilitychange', invalidate)
  }, [])

  // After the breakpoints' marks have taken their places in this drawing (the same priority, mounted before this).
  useFrame(({ camera, size, scene }) => {
    const root = group.current
    const made = drawing.current
    if (!root || !made) return
    const memory = remembered.current
    if (memory.asked !== null) clearTimeout(memory.asked)
    memory.asked = null
    const chosen = flagChoice()
    const inTransition = useUI.getState().diagramTransition !== null
    const points = pointsToFlag(chosen.shown, inTransition)
    if (points.size === 0) return standNone(made, root, memory, inTransition)
    const now = performance.now()
    const stage: StageSeen = { scene, root, camera, size }
    const view = viewNow(memory, stage, useDoc.getState().doc, now)
    askNext(memory, standFlags(made, memory, stage, points, chosen, view, now), view.moving, now)
  }, -1)

  return <group ref={group} />
}
