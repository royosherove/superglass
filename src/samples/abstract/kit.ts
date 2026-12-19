import { linkSpec } from '../builder'
import type { ContentBuilder, LayerSpec, LinkSpec, PhaseSpec, PhasedSpec, Point } from '../builder'
import type { Explained } from '../explain'
import { HALF, intended } from '../factory/kit'
import { layerTint, lineColor } from '../palette'
import { PRODUCTS } from './products'
import type { Product, Way } from './products'
import { bindingWords, plateWords } from './sharedWords'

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
  /** The middle of the zone that holds a row of products, by the row's place from 0: its products stand on it. */
  zone: (row: number) => number
}

/** How far south of the line the middle of the first zone is. */
const TO_THE_FIRST_ZONE = 500
/**
 * How deep a zone is, and how far one row of products is from the next. A zone holds its own name north of its
 * products and, south of each, the name that hangs under a product drawn as a picture.
 */
const ZONE_DEPTH = 200
const ROW_PITCH = 240

/** The rows of a drawing with so many rows of products, placed so that the whole drawing is centred on the origin. */
export function rowsFor(productRows: number): Rows {
  const top = productRows === 0 ? -HALF : -(TO_THE_FIRST_ZONE + ZONE_DEPTH / 2 + (productRows - 1) * ROW_PITCH) / 2
  const zone = (row: number): number => top + TO_THE_FIRST_ZONE + row * ROW_PITCH
  return { back2: top - 160, back1: top - HALF, line: top, lane: top + HALF, platform: top + 2 * HALF, zone }
}

/**
 * What a shape beside the way of the work stores: a gate that decides on something other than a piece of work of
 * the line, a slot and a product. A run follows the solid lines, and no line that carries work is meant to
 * reach such a shape.
 */
export const BESIDE_THE_WORK = intended('unreached').facts

/** A piece of work moves on: the only lines with a data flow. */
export const moves: LinkSpec = { style: { dash: 'solid' } }
/** The shape at the start needs the slot at the end. */
export const needs: LinkSpec = { style: { dash: 'dashed' }, flow: { enabled: false } }
/** A product fills a slot. */
const fills: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** A way back, against the direction of the work. */
export const back: LinkSpec = { style: { dash: 'dashed', color: lineColor('orange') }, flow: { enabled: false } }

/** From a shape on the line down to a slot, which it reaches from the north: down `street`, then along the lane to the slot's column `x`. */
export function hook(x: number, street: number, rows: Rows): Point[] {
  return [[street, rows.line], [street, rows.lane], [x, rows.lane]]
}

/** From the slot at `x` to its plate in a row of products, which it reaches from the east: down the street east of the column. */
function binding(x: number, rows: Rows, row: number): Point[] {
  return [[x + HALF, rows.platform], [x + HALF, rows.zone(row)]]
}

/** A slot: it says what it is by an id of the app's definition map, in the fact `is` (definition/words.ts), and states no need. */
export function slot(d: ContentBuilder, key: string, label: string, is: string, at: Point): void {
  d.shape('platform', key, { concept: 'abstract-slot', label, at, factory: { facts: { is, ...BESIDE_THE_WORK } } })
}

/**
 * A product, under its name: the shape of the Library that its row names, as the Library lays it; with none, a
 * plain name plate, every one alike, with no picture and no colour of its own.
 */
function plate(d: ContentBuilder, key: string, product: Product, at: Point, marks: PhasedSpec): void {
  const drawn = product.shape === undefined ? { kind: 'roundedBox' as const } : { concept: product.shape }
  d.shape('products', key, { ...drawn, label: product.name, at, factory: { facts: BESIDE_THE_WORK }, ...marks })
}

/** A row of products: a zone that carries the name of its phase and holds the row's plates. */
function stack(d: ContentBuilder, key: string, name: string, at: Point, width: number, marks: PhasedSpec): void {
  d.shape('products', key, { kind: 'zone', label: name, at, size: { width, depth: ZONE_DEPTH }, ...marks })
}

/** A slot as a row of products reads it: its key, its label and the x of its column. */
export interface SlotPlace {
  key: string
  label: string
  x: number
}

/** One way to fill the slots, as a drawing lays it: its key, which is the key of its phase too, and what its row says. */
export interface WayLaid {
  way: Way
  says: string
}

/** The products of the table that fill, in a way, one of the slots. */
const filling = (way: Way, slots: readonly SlotPlace[]): Product[] => PRODUCTS.filter((one) => one.way === way && slots.some((slot) => slot.key === one.slot))

/** There from the phase `phase` on, and gone from the phase `until` where one is given. */
const thereFrom = (phase: Way, until: Way | undefined): PhasedSpec => (until === undefined ? { phase } : { phase, until })

/**
 * The phases that the rows of products are there in, by the table and the order of the ways alone: the one place
 * that says which products stay. A product is there from the phase of its way until the next phase whose way
 * fills its slot, and a row for as long as one of its products is.
 */
function whenThere(ways: readonly Way[], slots: readonly SlotPlace[]): { ofProduct: (product: Product) => PhasedSpec; ofRow: (way: Way) => PhasedSpec } {
  const goneFrom = (product: Product): Way | undefined => ways.slice(ways.indexOf(product.way) + 1).find((later) => filling(later, slots).some((one) => one.slot === product.slot))
  const ofRow = (way: Way): PhasedSpec => {
    const gone = filling(way, slots).map(goneFrom)
    return thereFrom(way, gone.includes(undefined) ? undefined : ways.findLast((later) => gone.includes(later)))
  }
  return { ofProduct: (product) => thereFrom(product.way, goneFrom(product)), ofRow }
}

/** A row of products reaches this far past the street east of its last plate, where that plate's dotted line runs. */
const PAST_THE_LAST_STREET = 40

/**
 * Lays the rows of products of a drawing, north to south in the order of `ways`, and returns what they say.
 *
 * A row is a zone that carries the name of its phase, the one whose key is the way, and spans the columns of all
 * the `slots`. For each of those slots that the table of products fills in that way it holds a plate straight
 * south of the slot, joined to it by a dotted line. The dotted lines share one explanation, the last returned.
 * A plate is gone when a later row fills its slot, and a row with its last plate (`whenThere`).
 */
export function productRows(d: ContentBuilder, rows: Rows, slots: readonly SlotPlace[], phases: readonly PhaseSpec[], ways: readonly WayLaid[]): Explained[] {
  const columns = slots.map((one) => one.x)
  const [west, east] = [Math.min(...columns), Math.max(...columns)]
  const width = east - west + 2 * (HALF + PAST_THE_LAST_STREET)
  const told: Explained[] = []
  const bindings: string[] = []
  const when = whenThere(ways.map((one) => one.way), slots)
  ways.forEach(({ way, says }, row) => {
    const name = phases.find((phase) => phase.key === way)!.name
    stack(d, `z_${way}`, name, [(west + east) / 2, rows.zone(row)], width, when.ofRow(way))
    told.push({ shapes: [`z_${way}`], says: [says] })
    for (const product of filling(way, slots)) {
      const filled = slots.find((one) => one.key === product.slot)!
      const key = `${way}_${filled.key}`
      plate(d, key, product, [filled.x, rows.zone(row)], when.ofProduct(product))
      d.link(filled.key, key, linkSpec(fills, { from: 'e', to: 'e', via: binding(filled.x, rows, row) }))
      told.push(plateWords(key, product.class, filled.label))
      bindings.push(`${filled.key}_to_${key}`)
    }
  })
  return [...told, bindingWords(bindings)]
}
