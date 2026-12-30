/**
 * HOW THE PARTS OF A FIGURE LOOK, kept beside the parts: `"partsLook": [{ "part": 2, "opacity": 0.4, "bevel": 2 }]`, a
 * part named by its number as a person counts. Whoever writes a figure says it in the part itself; a drawing keeps it here, since
 * a copy of the app that does not know a word inside a part refuses the whole figure, and leaves a field out that it
 * does not know. This file is the one place that takes the two apart and joins them (`bodyParts` of ./body.ts asks it).
 */
import { keptBevel, keptOpacity, mostBevel } from './parts'
import type { ShapePart, ShapeParts } from './parts'

export interface PartLook {
  /** The number of the part, the first being 1. */
  part: number
  /** How solid the part is seen, above 0 and below 1. */
  opacity?: number
  /** How far the edges of the part are rounded. */
  bevel?: number
}

/** The figures that were joined, by the look that they wear: a figure is one object for as long as its shape says the same. */
const joined = new WeakMap<readonly PartLook[], { parts: ShapeParts; figure: ShapeParts }>()

type Worn = ShapePart & Omit<PartLook, 'part'>

/** What of a look is said, in the order in which a part says it. */
const worn = (opacity: number | undefined, bevel: number | undefined): Omit<PartLook, 'part'> => ({ ...(opacity !== undefined && { opacity }), ...(bevel !== undefined && { bevel }) })

/** A figure as a drawing keeps it: its parts with nothing of how they look, and that beside them where there is any. */
export function takenApart(figure: ShapeParts): { parts: ShapeParts; look?: PartLook[] } {
  const look: PartLook[] = []
  const plain = figure.parts.map((part, index) => {
    const { opacity, bevel, ...rest } = part as Worn
    if (opacity === undefined && bevel === undefined) return part
    look.push({ part: index + 1, ...worn(opacity, bevel) })
    return rest as ShapePart
  })
  if (look.length === 0) return { parts: figure }
  const parts: ShapeParts = { ...figure, parts: plain }
  joined.set(look, { parts, figure })
  return { parts, look }
}

/** The figure of the parts and the look that a shape keeps. */
export function putTogether(parts: ShapeParts, look: readonly PartLook[] | undefined): ShapeParts {
  if (!look) return parts
  const known = joined.get(look)
  if (known?.parts === parts) return known.figure
  const figure: ShapeParts = { ...parts, parts: [...parts.parts] }
  for (const { part, opacity, bevel } of look) {
    const at = figure.parts[part - 1]
    if (at) figure.parts[part - 1] = { ...at, ...worn(opacity, bevel) }
  }
  joined.set(look, { parts, figure })
  return figure
}

/**
 * The figure of parts that were read and of a look that came from outside with them. An entry that cannot be used is
 * left out and told, and the figure stands without it.
 */
export function wearing(parts: ShapeParts, look: unknown, tell: (note: string) => void): ShapeParts {
  if (look === undefined) return parts
  if (!Array.isArray(look)) {
    tell('"partsLook" is a list of { "part": number, "opacity": number, "bevel": number }; ignored.')
    return parts
  }
  const figure = [...parts.parts]
  let unused = 0
  // A figure has no more parts to say something of; what a longer list says is not gone through.
  for (const entry of look.slice(0, figure.length)) {
    const said = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>
    const at = typeof said.part === 'number' ? said.part - 1 : -1
    const part = figure[at]
    const opacity = said.opacity === undefined ? undefined : keptOpacity(said.opacity)
    const bevel = said.bevel === undefined || !part ? undefined : keptBevel(said.bevel, mostBevel(part) ?? 0)
    if (!part || opacity === null || bevel === null || (opacity === undefined && bevel === undefined)) {
      unused++
      continue
    }
    const { opacity: _, bevel: __, ...rest } = part as Worn
    figure[at] = { ...rest, ...worn(opacity === 1 ? undefined : opacity, bevel) } as ShapePart
  }
  unused += Math.max(0, look.length - figure.length)
  if (unused > 0) tell(`"partsLook": ${unused === 1 ? '1 entry does' : `${unused} entries do`} not say a part of the figure and how it looks; ignored.`)
  return { ...parts, parts: figure }
}
