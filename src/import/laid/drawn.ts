import type { AnchorSide, EdgeStyle, ShapeKind } from '../../model/types'

/** How a small sign is drawn: a plain dot, or a dot with a ring round it. */
export type Sign = 'dot' | 'ringedDot'

/** A side of a shape on the ground, as the model names it: north, south, east or west. */
export type Side = Extract<AnchorSide, 'n' | 's' | 'e' | 'w'>

/** An end of a connector: a shape or a zone, by its place in the list. */
export type End = { shape: number } | { zone: number }

/**
 * What a file that says no places draws: shapes, zones in one another, connectors and the way the drawing runs.
 * A reader makes it of its file, and `laidOut` makes the diagram of it.
 */
export interface Drawn {
  /**
   * `zone`: the zone that the shape stands in, by its place in `zones`. A zone is never a shape of this list: it stands in `zones`.
   * `concept`: the shape of a pack that this one is, by its id: it wears the outline, the colour and the least size
   * of that shape, and `kind` says nothing. A reader names a concept of its own table, never a word of its file.
   * `sign`: the shape is a small sign and no thing of the drawing: it stands at the least size of its kind, a dot
   * without an outline or a dot with a ring round it.
   */
  shapes: ReadonlyArray<{ kind: ShapeKind; label: string; zone?: number; concept?: string; sign?: Sign }>
  /** `zone`: the zone around this one, always an EARLIER one of the list. `concept`: the zone of a pack that this one is, by its id. */
  zones: ReadonlyArray<{ label: string; zone?: number; concept?: string }>
  /** `fromSide`, `toSide`: the side of its shape or zone that an end asks to meet. It is kept where the other end lies that way once the drawing is laid, and left to the app elsewhere. */
  connectors: ReadonlyArray<{ from: End; to: End; label?: string; style?: Partial<Pick<EdgeStyle, 'arrowStart' | 'arrowEnd' | 'dash' | 'width'>>; fromSide?: Side; toSide?: Side }>
  direction: 'right' | 'down'
}
