import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color as ThreeColor, Vector3 } from 'three'
import type { Color, ID, Vec3 } from '../../model/types'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow, fadeRamp, laidOrder, layOnce, laysOnce, STEPPED_BACK_BIAS, steppedBack } from './fade'
import type { EdgeFade } from './fade'
import { glowPaint, glowWidth, haloPaint, haloStrength, haloWidth, paintGlow, paintHalo, tuneHaloMaterial } from './glow'
import type { LineRamp } from './layout'
import { setChevrons, setPiecesAfter, setPiecesBefore, setPixelSize, setRamp, setRoundDots, setSquareJoints, setTwoLines, tuneLineMaterial } from './lineMaterial'
import type { EdgeLineMaterial, EdgeLineObject } from './lineMaterial'
import { drawnDashes, eachOfTwo, TIE_BAR, TIE_CHEVRON, TIE_DOT, TIE_HEAD, TIE_PX, tieDashes, tieEndRoom, tieWidth, twoLinesNow } from './look'
import type { DashPattern, TwoLines } from './look'
import { marchedInto } from './march'
import { dashesInPicture, pictureDot, widthInPicture } from './pictureLine'
import { legsOfWay, linesGlow, noteTieLegs, shortLastLeg } from './run'
import type { EdgeTie } from './run'
import { worldPerPixel } from './screen'
import { paintTint, tintMemo } from './tint'

/**
 * Depth bias of a halo: behind the line of every connector (theirs begin at twice this), so a halo never lies
 * on a line that crosses it, and just in front of what lies level with its own line.
 */
const HALO_DEPTH_BIAS = -1

/**
 * A tie lies where a halo lies, and is laid down before every halo: the first of the see-through parts of the
 * connectors (fade.ts), so the halo of a glow is drawn on it and the line of every connector over both.
 */
const TIE_DEPTH_BIAS = HALO_DEPTH_BIAS
export const TIE_ORDER = FADED_ORDER.halo - 1

/**
 * While the line of any connector glows a tie is nearer than the line of every connector:
 * a line that glows is heavier, and it covered the chevrons under it. Its depth bias is then past the
 * line and the arrowheads of every connector (theirs end at -24, EdgeMesh.tsx) and short of every label (-28),
 * and it is laid down after every see-through line and before the labels' plates. With nothing glowing it lies
 * as ever, under the lines, which run through its chevrons and read well.
 */
export const TIE_NEAR_BIAS = -26
export const TIE_NEAR_ORDER = FADED_ORDER.line + 0.5

/** What a tie is drawn with (look.ts `tieInk`): the diagram's ink, and the tone of a wait that never ends. */
export interface TieInk {
  ink: Color
  never: Color
}

/** The tie of what work waits for along a connector, as its line is given it. */
export interface EdgeLineTie {
  /** The tie this frame, read every frame (run.ts `edgeTie`); null while the connector carries none. */
  now: () => EdgeTie | null
  /** The whole way of the connector as pairs of points, from its source to its target: [from, to, from, to, …]. */
  way: readonly Vec3[]
  ink: TieInk
  /** What makes the tie faint: its layers, as the work on them. Never what is lit: a tie does not step back. */
  fade: EdgeFade
  /** Whose it is, said with its legs (run.ts `tieLegs`): the connector's id, or the id of the stage's tie. */
  id?: ID
}

export interface EdgeLineProps {
  /** The visible line as pairs of points: [from, to, from, to, …]. At least one pair. */
  segments: readonly Vec3[]
  color: Color
  /** Width in world units. */
  width: number
  dash: DashPattern | null
  /** A point of the connector, where the size of a screen pixel is measured. */
  anchor: Vec3
  /** Depth bias, so connectors that cross at the same height do not fight over the crossing. */
  depthBias: number
  /** What makes the connector faint: being out of focus, the dive through its layers, something else being lit. */
  fade: EdgeFade
  /** How strongly the connector glows on the screen right now, 0 … 1, read every frame (glow.ts). */
  glow: () => number
  /** The colour of the line at the height of its glow; null for a line that keeps its colour (glow.ts). */
  glowColor: Color | null
  /**
   * The colour of the halo the line has while it glows: the connector's own, at full strength. Null while the
   * connector has no halo to draw: one that has not glowed, and every connector in Basic (glow.ts).
   */
  halo: Color | null
  /**
   * The colour the lens gives the line right now, read every frame: the colour of the connector's group, or
   * for a line that is a mark the mark's. Null while the lens has none for it (tint.ts).
   */
  tint: () => Color | null
  /** The colour the lens gives the halo right now, read every frame; null while it has none (tint.ts). */
  haloTint: () => Color | null
  /**
   * The least width the line is drawn at, in pixels of the screen (look.ts, `leastLinePx`): one figure for every
   * line in Basic; in AI factory less for a connector thinner than the usual one, selected or not.
   */
  least: number
  /**
   * The tie of what work waits for along the connector (ai-factory-toc.md T2.2): a third line of its own, under
   * the halo and the line, which are drawn exactly as they are without it. Absent while the connector has none
   * to draw: one that has carried none in this run, and every connector in Basic.
   */
  tie?: EdgeLineTie | null
  /**
   * How the line fades along its length (layout.ts): a connector of which one end is shown. Absent or null, as
   * for every other line: not at all.
   */
  ramp?: LineRamp | null
  /** How far into its dash pattern the line begins (layout.ts): at its beginning unless told. */
  dashOffset?: number
  /** Whether its dashes travel from its beginning to its end while the march steps (march.ts): not unless told. */
  travels?: boolean
  /**
   * The pair this line is drawn as (look.ts, `twoLines`): a connector that means trust. `width` is then the width
   * it has as one line, which it is again where the pair would be too narrow on the screen to read as two.
   * Absent or null, as for every other line: one line. A line that fades along its length is one line too.
   */
  two?: TwoLines | null
}

