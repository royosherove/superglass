import type { ArchDocument, Color, NodeItem, NodeStyle } from '../../model/types'
import { kiln, kilns } from './kilnsThatRun'
import type { Kiln } from './kilnsThatRun'

/** The two ends of the floor of a yard: from chalk into deep blue. */
export const CHALK: Color = '#ffffff'
export const DEEP: Color = '#12305c'

/** A drawing of yards in a row (k1, k2, ...): zones whose floor runs from chalk into deep blue unless a yard says its own ends, each as `made` makes it. */
export function yards(said: readonly Kiln[], made: typeof kiln = kiln, name = 'Yards'): ArchDocument {
  return kilns(
    said.map((each) => ({ kind: 'zone', from: CHALK, to: DEEP, ...each })),
    made,
    name,
  )
}

/** The same drawing with `style` laid over the style of every shape. */
export function saying(doc: ArchDocument, style: Partial<NodeStyle>): ArchDocument {
  const worn = (node: NodeItem): NodeItem => ({ ...node, style: { ...node.style, ...style } })
  return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, worn(node)])) }
}

/** The paths that the shape `id` draws in the text of an SVG, each as its own line, in the order of the text. */
export function pathsOfShape(svg: string, id: string): string[] {
  const lines = svg.split('\n')
  const from = lines.findIndex((line) => line.includes(` data-id="${id}"`))
  const to = lines.indexOf(`${lines[from].slice(0, lines[from].search(/\S/))}</g>`, from)
  return lines
    .slice(from + 1, to)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('<path '))
}

/** Whether a path names a gradient as its fill. */
export const namesAGradient = (path: string): boolean => / fill="url\(#/.test(path)

/** A path whose fill names a gradient, written back as the one colour behind that name. */
export const inTheColourBehind = (path: string): string => path.replace(/ fill="url\(#[^)"]*\) (#[0-9a-f]{6})"/, ' fill="$1"')

/** How strong each fill that names a gradient is written in the text of an SVG, in the order of the text: null where it says no strength. */
export const strengthsOfRuns = (svg: string): (string | null)[] => Array.from(svg.matchAll(/\sfill="url\(#[^)"]*\)[^"]*"(?: fill-opacity="([^"]*)")?/g), (found) => found[1] ?? null)
