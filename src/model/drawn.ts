import type { EdgeStyle, NodeItem, NodeStyle } from './types'

/**
 * What the look of a whole drawing keeps of a value that it took (src/look/palette.ts): beside the value, in the
 * style of its shape or connector, under the name of the value with the word Drawn after it, the value as it was
 * drawn. "As drawn" gives it back. It lives with its shape: a copy carries it, and it goes when the shape goes.
 */
export const SHAPE_DRAWN = { fill: 'fillDrawn', stroke: 'strokeDrawn', textColor: 'textColorDrawn', markColor: 'markColorDrawn', opacity: 'opacityDrawn' } as const satisfies Partial<Record<keyof NodeStyle, keyof NodeStyle>>
export const CONNECTOR_DRAWN = { color: 'colorDrawn' } as const satisfies Partial<Record<keyof EdgeStyle, keyof EdgeStyle>>

/** A value and the name that it is kept under. */
export type DrawnNames = Readonly<Record<string, string>>

/** What `markColorDrawn` holds for a shape that had no mark colour: it comes back with none. */
export const NO_MARK_COLOUR = 'none'

/** A shape that a shape theme draws: a look writes no colour on it (the switch of the shape theme owns its fill), only the wash of a zone. */
export function themeDrawn(node: Pick<NodeItem, 'concept' | 'kind'>): boolean {
  return node.concept !== undefined || node.kind === 'art'
}

const WASH_DRAWN: DrawnNames = { opacity: SHAPE_DRAWN.opacity }
const COLOURS_DRAWN: DrawnNames = Object.fromEntries(Object.entries(SHAPE_DRAWN).filter(([field]) => !(field in WASH_DRAWN)))
const NOTHING_DRAWN: DrawnNames = {}

/**
 * What a look may keep on this shape, and all that a file or "As drawn" takes of it: every colour of a plain
 * shape, with its wash where it is a zone; on a shape that a shape theme draws the wash of a zone alone.
 */
export function drawnOf(node: Pick<NodeItem, 'concept' | 'kind'>): DrawnNames {
  if (node.kind === 'zone') return themeDrawn(node) ? WASH_DRAWN : SHAPE_DRAWN
  return themeDrawn(node) ? NOTHING_DRAWN : COLOURS_DRAWN
}

/** The style with nothing kept under the names of `drawn` but what `stays` says; the same style where nothing goes. */
export function withoutDrawn<S extends object>(style: S, drawn: DrawnNames, stays: (field: string, name: string) => boolean = () => false): S {
  // A shape or a connector that says no style keeps nothing: it is handed back as it came.
  if (typeof style !== 'object' || style === null) return style
  let out: S | undefined
  for (const [field, name] of Object.entries(drawn)) {
    if (!(name in style) || stays(field, name)) continue
    out ??= { ...style }
    delete (out as Record<string, unknown>)[name]
  }
  return out ?? style
}