function noRaycast(): null {
  return null
}

/**
 * drei's Line disposes its material together with every geometry it replaces, and three.js then sets the
 * material up again on the next frame: once a step for every connector whose route changes while its shapes
 * are dragged. The material is the line's for as long as the line stands, so it is let go once, when the line
 * goes: what this answers gives the material its own `dispose` back, and drei then asks for it.
 */
function keepMaterial(material: EdgeLineMaterial): () => void {
  const dispose = material.dispose
  material.dispose = () => {}
  return () => {
    material.dispose = dispose
  }
}

export interface TieLineProps {
  tie: EdgeLineTie
  /** The width of the connector the tie lies under, in world units, and the least it is drawn at in pixels: the tie is wider than its halo. A way of its own has none: 0. */
  width: number
  least: number
  /** A point of the way, where the size of a screen pixel is measured. */
  anchor: Vec3
  /** Drawn over whatever stands in front of it: an arc and a stub, which no connector carries. */
  over?: boolean
  /** A stub: only the first piece of the way is drawn, this many pixels of the screen long at every zoom. */
  stub?: number
  /**
   * For a stub: where it begins, as a shift from the start of its way in world units, written into `shift` (which
   * comes in as no shift at all); asked every frame with a way to see where a point of the diagram stands in the
   * frame (`see`) and the size of a pixel there. Absent: at the way's start. Whoever draws stubs knows what
   * stands at their start (the sign of the shape and its words) and begins them clear of it, at the shape.
   */
  stubFrom?: (see: SeeOnStage, pixel: number, shift: { x: number; y: number; z: number }) => void
}

/** Where a point of the diagram is seen in the frame in hand, in pixels of the stage, written into `into`; false behind the camera. */
export type SeeOnStage = (x: number, y: number, z: number, into: { x: number; y: number }) => boolean

const seen = new Vector3()
const stubShift = { x: 0, y: 0, z: 0 }
const stubSeenFrom = { x: 0, y: 0 }
const stubSeenTo = { x: 0, y: 0 }

/**
 * The most a stub is lengthened in the world to be seen at its length: a way that runs nearly along the line of
 * sight stays short on the screen rather than becoming a spear through the diagram.
 */
const STUB_STRETCH_MOST = 3

/**
 * How long a stub is in the world so that it is SEEN `px` pixels long (T2.4: "a stub of 24 px"): it begins at
 * `at` and runs along `unit`. `pixel` is what a pixel measures at the start of its way, across the line of sight:
 * right for a piece that lies level with the screen there, and short for one that runs partly away from the
 * camera, or that begins nearer to it or further off (it may stand beside its way, and a camera with a lens sees
 * that place at another size). So the length is taken from where its two ends are seen in this frame.
 */
function stubLong(see: SeeOnStage, at: Vec3, unit: readonly [number, number, number], px: number, pixel: number): number {
  const level = px * pixel
  if (!(level > 0) || !see(at.x, at.y, at.z, stubSeenFrom)) return level > 0 ? level : 0
  let long = level
  // Twice is enough through a lens, where the length seen is not quite in proportion; once without one.
  for (let round = 0; round < 3; round++) {
    if (!see(at.x + unit[0] * long, at.y + unit[1] * long, at.z + unit[2] * long, stubSeenTo)) break
    const shown = Math.hypot(stubSeenTo.x - stubSeenFrom.x, stubSeenTo.y - stubSeenFrom.y)
    if (!(shown > 1e-6)) break
    long = Math.min(level * STUB_STRETCH_MOST, Math.max(level / STUB_STRETCH_MOST, (long * px) / shown))
  }
  return long
}

/** Where the points of a way are seen in a frame, x then y; as many as the longest way asked for so far. */
let seenWay = new Float64Array(128)

/** A number of a line's geometry, written where it has changed: the pieces of a stub are sized every frame. */
type LineNumbers = ReturnType<EdgeLineObject['geometry']['getAttribute']>

