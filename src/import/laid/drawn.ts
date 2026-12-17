import type { EdgeStyle, ShapeKind } from '../../model/types'

/** An end of a connector: a shape or a zone, by its place in the list. */
export type End = { shape: number } | { zone: number }

/**
 * What a file that says no places draws: shapes, zones in one another, connectors and the way the drawing runs.
 * A reader makes it of its file, and `laidOut` makes the diagram of it.
 */
export interface Drawn {
  /** `zone`: the zone that the shape stands in, by its place in `zones`. A zone is never a shape of this list: it stands in `zones`. */
  shapes: ReadonlyArray<{ kind: ShapeKind; label: string; zone?: number }>
  /** `zone`: the zone around this one, always an EARLIER one of the list. */
  zones: ReadonlyArray<{ label: string; zone?: number }>
  connectors: ReadonlyArray<{ from: End; to: End; label?: string; style?: Partial<Pick<EdgeStyle, 'arrowStart' | 'arrowEnd' | 'dash' | 'width'>> }>
  direction: 'right' | 'down'
}
