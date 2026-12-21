import { runInBox, runSvgUnder } from '../../art/run'
import type { Run } from '../../art/run'
import { createDocument, createNode } from '../../model/defaults'
import { shapeFillRun, withFillRun } from '../../model/fillRun'
import type { FillDirection } from '../../model/fillRun'
import type { ArchDocument, Color, NodeItem, ShapeKind } from '../../model/types'
import type { FlatDiagram, FlatShape } from '../flat/types'

/** The two ends of the fill of a kiln: from snow into dusk. */
export const SNOW: Color = '#fdfbf5'
export const DUSK: Color = '#1b2f5e'

/** The id of a gradient of a fill: `run-` and twelve digits of base sixteen. */
export const MARKED = /^run-[0-9a-f]{12}$/

/** What a kiln says besides its number. */
export interface Kiln {
  kind?: ShapeKind
  from?: Color
  to?: Color
  direction?: FillDirection
  width?: number
  depth?: number
  more?: Partial<NodeItem>
}

/** A kiln k<n>, 200 by 100 unless it says a size, in one plain colour: the middle of its two ends. */
export function coldKiln(doc: ArchDocument, n: number, { kind = 'box', from = SNOW, to = DUSK, width = 200, depth = 100, more }: Kiln = {}): NodeItem {
  const node = createNode({ id: `k${n}`, layerId: doc.layers[0].id, kind, x: n * 320, z: 0, label: `Kiln ${n}`, size: { width, depth } })
  const { fill } = withFillRun(node.style, { from, to })
  return { ...node, style: { ...node.style, fill }, ...more }
}

/** The same kiln with the words of a fill that runs between its two ends, in its direction. */
export function kiln(doc: ArchDocument, n: number, said: Kiln = {}): NodeItem {
  const cold = coldKiln(doc, n, said)
  return { ...cold, style: withFillRun(cold.style, { from: said.from ?? SNOW, to: said.to ?? DUSK, direction: said.direction }) }
}

/** A drawing of kilns in a row (k1, k2, ...), each as `made` makes it of what it says. */
export function kilns(said: readonly Kiln[], made: typeof kiln = kiln, name = 'Kilns'): ArchDocument {
  const doc = createDocument(name)
  said.forEach((each, at) => (doc.nodes[`k${at + 1}`] = made(doc, at + 1, each)))
  return doc
}

/** The same drawing with the three words of a run taken off every shape: each keeps the fill that it has. */
export function withoutTheWords(doc: ArchDocument): ArchDocument {
  const bare = (node: NodeItem): NodeItem => {
    const { fillFrom: _from, fillTo: _to, fillDirection: _direction, ...style } = node.style
    return { ...node, style }
  }
  return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, bare(node)])) }
}

/** A colour of six digits for a number. */
export const colourOf = (n: number): Color => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`

/** `count` kilns, each between a pair of colours of its own: no two say the same pair. */
export const ownPairs = (count: number, first = 0): Kiln[] => Array.from({ length: count }, (_, at) => ({ from: colourOf(first + at + 1), to: colourOf(0xffffff - first - at) }))

/** The run of a shape in the units of the shape, as the flat drawing lays it on the body: null where the shape draws none. */
export function runOfShape(node: NodeItem): Run | null {
  const run = shapeFillRun(node)
  const { width, depth } = node.size
  return run ? runInBox(run, { x: -width / 2, y: -depth / 2, width, height: depth }) : null
}

/** The gradient of a shape as a file writes it under `id`. */
export const entryOfShape = (node: NodeItem, id: string): string => runSvgUnder(runOfShape(node)!, id)

/** The id of the gradient that the body of each shape of the text of an SVG names, by the id of the shape. */
export function fillsByShape(svg: string): Map<string, string> {
  const found = svg.matchAll(/<g id="shape-[^"]*" data-id="([^"]*)"[^>]*>\s*(?:<g (?:transform="rotate|opacity=")[^>]*>\s*)*<path [^>]*?\sfill="url\(#([^)"]*)\) #[0-9a-f]{6}"/g)
  return new Map(Array.from(found, (each) => [each[1], each[2]]))
}

/** The colour that stands behind the name of a gradient in each fill of the text of an SVG that names one, in the order of the text. */
export const coloursBehind = (svg: string): string[] => Array.from(svg.matchAll(/\sfill="url\(#[^)"]*\) ([^"]*)"/g), (found) => found[1])

/** A flat drawing with each shape as `turn` leaves it. */
export function withEachFlatShape(flat: FlatDiagram, turn: (shape: FlatShape) => FlatShape): FlatDiagram {
  return { ...flat, layers: flat.layers.map((layer) => ({ ...layer, shapes: layer.shapes.map(turn) })) }
}
