import { pointInFootprint } from '../model/geometry'
import { phasesOf, ranksOf, saysLaterPlace, shapeAsOf, thereAsOf } from '../model/phases'
import type { ArchDocument, NodeItem, Phase, Size3, Vec2 } from '../model/types'

/*
 * Where a shape stands and how large it is, as the file has it and as each later phase draws it: what a line
 * of the outline says of it, and whether a shape lies in a zone as a phase draws both.
 */

const toTheHundredth = (value: number): number => Math.round(value * 100) / 100

/** A measure of a drawing as a line of the outline says it: to the hundredth. */
export function measureSaid(value: number): string {
  return String(toTheHundredth(value))
}

/** The place of a shape as a line of the outline says it. */
export function placeSaid(position: Vec2): string {
  return `at ${measureSaid(position.x)},${measureSaid(position.z)}`
}

/** The size of a shape as a line of the outline says it. */
export function sizeSaid(size: Size3): string {
  return `size ${measureSaid(size.width)}x${measureSaid(size.depth)}x${measureSaid(size.height)}`
}

/** What one later phase draws otherwise of a shape than the phase before it does. */
interface DrawnOtherwise {
  phase: Phase
  /** Where the shape stands from that phase on, where it is another place. */
  position?: Vec2
  /** How large it is from that phase on, where it is another size. */
  size?: Size3
}

/** The phases after the first that draw a shape, by what the shape itself says, in their order, each with its place in that order. */
function laterPhasesOf(doc: ArchDocument, shape: NodeItem): Array<{ phase: Phase; at: number }> {
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  return phases.flatMap((phase) => {
    const at = ranks.get(phase.id) ?? 0
    return at > 0 && thereAsOf(shape, at, ranks) ? [{ phase, at }] : []
  })
}

/** True where each of these is a number as a line says it: rounding takes a measure near the end of the numbers past them. */
const finite = (...measures: number[]): boolean => measures.every((measure) => Number.isFinite(toTheHundredth(measure)))

const anotherPlace = (a: Vec2, b: Vec2): boolean => a.x !== b.x || a.z !== b.z

const anotherSize = (a: Size3, b: Size3): boolean => a.width !== b.width || a.depth !== b.depth || a.height !== b.height

/**
 * THE PHASES FROM WHICH ON A SHAPE STANDS ELSEWHERE OR IS ANOTHER SIZE, in the order of the phases, each with the
 * place where it is another and the size where it is another than the phase before draws. It answers what is
 * drawn (`shapeAsOf`), not what is written: an entry that says what the shape is already answers nothing, a
 * phase that brings the shape back to the place of the file answers that place, and a phase that does not draw
 * the shape answers nothing. A place or a size that is no finite number is never answered. None for a shape that
 * says nothing of later phases, which costs one look, and on a drawing with no phases. Pure and total.
 */
function drawnOtherwiseFrom(doc: ArchDocument, shape: NodeItem): DrawnOtherwise[] {
  if (shape.later === undefined) return []
  const found: DrawnOtherwise[] = []
  let before = shape
  for (const { phase } of laterPhasesOf(doc, shape)) {
    const drawn = shapeAsOf(doc, shape, phase.id)
    if (drawn === before) continue
    const position = anotherPlace(drawn.position, before.position) && finite(drawn.position.x, drawn.position.z) ? drawn.position : undefined
    const size = anotherSize(drawn.size, before.size) && finite(drawn.size.width, drawn.size.depth, drawn.size.height) ? drawn.size : undefined
    if (position || size) found.push({ phase, ...(position && { position }), ...(size && { size }) })
    before = drawn
  }
  return found
}

/**
 * What a line of the outline says of `drawnOtherwiseFrom`: for each such phase its id, as the line of the phases
 * says it, then the place and the size that are another, as a line says its own
 * (`from p2 on at 2000,1200 size 1200x600x2, from p3 on at 0,1200`). Null where there is nothing to say.
 */
export function drawnOtherwiseSaid(doc: ArchDocument, shape: NodeItem): string | null {
  const said = drawnOtherwiseFrom(doc, shape).map(({ phase, position, size }) => ['from', phase.id, 'on', ...(position ? [placeSaid(position)] : []), ...(size ? [sizeSaid(size)] : [])].join(' '))
  return said.length > 0 ? said.join(', ') : null
}

/**
 * The later phases that draw a zone elsewhere or in another size on its layer than the file has it, in their
 * order, each with the zone as it draws it. None for a zone that says nothing of later phases, which costs one
 * look. The height of a zone holds nothing: its outline on the layer does.
 */
function drawnElsewhere(doc: ArchDocument, zone: NodeItem): Array<{ phase: Phase; at: number; drawn: NodeItem }> {
  if (zone.later === undefined) return []
  return laterPhasesOf(doc, zone).flatMap(({ phase, at }) => {
    const drawn = shapeAsOf(doc, zone, phase.id)
    return anotherPlace(drawn.position, zone.position) || drawn.size.width !== zone.size.width || drawn.size.depth !== zone.size.depth ? [{ phase, at, drawn }] : []
  })
}

/** The first phase from which on a zone holds another piece of its layer than the file has it hold; undefined where it holds the same in every phase. */
export function elsewhereFrom(doc: ArchDocument, zone: NodeItem): Phase | undefined {
  return drawnElsewhere(doc, zone)[0]?.phase
}

/** A shape that lies outside a zone, with the first phase in which it does. */
export interface LiesOutside {
  shape: NodeItem
  phase: Phase
  /**
   * True where a place given to the shape lays it in the zone as that phase draws it: the shape comes in with
   * that phase, so the place of the file is where that phase draws it, and it says no later place of its own.
   */
  placeReaches: boolean
}

/**
 * Of these shapes, those that lie outside a zone in a later phase, each with the first such phase: a phase that
 * draws the zone elsewhere or in another size than the file has it, and that draws the shape too, with its
 * middle outside the zone, both as that phase draws them. Being inside is geometry, the rule that a drag of a
 * zone has. None for a zone that says nothing of later phases, which costs one look, and on a drawing with no
 * phases. The zone is asked once a later phase, each shape once a phase at the most.
 */
export function liesOutsideFrom(doc: ArchDocument, zone: NodeItem, shapes: readonly NodeItem[]): LiesOutside[] {
  const elsewhere = drawnElsewhere(doc, zone)
  if (elsewhere.length === 0) return []
  const ranks = ranksOf(phasesOf(doc))
  return shapes.flatMap((shape) => {
    const first = elsewhere.find(({ phase, at, drawn }) => thereAsOf(shape, at, ranks) && !pointInFootprint(drawn, shapeAsOf(doc, shape, phase.id).position))
    return first ? [{ shape, phase: first.phase, placeReaches: !thereAsOf(shape, first.at - 1, ranks) && !saysLaterPlace(shape) }] : []
  })
}
