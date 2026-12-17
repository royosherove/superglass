import type { EdgeItem, EdgeStyle } from './types'

/** The two fields of a connector's style that say its arrowheads. */
export const HEAD_FIELDS = ['arrowStart', 'arrowEnd'] as const
export type HeadField = (typeof HEAD_FIELDS)[number]
/** The heads somebody says of a connector: one of them or both. */
export type SaidHeads = Partial<Pick<EdgeStyle, HeadField>>

/**
 * Which arrowheads of a connector an operation or a person said (`EdgeItem.headsSaid`): the one at its start,
 * the one at its end, or both. A head that was said stays where the app lays the look of a connector anew
 * (`relookDefaults` of ./factory.ts); one that nobody said follows what the connector is read as.
 */
export const HEADS_SAID = ['start', 'end', 'both'] as const
export type HeadsSaid = (typeof HEADS_SAID)[number]

const FIELDS_OF: Record<HeadsSaid, readonly HeadField[]> = { start: ['arrowStart'], end: ['arrowEnd'], both: HEAD_FIELDS }

/** The fields of a connector's style that hold a head somebody said. */
export function headFieldsSaid(edge: Pick<EdgeItem, 'headsSaid'>): readonly HeadField[] {
  return edge.headsSaid !== undefined && Object.hasOwn(FIELDS_OF, edge.headsSaid) ? FIELDS_OF[edge.headsSaid] : []
}

/** The heads of a connector that somebody said, as they stand: whoever lays a look on the connector lays these over it. */
export function saidHeads(edge: Pick<EdgeItem, 'headsSaid' | 'style'>): SaidHeads {
  return Object.fromEntries(headFieldsSaid(edge).map((field) => [field, edge.style[field]]))
}

/** Marks the heads that a written style says as said, beside those that were said before. A style that says no head marks nothing. */
export function noteHeadsSaid(edge: EdgeItem, written: Partial<EdgeStyle> | undefined): void {
  const said = new Set([...headFieldsSaid(edge), ...HEAD_FIELDS.filter((field) => written?.[field] !== undefined)])
  if (said.size === HEAD_FIELDS.length) edge.headsSaid = 'both'
  else if (said.has('arrowStart')) edge.headsSaid = 'start'
  else if (said.has('arrowEnd')) edge.headsSaid = 'end'
}

/** Takes those heads out of what was said of a connector: from then on they follow what the connector is read as. */
export function forgetHeadsSaid(edge: EdgeItem, given: readonly HeadField[]): void {
  const [kept, other] = headFieldsSaid(edge).filter((field) => !given.includes(field))
  if (kept === undefined) delete edge.headsSaid
  else if (other === undefined) edge.headsSaid = kept === 'arrowStart' ? 'start' : 'end'
}