function writeNumbers(numbers: LineNumbers | undefined, index: number, x: number, y?: number, z?: number): void {
  if (!numbers || !('setX' in numbers) || index >= numbers.count) return
  if (numbers.getX(index) === Math.fround(x) && (y === undefined || numbers.getY(index) === Math.fround(y)) && (z === undefined || numbers.getZ(index) === Math.fround(z))) return
  numbers.setX(index, x)
  if (y !== undefined) numbers.setY(index, y)
  if (z !== undefined) numbers.setZ(index, z)
  if ('data' in numbers) numbers.data.needsUpdate = true
  else numbers.needsUpdate = true
}

/** What the line of a tie keeps of how its pieces are laid: for which geometry, toward which end, and how many of them the last frame cut or left out. */
interface TieLaid {
  geometry: object | null
  toward: 'from' | 'to'
  touched: number
}

/** Less of a way than this, in world units, is nothing to cut. */
const CUT_LEAST = 1e-6

/**
 * Ends the line of a tie short of the end the tie runs to: `short` whole pieces of its way are not drawn (a
 * last leg too short to be one, run.ts `shortLastLeg`), and at the least `cut` world units of the way are not
 * (what the arrowhead and the bar stand on: the chevrons would show beside the arrowhead's point). The pieces
 * of the line are laid so that those at that end come last, whichever way the connector runs: pieces that are
 * not drawn are then simply not counted, and the last one that is drawn ends where the cut falls, its dashes
 * with it. `reaches` is how far along the way each piece begins, and at its last place how long the way is.
 * Everything is written only where it has changed, and put back when the cut moves or goes.
 */
function layTieLine(object: EdgeLineObject, way: readonly Vec3[], reaches: Float64Array, laid: TieLaid, toward: 'from' | 'to', short: number, cut: number): void {
  const geometry = object.geometry
  const pieces = way.length >> 1
  const starts = geometry.getAttribute('instanceStart')
  const finishes = geometry.getAttribute('instanceEnd')
  if (!starts || !finishes || starts.count !== pieces || pieces === 0) return
  if (laid.geometry !== geometry) {
    // A new line for a new way: its pieces are as they were made, from the way's start to its end.
    laid.geometry = geometry
    laid.toward = 'to'
    laid.touched = 0
  }
  let gone = Math.max(0, Math.min(pieces, short))
  let left = cut - (toward === 'to' ? reaches[pieces] - reaches[pieces - gone] : reaches[gone])
  while (gone < pieces && left > CUT_LEAST) {
    const piece = toward === 'to' ? pieces - 1 - gone : gone
    const long = reaches[piece + 1] - reaches[piece]
    if (left < long - CUT_LEAST) break
    left -= long
    gone++
  }
  const trim = gone < pieces && left > CUT_LEAST ? left : 0
  const touched = gone > 0 || trim > 0 ? Math.min(pieces, gone + 1) : 0
  const dirty = laid.toward !== toward ? pieces : Math.max(laid.touched, touched)
  const from = geometry.getAttribute('instanceDistanceStart')
  const to = geometry.getAttribute('instanceDistanceEnd')
  for (let slot = pieces - dirty; slot < pieces; slot++) {
    const piece = toward === 'to' ? slot : pieces - 1 - slot
    const a = way[piece * 2]
    const b = way[piece * 2 + 1]
    let ax = a.x
    let ay = a.y
    let az = a.z
    let bx = b.x
    let by = b.y
    let bz = b.z
    let begins = reaches[piece]
    let stops = reaches[piece + 1]
    if (trim > 0 && slot === pieces - 1 - gone) {
      const share = trim / (stops - begins)
      if (toward === 'to') {
        bx -= (b.x - a.x) * share
        by -= (b.y - a.y) * share
        bz -= (b.z - a.z) * share
        stops -= trim
      } else {
        ax += (b.x - a.x) * share
        ay += (b.y - a.y) * share
        az += (b.z - a.z) * share
        begins += trim
      }
    }
    writeNumbers(starts, slot, ax, ay, az)
    writeNumbers(finishes, slot, bx, by, bz)
    writeNumbers(from, slot, begins)
    writeNumbers(to, slot, stops)
  }
  laid.toward = toward
  laid.touched = touched
  if (geometry.instanceCount !== pieces - gone) geometry.instanceCount = pieces - gone
}

/** Where a part of a tie lies among the connectors this frame: its depth bias and its turn to be drawn. */
function lieAt(part: EdgeLineObject, bias: number, order: number): void {
  if (part.material.polygonOffsetUnits !== bias) part.material.polygonOffsetUnits = bias
  if (part.renderOrder !== order) part.renderOrder = order
}

/** The way a piece runs, as a unit: from `a` toward `b`; east for two points that are one. */
function unitFrom(a: Vec3, b: Vec3): [number, number, number] {
  const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  return length > 1e-9 ? [(b.x - a.x) / length, (b.y - a.y) / length, (b.z - a.z) / length] : [1, 0, 0]
}

