import { isHexColor, parseHex, toHex } from './colors'
import { meaningOf } from './lineMeaning'
import type { LineMeaning } from './lineMeaning'
import { readSankeys } from './sankey'
import type { EdgeItem, EdgeStyle, ID } from './types'

/** A style of connector that a diagram uses: the words that set it apart from the others, and the connectors that wear it. */
export interface LineStyleInUse {
  /** `'auto'`, or a colour in six small digits whichever way the connectors spell it. What is neither stands as the connectors keep it. */
  color: EdgeStyle['color']
  width: EdgeStyle['width']
  dash: EdgeStyle['dash']
  arrowStart: EdgeStyle['arrowStart']
  arrowEnd: EdgeStyle['arrowEnd']
  /** How strongly the connectors glow. Absent: they do not. */
  glow?: number
  /** What the connectors say of their two shapes (./lineMeaning.ts). Absent: they say nothing. */
  means?: LineMeaning
  /** How many connectors wear the style. */
  count: number
  /** Those connectors, each by the id that the diagram keeps it under, in the order of the diagram. */
  ids: ID[]
}

/** The words by which two styles differ. */
type Words = Omit<LineStyleInUse, 'count' | 'ids'>

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value)

function wordsOf(edge: EdgeItem): Words {
  const { color, width, dash, arrowStart, arrowEnd, glow } = edge.style
  const means = meaningOf(edge)
  return {
    color: isHexColor(color) ? toHex(parseHex(color)) : color,
    width,
    dash,
    arrowStart,
    arrowEnd,
    ...(glow === undefined || glow === 0 ? {} : { glow }),
    ...(means ? { means } : {}),
  }
}

/**
 * Says of every style whether it was met before, as a key that two styles share only where each word of the one
 * is the very value of the other. A value is never turned into text: whatever memory holds in the place of a
 * word is compared as it stands, and a key cannot run two words together.
 */
function keysOfStyles(): (words: Words) => string {
  const met: Map<unknown, number>[] = []
  const numberOf = (value: unknown, at: number): number => {
    const values = (met[at] ??= new Map())
    if (!values.has(value)) values.set(value, values.size)
    return values.get(value)!
  }
  return ({ color, width, dash, arrowStart, arrowEnd, glow, means }) => [color, width, dash, arrowStart, arrowEnd, glow, means].map(numberOf).join(' ')
}

/**
 * The styles of connector that one diagram uses: a row for each, with how many connectors wear it and which.
 * The style with the most connectors comes first; of two with as many, the one that the diagram meets first.
 *
 * Two connectors wear one style where they agree in colour, width, dash, both heads, glow and what they mean.
 * `'auto'` is a colour of its own: no background is read here. Nothing else of a connector gives a row of its
 * own. The bands of a Sankey are left out: their Sankey paints them. A connector that is no object or has no
 * style is left out too; nothing here throws on what memory holds, and nothing that is handed is changed.
 */
export function lineStylesInUse(diagram: Parameters<typeof readSankeys>[0]): LineStyleInUse[] {
  const sankeys = readSankeys(diagram)
  const keyOf = keysOfStyles()
  const rows = new Map<string, LineStyleInUse>()
  for (const [id, edge] of Object.entries(diagram.edges ?? {})) {
    if (!isObject(edge) || !isObject(edge.style) || sankeys.isBand(edge)) continue
    const words = wordsOf(edge)
    const key = keyOf(words)
    const row = rows.get(key) ?? { ...words, count: 0, ids: [] }
    row.count += 1
    row.ids.push(id)
    rows.set(key, row)
  }
  return [...rows.values()].sort((one, other) => other.count - one.count)
}
