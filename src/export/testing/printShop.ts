import { createDocument, createNode } from '../../model/defaults'
import { withCanvasRun } from '../../model/fillRun'
import type { FillDirection } from '../../model/fillRun'
import type { ArchDocument, Color } from '../../model/types'

/** The two ends of the canvas of a print shop: from linen into indigo. */
export const LINEN: Color = '#f2ead8'
export const INDIGO: Color = '#27336b'

/** A print shop: `count` presses in a row (press-1, press-2, ...), the row `far` units from nought both ways. */
export function printShop(count = 2, far = 0): ArchDocument {
  const doc = createDocument('Print shop')
  for (let n = 1; n <= count; n++) doc.nodes[`press-${n}`] = createNode({ id: `press-${n}`, layerId: doc.layers[0].id, kind: 'box', x: far + n * 260, z: far, label: `Press ${n}` })
  return doc
}

/** The same drawing on a canvas that runs from linen into indigo: downward where no direction is said. */
export function onLinenIntoIndigo(doc: ArchDocument, direction?: FillDirection): ArchDocument {
  return { ...doc, settings: withCanvasRun(doc.settings, { from: LINEN, to: INDIGO, direction }) }
}

/** The one colour that stands for linen into indigo. */
export const LINEN_INDIGO: Color = onLinenIntoIndigo(printShop(0)).settings.background

/** The same drawing on a canvas in that one colour, with no word of a run. */
export function onLinenIndigo(doc: ArchDocument): ArchDocument {
  return { ...doc, settings: { ...doc.settings, background: LINEN_INDIGO } }
}

/** What the rect of the page of an SVG says, each number as a number: the one rect that stands straight under the root. Null where the file writes no page. */
export function pageOf(svg: string): { x: number; y: number; width: number; height: number; fill: string; moved: [number, number]; line: string } | null {
  const line = svg.split('\n').find((written) => written.startsWith('  <rect '))
  if (line === undefined) return null
  const said = (name: string): string => new RegExp(` ${name}="([^"]*)"`).exec(line)?.[1] ?? ''
  const moved = /^translate\((\S+) (\S+)\)$/.exec(said('transform'))
  return { x: Number(said('x')), y: Number(said('y')), width: Number(said('width')), height: Number(said('height')), fill: said('fill'), moved: moved ? [Number(moved[1]), Number(moved[2])] : [0, 0], line }
}

/** The four numbers of the viewBox of an SVG: where the page begins, and its width and height. */
export function viewBoxOf(svg: string): [number, number, number, number] {
  const [x, y, width, height] = (/ viewBox="([^"]*)"/.exec(svg)?.[1] ?? '').split(' ').map(Number)
  return [x, y, width, height]
}

/** The two ends of a gradient of an SVG, as its text says them. */
export function endsOf(entry: string): { x1: number; y1: number; x2: number; y2: number } {
  const said = (name: string): number => Number(new RegExp(` ${name}="([^"]*)"`).exec(entry)?.[1])
  return { x1: said('x1'), y1: said('y1'), x2: said('x2'), y2: said('y2') }
}