/**
 * How much of a tie its layers leave, 1 … 0. Nothing of what work waits for is drawn on a layer that is a ghost
 * or not revealed (ai-factory-toc.md T2.4): the tie is gone by the time one of its layers is a ghost and comes
 * back as that layer turns solid, as the words on a connector do, while the connector itself stays as a ghost.
 */
function tieSolid(fade: EdgeFade): number {
  const of = (layer: ID): number => {
    const solid = (layerPresence(layer) - GHOST_THRESHOLD) / (1 - GHOST_THRESHOLD)
    return solid >= 1 ? 1 : solid > 0 ? solid : 0
  }
  return Math.min(of(fade.layers.source), of(fade.layers.target))
}

/** Where a tie ends, at either end of its connector's way: the point, and the way the line runs into it. */
interface TieEnds {
  from: { at: Vec3; into: Vector3 }
  to: { at: Vec3; into: Vector3 }
}

function tieEnds(way: readonly Vec3[]): TieEnds | null {
  const count = way.length
  if (count < 2) return null
  const first = way[0]
  const last = way[count - 1]
  const into = (a: Vec3, b: Vec3): Vector3 => new Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
  return { from: { at: first, into: into(way[1], first) }, to: { at: last, into: into(way[count - 2], last) } }
}

/** The mark at the end of a tie is one piece of line, this long before it is sized: placed, turned and sized every frame. The arrowhead is another. */
const MARK_PIECE: Array<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
]
const MARK_RUNS = new Vector3(1, 0, 0)
/** The piece of line a dot is drawn as, as a share of the tie's width: its round ends make the dot. */
const DOT_PIECE = 0.1

/**
 * The tie of what work waits for along a connector (ai-factory-toc.md T2.2, T2.4, and what the pictures settled
 * there): a line of its own along the whole way of the connector, in the diagram's ink, 10 px wide on the
 * screen at every zoom and wider than the halo of the connector's glow, in dashes that are chevrons. They point
 * at what holds the work up and travel there as the run says (`travel`), and the tie ends there in an arrowhead
 * of its own ink whose point touches a bar, or in a dot when somebody is at work on
 * what the work waits for. A wait that never ends is in the tone "bad". The chevrons end where the arrowhead
 * begins. A last leg that is too short on the stage to hold its mark and one whole chevron is not drawn as a
 * leg: the mark stands at the shape's edge.
 *
 * It is laid down under the halo and under the line and the arrowheads of every connector, and it touches
 * neither: a connector with a tie glows and takes the colour of its lens exactly as one without. Only while the
 * line of a connector glows it is nearer than the lines (`TIE_NEAR_BIAS`). It does not
 * step back with its connector (the signs never decide what is lit, and are drawn at full strength on what a
 * lens or a view has stepped back); it fades with its layers, and on a layer that is a ghost or not revealed
 * it is not there. Nothing here is pointed at: the connector's own target is (EdgeHit).
 *
 * The same line is what the stage draws where no connector ties the two (scene/factory/WaitTies.tsx): an arc,
 * which is a way of its own that tests no depth (`over`), and a stub toward an end that is not on the stage,
 * which is one straight line kept `stub` pixels long on the screen at every zoom, as it is seen. A stub is two
 * pieces that follow on: its head, the last chevron, which is held whole at its end, and its body before it,
 * whose chevrons travel toward the head as every tie's do.
 */
