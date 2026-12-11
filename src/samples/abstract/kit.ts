import type { ContentBuilder, LayerSpec, LinkSpec, PhasedSpec, Point } from '../builder'
import { HALF } from '../factory/kit'
import { layerTint, lineColor } from '../palette'

/**
 * What the examples drawn with the pack "Abstract bindings" are drawn with.
 *
 * Such an example is a factory designed before its products are chosen. It stands on three layers, each a band
 * from north to south: the line (what happens to a piece of work), the platform (what the line needs, as slots
 * that name no product) and the products (what fills each slot). Its phases are ways to fill the slots: the first
 * phase holds no product, and each later one brings a row of products in, each straight south of its slot.
 *
 * Shapes stand on columns 240 apart, as in the AI factory examples (factory/kit.ts). A connector leaves by a
 * side, runs north-south along the street east of its column and never touches the south side of a shape, where
 * a name may hang.
 */

/** The three layers by their keys, in the order they are added: the first is the bottom of the stack. */
export const LAYERS = {
  products: { name: 'Products', color: layerTint('blue') },
  /** A slot on a layer of this name is the platform's in a definition (definition/words.ts). */
  platform: { name: 'Platform', color: layerTint('violet') },
  line: { name: 'The line', color: layerTint('green') },
} as const satisfies Record<string, LayerSpec>

/** The rows (z) of a drawing, north to south. */
export interface Rows {
  /** Two lanes north of the line, for the ways back. */
  back2: number
  back1: number
  line: number
  /** The lane between the line and the platform. */
  lane: number
  platform: number
  /** The middle of the zone that holds a row of products, by the row's place from 0. */
  zone: (row: number) => number
  /** The middle of the plates of that row: south of the zone's middle, so that the zone's name has room north of them. */
  plate: (row: number) => number
}

/** How deep a zone is, and how far one row of products is from the next. */
const ZONE_DEPTH = 160
const ROW_PITCH = 200

/** The rows of a drawing with so many rows of products, placed so that the whole drawing is centred on the origin. */
export function rowsFor(productRows: number): Rows {
  const top = productRows === 0 ? -HALF : -(560 + (productRows - 1) * ROW_PITCH) / 2
  const zone = (row: number): number => top + 480 + row * ROW_PITCH
  return { back2: top - 160, back1: top - HALF, line: top, lane: top + HALF, platform: top + 2 * HALF, zone, plate: (row) => zone(row) + 20 }
}

/** A piece of work moves on: the only lines with a data flow. */
export const moves: LinkSpec = { style: { dash: 'solid' } }
/** The shape at the start needs the slot at the end. */
export const needs: LinkSpec = { style: { dash: 'dashed' }, flow: { enabled: false } }
/** A product fills a slot. */
export const fills: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** A way back, against the direction of the work. */
export const back: LinkSpec = { style: { dash: 'dashed', color: lineColor('orange') }, flow: { enabled: false } }

/** From a shape on the line down to a slot, which it reaches from the north: down `street`, then along the lane to the slot's column `x`. */
export function hook(x: number, street: number, rows: Rows): Point[] {
  return [[street, rows.line], [street, rows.lane], [x, rows.lane]]
}

/** From the slot at `x` to its plate in a row of products, which it reaches from the east: down the street east of the column. */
export function binding(x: number, rows: Rows, row: number): Point[] {
  return [[x + HALF, rows.platform], [x + HALF, rows.plate(row)]]
}

/** A slot: it says what it is by an id of the app's definition map, in the fact `is` (definition/words.ts), and states no need. */
export function slot(d: ContentBuilder, key: string, label: string, is: string, at: Point): void {
  d.shape('platform', key, { concept: 'abstract-slot', label, at, factory: { facts: { is } } })
}

/** A product: a plain name plate, every one alike, with no picture and no colour of its own. */
export function plate(d: ContentBuilder, key: string, name: string, at: Point, marks: PhasedSpec): void {
  d.shape('products', key, { kind: 'roundedBox', label: name, at, ...marks })
}

/** A row of products: a zone that carries the name of its phase and holds the row's plates. */
export function stack(d: ContentBuilder, key: string, name: string, at: Point, width: number, marks: PhasedSpec): void {
  d.shape('products', key, { kind: 'zone', label: name, at, size: { width, depth: ZONE_DEPTH }, ...marks })
}
