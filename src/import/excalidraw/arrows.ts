import type { ArrowHead, DashStyle, EdgeRouting, Vec2 } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import type { PlacedConnector } from '../placed/document'
import { isObject, isRound, numberOf, wordsOf } from './element'
import type { Element } from './element'

const HEADS: ReadonlyMap<string, ArrowHead> = new Map([
  ['arrow', 'arrow'],
  ['triangle', 'arrow'],
  ['triangle_outline', 'arrow'],
  ['bar', 'bar'],
  ['dot', 'dot'],
  ['circle', 'dot'],
  ['circle_outline', 'dot'],
])

/** What an end of an arrow wears. A head of a kind that a connector has none of is an arrow, counted; `absent` is what an end wears whose key is not written. */
function headOf(written: unknown, absent: ArrowHead, tally: Tally): ArrowHead {
  if (written === null) return 'none'
  if (written === undefined) return absent
  const head = HEADS.get(wordsOf(written))
  if (!head) leaveOut(tally, 'styles')
  return head ?? 'arrow'
}

const dashOf = (written: unknown): DashStyle => (written === 'dashed' || written === 'dotted' ? written : 'solid')

function routingOf(arrow: Element): EdgeRouting {
  if (arrow.elbowed === true) return 'orthogonal'
  return isRound(arrow) ? 'curved' : 'straight'
}

/**
 * Where the two ends of an arrow lie. Its points are written from its own place: the first is the start, the
 * last the end. An arrow whose points are no list of two or more has no such places (a run of points that was
 * cut out of the file is none).
 */
function endsOf(arrow: Element): { first?: Vec2; last?: Vec2 } {
  const points: unknown = arrow.points
  if (!Array.isArray(points) || points.length < 2) return {}
  const at = (point: unknown): Vec2 | undefined => (Array.isArray(point) ? { x: numberOf(arrow.x) + numberOf(point[0]), z: numberOf(arrow.y) + numberOf(point[1]) } : undefined)
  return { first: at(points[0]), last: at(points[points.length - 1]) }
}

/**
 * The connector of an arrow. An end that the file ties to a shape goes to that shape. Any other end (tied to
 * nothing, to an arrow, to something that is not on the drawing) is handed on with the place where it lies, and
 * the maker of the diagram ties it to the one shape there or leaves the line out.
 */
export function connectorOf(arrow: Element, shapeOf: (id: string) => number | undefined, label: string | undefined, tally: Tally): PlacedConnector {
  const tied = (binding: unknown): number | null => (isObject(binding) && typeof binding.elementId === 'string' ? (shapeOf(binding.elementId) ?? null) : null)
  const { first, last } = endsOf(arrow)
  return {
    from: tied(arrow.startBinding),
    to: tied(arrow.endBinding),
    ...(first ? { fromAt: first } : {}),
    ...(last ? { toAt: last } : {}),
    ...(label === undefined ? {} : { label }),
    routing: routingOf(arrow),
    style: { arrowStart: headOf(arrow.startArrowhead, 'none', tally), arrowEnd: headOf(arrow.endArrowhead, 'arrow', tally), dash: dashOf(arrow.strokeStyle) },
  }
}