export function TieLine({ tie, width, least, anchor, over = false, stub, stubFrom }: TieLineProps) {
  const line = useRef<EdgeLineObject>(null)
  const mark = useRef<EdgeLineObject>(null)
  const tip = useRef<EdgeLineObject>(null)
  const { now, way, ink, fade } = tie
  const stubbed = stub !== undefined && way.length >= 2
  // A stub is the first piece of its way alone, from where it begins: one unit long, sized every frame to its
  // length on the screen, and cut in two where its head begins (the share of a tie of 10 px until a frame says).
  const unit = useMemo(() => (stubbed ? unitFrom(way[0], way[1]) : null), [way, stubbed])
  const points = useMemo(() => {
    if (!unit) return way.map((p): [number, number, number] => [p.x, p.y, p.z])
    const body = stub !== undefined && stub > 0 ? Math.max(0, 1 - (TIE_PX * TIE_CHEVRON) / stub) : 0
    const cut: [number, number, number] = [unit[0] * body, unit[1] * body, unit[2] * body]
    return [[0, 0, 0], cut, cut, unit] as Array<[number, number, number]>
  }, [way, unit, stub])
  const ends = useMemo(() => tieEnds(way), [way])
  // How far along the way each of its pieces begins, and at the last place how long the way is.
  const reaches = useMemo(() => {
    const pieces = way.length >> 1
    const at = new Float64Array(pieces + 1)
    for (let i = 0; i < pieces; i++) {
      const a = way[i * 2]
      const b = way[i * 2 + 1]
      at[i + 1] = at[i] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    }
    return at
  }, [way])
  const laid = useMemo<TieLaid>(() => ({ geometry: null, toward: 'to', touched: 0 }), [])
  const paint = useMemo(() => ({ ink: new ThreeColor(ink.ink), never: new ThreeColor(ink.never) }), [ink.ink, ink.never])
  // Where it runs on the stage is said for as long as it is drawn, and no longer (run.ts `tieLegs`).
  const said = useMemo(() => ({}), [])
  useEffect(() => () => noteTieLegs(said, null), [said])

  // Both are see-through things of the scene from the start, drawn after everything solid and writing no depth:
  // the line of a connector, which is solid, then lies over its tie wherever the two are drawn.
  useLayoutEffect(() => {
    for (const object of [line.current, mark.current, tip.current]) {
      if (!object) continue
      tuneLineMaterial(object.material)
      object.material.transparent = true
      object.material.depthWrite = false
      // What no connector carries is drawn over the shapes it runs between, as the plates of the run are.
      object.material.depthTest = !over
      object.visible = false
    }
  }, [over])

  useFrame(({ camera, size }) => {
    const object = line.current
    const end = mark.current
    const point = tip.current
    if (!object || !end || !point) return
    const tied = now()
    const alpha = tied ? fadeNow(fade) * tieSolid(fade) : 0
    object.visible = tied !== null && !fadedOut(alpha)
    end.visible = object.visible && tied !== null && tied.end !== null && ends !== null
    point.visible = end.visible && tied !== null && tied.end === 'bar'
    if (!tied || !object.visible) {
      noteTieLegs(said, null)
      return
    }
    const pixel = worldPerPixel(camera, size.height, anchor)
    const resting = Math.max(width, least * pixel)
    const wide = tieWidth(haloWidth(glowWidth(resting, 1), resting, pixel), pixel)
    const colour = tied.never ? paint.never : paint.ink
    // Nearer than the line of every connector while one of them glows; under them, as ever, while none does.
    const near = linesGlow()
    const bias = near ? TIE_NEAR_BIAS : TIE_DEPTH_BIAS
    const order = near ? TIE_NEAR_ORDER : TIE_ORDER
    lieAt(object, bias, order)
    lieAt(end, bias, order)
    lieAt(point, bias, order)
    const material = object.material
    // Faint with its layers, it is see-through by that much, and its pieces must then not overlap.
    setSquareJoints(material, fadeMaterial(material, alpha))
    material.transparent = true
    material.depthWrite = false
    if (!material.color.equals(colour)) material.color.copy(colour)
    const dashes = tieDashes(wide, tied.toward, tied.travel)
    material.linewidth = wide
    material.dashSize = dashes.dash
    material.gapSize = dashes.gap
    material.dashOffset = dashes.offset
    setChevrons(material, dashes.slant)
    setPixelSize(material, pixel)
    // Where a point of the diagram is seen in this frame, in pixels of the stage.
    const parent = object.parent
    const see: SeeOnStage = (x, y, z, into) => {
      seen.set(x, y, z)
      if (parent) seen.applyMatrix4(parent.matrixWorld)
      seen.project(camera)
      if (!(seen.z > -1 && seen.z < 1)) return false
      into.x = (seen.x * 0.5 + 0.5) * size.width
      into.y = (0.5 - seen.y * 0.5) * size.height
      return true
    }
    if (stubbed && unit) {
      // `stub` pixels long from where it begins. Its dashes are measured in the world, as every tie's: the
      // lengths its pieces have this frame are written into the line's own distances, which the pattern is laid
      // along (a scale on the dashes instead would also stretch the reach of a piece past its ends, which is
      // in world units, and the pattern would run through hundreds of dashes there).
      // It ends where it ends: a dashed piece reaches half its width past both ends for the bends of a longer
      // line (lineMaterial.ts, correction 3), and the pattern runs on into that reach: on a stub, which has no
      // bend, that was the arm tips of one chevron more past its end and 10 px more of length.
      setSquareJoints(material, true)
      stubShift.x = stubShift.y = stubShift.z = 0
      if (stubFrom) {
        stubFrom(see, pixel, stubShift)
        if (!Number.isFinite(stubShift.x) || !Number.isFinite(stubShift.y) || !Number.isFinite(stubShift.z)) stubShift.x = stubShift.y = stubShift.z = 0
      }
      object.position.set(way[0].x + stubShift.x, way[0].y + stubShift.y, way[0].z + stubShift.z)
      // As long as it is seen: where it stands this frame, along the way it runs (not level with the screen in 3D).
      const long = stubLong(see, object.position, unit, stub ?? 0, pixel)
      object.scale.setScalar(long)
      // A stub ends in a whole chevron (T2.4), at rest and while the run plays, and its
      // chevrons travel toward what holds the work up as every tie's do (T2.2, T2.7). So it is two pieces. Its
      // head is the last chevron with the reach of its arms behind it, and is held: the tip of that dash on the
      // stub's end. Its body is what is before the head, and its pattern moves on with the run: a chevron comes
      // in at the shape and goes in under the arms of the head, whose notch stays clear. At rest the two are one
      // pattern, the picture a stub has always had.
      const reach = Math.min((Math.abs(dashes.slant) * wide) / 2, Math.max(0, long - dashes.dash))
      const head = Math.min(long, dashes.dash + reach)
      const body = long - head
      material.dashOffset = dashes.offset - (long - dashes.dash)
      // The head's own distances begin where its dash then begins at the reach of its arms, whatever the travel.
      const headFrom = -material.dashOffset - reach
      const geometry = object.geometry
      writeNumbers(geometry.getAttribute('instanceDistanceEnd'), 0, body)
      writeNumbers(geometry.getAttribute('instanceDistanceStart'), 1, headFrom)
      writeNumbers(geometry.getAttribute('instanceDistanceEnd'), 1, headFrom + head)
      // Where the one piece ends and the other begins, in units of the stub's length.
      const share = long > 0 ? body / long : 0
      writeNumbers(geometry.getAttribute('instanceEnd'), 0, unit[0] * share, unit[1] * share, unit[2] * share)
      writeNumbers(geometry.getAttribute('instanceStart'), 1, unit[0] * share, unit[1] * share, unit[2] * share)
      // Where it runs on the stage: one leg, from where it begins to the tip of its head.
      const from = object.position
      const first = see(from.x, from.y, from.z, stubSeenFrom)
      const far = see(from.x + unit[0] * long, from.y + unit[1] * long, from.z + unit[2] * long, stubSeenTo)
      seenWay[0] = first ? stubSeenFrom.x : Number.NaN
      seenWay[1] = first ? stubSeenFrom.y : Number.NaN
      seenWay[2] = far ? stubSeenTo.x : Number.NaN
      seenWay[3] = far ? stubSeenTo.y : Number.NaN
      noteTieLegs(said, legsOfWay(tie.id ?? '', seenWay, 2, wide / pixel / 2, 'to', 0))
    } else {
      // Where it runs on the stage: its whole way as it is seen, and the room of the mark at its end.
      if (seenWay.length < way.length * 2) seenWay = new Float64Array(way.length * 2)
      for (let i = 0; i < way.length; i++) {
        const point = way[i]
        const there = see(point.x, point.y, point.z, stubSeenFrom)
        seenWay[i * 2] = there ? stubSeenFrom.x : Number.NaN
        seenWay[i * 2 + 1] = there ? stubSeenFrom.y : Number.NaN
      }
      const reach = tied.end === null || !ends ? null : ((tied.end === 'bar' ? TIE_BAR.across : TIE_DOT) * wide) / pixel / 2
      // What the mark takes of the last leg, and the least that leg is long to be drawn as one.
      const room = tied.end === null || !ends ? undefined : tieEndRoom(tied.end, wide / pixel)
      noteTieLegs(said, legsOfWay(tie.id ?? '', seenWay, way.length, wide / pixel / 2, tied.toward, reach, room))
      // The chevrons end where the arrowhead begins, and a last leg that is too short is not drawn at all.
      const short = room ? shortLastLeg(seenWay, way.length, tied.toward, room.least) : 0
      layTieLine(object, way, reaches, laid, tied.toward, short, room && tied.end === 'bar' ? room.along * pixel : 0)
    }
    if (!end.visible || !ends) return
    // The mark at its end: one short piece of line across the tie's own, a bar with square ends or a dot.
    const { at, into } = tied.toward === 'to' ? ends.to : ends.from
    const bar = tied.end === 'bar'
    const along = (bar ? TIE_BAR.along : DOT_PIECE) * wide
    const across = (bar ? TIE_BAR.across : TIE_DOT) * wide
    // A bar ends where the connector ends; a dot touches that point.
    const back = bar ? along : (across + along) / 2
    end.position.set(at.x - into.x * back, at.y - into.y * back, at.z - into.z * back)
    end.quaternion.setFromUnitVectors(MARK_RUNS, into)
    end.scale.setScalar(along)
    fadeMaterial(end.material, alpha)
    end.material.transparent = true
    end.material.depthWrite = false
    setSquareJoints(end.material, bar)
    if (!end.material.color.equals(colour)) end.material.color.copy(colour)
    end.material.linewidth = across
    if (!bar) return
    // The arrowhead against the bar: one more piece of line, as wide as the arrowhead's back and as long as the
    // arrowhead, cut to a triangle by the test that makes chevrons of dashes. Its one dash begins before the
    // piece and ends, in the middle of the line, at the piece's end; the slant brings that end one whole length
    // back at the rim. So the point is at the bar and the back is square.
    const long = TIE_HEAD.along * wide
    const broad = TIE_HEAD.across * wide
    point.position.set(at.x - into.x * (along + long), at.y - into.y * (along + long), at.z - into.z * (along + long))
    point.quaternion.copy(end.quaternion)
    point.scale.setScalar(long)
    const head = point.material
    fadeMaterial(head, alpha)
    head.transparent = true
    head.depthWrite = false
    setSquareJoints(head, true)
    if (!head.color.equals(colour)) head.color.copy(colour)
    head.linewidth = broad
    // The piece is one unit long before it is sized, and its dashes are measured along it in those units.
    head.dashSize = 2
    head.gapSize = 2
    head.dashOffset = 1
    setChevrons(head, 2 / broad)
  })

  return (
    <>
      <Line
        ref={line}
        name="tie"
        segments
        points={points}
        color={ink.ink}
        lineWidth={width}
        worldUnits
        dashed
        dashSize={1}
        gapSize={1}
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={0}
        polygonOffsetUnits={TIE_DEPTH_BIAS}
        renderOrder={TIE_ORDER}
        raycast={noRaycast}
      />
      <Line
        ref={mark}
        name="tie-end"
        segments
        points={MARK_PIECE}
        color={ink.ink}
        lineWidth={width}
        worldUnits
        // Soft round ends for the dot, as the line of a connector has them.
        alphaToCoverage
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={0}
        polygonOffsetUnits={TIE_DEPTH_BIAS}
        renderOrder={TIE_ORDER}
        raycast={noRaycast}
      />
      <Line
        ref={tip}
        name="tie-head"
        segments
        points={MARK_PIECE}
        color={ink.ink}
        lineWidth={width}
        worldUnits
        dashed
        dashSize={2}
        gapSize={2}
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={0}
        polygonOffsetUnits={TIE_DEPTH_BIAS}
        renderOrder={TIE_ORDER}
        raycast={noRaycast}
      />
    </>
  )
}

/**
 * The line of a connector: a fat line whose width is in world units, so it scales with the diagram and
 * comes out the same in an export of any size. Pointing at it is handled by `EdgeHit`, not by the line.
 *
 * A connector that glows has a second line under the first: its halo (glow.ts). It follows the same points,
 * solid whatever the dashes of the line, and is drawn only while there is a glow to show.
 *
 * A connector on the way from work that waits to what holds it up has a third line under both: its tie
 * (`TieLine`). Nothing of the line or of the halo is read from it or changed by it.
 */
export function EdgeLine({
  segments,
  color,
  width,
  dash,
  anchor,
  depthBias,
  fade,
  glow,
  glowColor,
  halo,
  tint,
  haloTint,
  least,
  tie,
  ramp = null,
  dashOffset = 0,
  travels = false,
  two = null,
}: EdgeLineProps) {
  const line = useRef<EdgeLineObject>(null)
  const haloLine = useRef<EdgeLineObject>(null)
  const paint = useMemo(() => glowPaint(color, glowColor), [color, glowColor])
  const haloInk = useMemo(() => (halo === null ? null : haloPaint(halo)), [halo])
  // The paint of a halo in the colour of a lens: made when the lens changes, not every frame.
  const lensInk = useMemo(() => tintMemo(haloPaint), [])
  const haloed = halo !== null
  // drei rebuilds the line's geometry whenever this array changes identity.
  const points = useMemo(() => segments.map((p): [number, number, number] => [p.x, p.y, p.z]), [segments])
  const round = dash?.round ?? false
  useLayoutEffect(() => {
    const material = line.current?.material
    return material && keepMaterial(material)
  }, [])
  useLayoutEffect(() => {
    const material = haloLine.current?.material
    return material && keepMaterial(material)
  }, [haloed])

  useLayoutEffect(() => {
    const material = line.current?.material
    if (!material) return
    tuneLineMaterial(material)
    setRoundDots(material, round)
    setRamp(material, ramp)
  }, [round, ramp])

  // A line that fades along its length draws every fragment at its bends once (lineMaterial.ts, correction 7):
  // each piece is told where the one before it began. drei makes the geometry anew whenever the points change.
  // A line that is drawn as two keeps its gap open round a bend (correction 8): each piece is told that, and
  // where the one after it ends.
  const fading = ramp !== null
  const pair = fading ? null : two
  const paired = pair !== null
  useLayoutEffect(() => {
    const geometry = line.current?.geometry
    if (!geometry) return
    if (fading || paired) setPiecesBefore(geometry, points)
    if (paired) setPiecesAfter(geometry, points)
  }, [points, fading, paired])
  useLayoutEffect(() => {
    const material = line.current?.material
    if (material) setTwoLines(material, paired ? 0 : null)
  }, [paired])

  // The halo is as wide under a parallel camera and as deep as its line (lineMaterial.ts), and laid down rather
  // than blended (glow.ts). Not drawn until a frame has said how strong it is.
  useLayoutEffect(() => {
    const object = haloLine.current
    if (!object) return
    tuneLineMaterial(object.material)
    tuneHaloMaterial(object.material)
    object.visible = false
  }, [haloed])

  // Keep the line at least a pixel or so wide however far the view is zoomed out: thinner than that it
  // breaks up into a flickering dotted trace. Dots grow with it, staying as wide as the line is.
  // Work that has just travelled the connector makes the line heavier for a moment and gives it a halo (glow.ts).
  // A lens may give the connector the colour of its group (tint.ts): the line is then in it, and so is the halo.
  useFrame(({ camera, size, scene, frameloop }) => {
    const object = line.current
    if (!object) return
    const under = haloLine.current
    const alpha = fadeNow(fade)
    // On a layer that is yet to be revealed there is no line.
    object.visible = !fadedOut(alpha)
    if (!object.visible) {
      if (under) under.visible = false
      return
    }
    // Faint, the line is see-through: its pieces must then not overlap, and it is drawn after the rest. So is a
    // line that fades along its length, always: it is blended by the alpha its shader writes (fade.ts).
    const faded = fadeRamp(object.material, ramp ? alpha : null) || fadeMaterial(object.material, alpha)
    setSquareJoints(object.material, faded)
    // Stepped back, it lies under every connector that is not: it lays nothing over a line that is lit (fade.ts).
    const bias = steppedBack(fade) ? STEPPED_BACK_BIAS : depthBias
    if (object.material.polygonOffsetUnits !== bias) object.material.polygonOffsetUnits = bias
    // And it is laid down once, in the turn of its depth: a trunk that stepped-back connectors share is drawn by
    // the one that lies on top of it when nothing is stepped back, and the others add nothing there. Not a line
    // that fades along its length: it would leave its mark where it shows nothing.
    const once = faded && !ramp && laysOnce(fade)
    object.renderOrder = faded ? laidOrder(FADED_ORDER.line, depthBias, once) : 0
    layOnce(object.material, once)
    const lit = glow()
    if (!paintTint(object.material, paint.base, tint())) paintGlow(object.material, paint, lit)
    const pixel = worldPerPixel(camera, size.height, anchor)
    const onStage = Math.max(width, least * pixel)
    // In a picture that draws the stage smaller the line is at the least one pixel of that picture (pictureLine.ts).
    const dot = pictureDot(camera, () => segments)
    const one = widthInPicture(onStage, dot)
    // Two lines are one line as wide as the pair with its middle left out; lit, the gap grows with the line.
    const pairOnStage = pair && twoLinesNow(pair, one, pixel)
    const held = one > onStage || (pairOnStage !== null && eachOfTwo(pairOnStage) < dot)
    const seenAt = held ? dot : pixel
    const pairNow = pair && held ? twoLinesNow(pair, one, dot) : pairOnStage
    const resting = pairNow ? pairNow.width : one
    const shown = glowWidth(resting, lit)
    object.material.linewidth = shown
    if (pairNow) {
      setTwoLines(object.material, pairNow.gap)
      // Two rows of short marks, never rings: a dot is a disc only where the line is whole.
      setRoundDots(object.material, round && pairNow.gap === 0)
    }
    if (under) {
      // The halo is as faint as its connector. It takes the colour actually behind the scene, which an export
      // may have replaced; with no background at all (a transparent export) there is nothing to glow against.
      const lens = haloTint()
      const ink = lens === null ? haloInk : lensInk(lens)
      const by = ink ? haloStrength(lit, alpha) : 0
      const behind = scene.background
      under.visible = by > 0 && behind instanceof ThreeColor
      if (under.visible && ink) {
        paintHalo(under.material, ink, behind as ThreeColor, by)
        under.material.linewidth = haloWidth(shown, resting, pixel)
      }
    }
    if (dash || pairNow) setPixelSize(object.material, seenAt)
    if (!dash) return
    // The marks of a pair are as long and as far apart as those of its one line.
    const laid = drawnDashes(dash, one, glowWidth(one, lit))
    const drawn = held ? dashesInPicture(laid, dot) : laid
    object.material.dashSize = drawn.dash
    object.material.gapSize = drawn.gap
    // A pattern that begins further back is seen further on. A picture and a film, whose frames are stepped by
    // hand, show every line where its drawing lays it, whatever has been marched.
    object.material.dashOffset = travels && frameloop !== 'never' ? dashOffset - marchedInto(drawn.dash + drawn.gap) : dashOffset
  })

  return (
    <>
      {tie && <TieLine tie={tie} width={pair?.whole ?? width} least={least} anchor={anchor} />}
      {haloed && (
        <Line
          ref={haloLine}
          segments
          points={points}
          color={halo}
          lineWidth={width}
          worldUnits
          // Soft edges, as the line has them.
          alphaToCoverage
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={0}
          polygonOffsetUnits={HALO_DEPTH_BIAS}
          renderOrder={FADED_ORDER.halo}
          raycast={noRaycast}
        />
      )}
      <Line
        ref={line}
        segments
        points={points}
        color={color}
        lineWidth={width}
        worldUnits
        dashed={dash !== null}
        dashSize={dash?.dash ?? 1}
        gapSize={dash?.gap ?? 1}
        // Smooth round ends, joints and dots: the multisampled canvas turns partial coverage into soft edges.
        // Not for a line that fades along its length: its soft edges are in the alpha it is blended by, and the
        // canvas would lay its fade a second time (lineMaterial.ts, correction 7).
        alphaToCoverage={ramp === null}
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={0}
        polygonOffsetUnits={depthBias}
        raycast={noRaycast}
      />
    </>
  )
}
