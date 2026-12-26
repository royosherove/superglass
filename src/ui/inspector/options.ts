import { ROUTING_CYCLE } from '../../commands/styleOps'
import type { ZoneOutline } from '../../commands/styleOps'
import { PALETTE } from '../../model/defaults'
import type { Swatch } from '../../model/defaults'
import type {
  AnchorSide,
  ArrowHead,
  DashStyle,
  EdgeRouting,
  LabelMode,
  NodeRole,
  NodeRouting,
} from '../../model/types'
import { BRACKETS } from '../../model/zoneWords'

/** The words the panel and the toolbar use for every choice in the model, in the order they are offered. */

export interface Choice<T extends string> {
  value: T
  label: string
  /** One line explaining the choice, shown under the field while it is the current value. */
  hint?: string
  /** What the tooltip of the choice's picture says, where its name alone would promise more than it does. */
  tip?: string
}

export const LABEL_MODES: Choice<LabelMode>[] = [
  { value: 'flat', label: 'Lie flat', hint: 'Text lies on top of each shape, like print on a box.' },
  { value: 'billboard', label: 'Face the camera', hint: 'Text floats above each shape and turns to face you in 3D.' },
]

export const NODE_ROLES: Choice<NodeRole>[] = [
  { value: 'auto', label: 'Auto', hint: 'A source when nothing flows in, a sink when nothing flows out.' },
  { value: 'source', label: 'Source', hint: 'Sends out new packets at its rate.' },
  { value: 'process', label: 'Passes data on', hint: 'Holds each packet for its delay, then sends it on.' },
  { value: 'sink', label: 'Sink', hint: 'Packets end here.' },
]

export const NODE_ROUTINGS: Choice<NodeRouting>[] = [
  { value: 'random', label: 'One at random', hint: 'Each packet takes one way out, picked by weight.' },
  { value: 'all', label: 'All at once', hint: 'Every way out gets a copy of each packet.' },
  { value: 'roundRobin', label: 'Take turns', hint: 'Packets take the ways out in turn.' },
]

/**
 * What a connector's path and its dashes are called (the owner's row 43): ONE stem each. The Design tab's two
 * fields say the stem, in a section that is the connector's own; the bar over a connector, the tooltips of its two
 * buttons and the heads of the pickers they open say whose it is; the two commands that go round the choices are
 * titled from the same words (`nextOf` of src/commands/defs/style.ts). The outline of a zone has dashes too: its row
 * says the stem under the border of the zone, and its control and its command say whose they are.
 */
export const PATH = 'Path'
export const DASHES = 'Dashes'
export const CONNECTOR_PATH = `Connector ${PATH.toLowerCase()}`
export const CONNECTOR_DASHES = `Connector ${DASHES.toLowerCase()}`
export const ZONE_DASHES = `Zone ${DASHES.toLowerCase()}`

/**
 * What each path is called. "Curved" says what the router does: it bows a connector in one sweep only where each
 * end lies out in front of the other's side, and elsewhere keeps the right-angled way round with wider bends.
 */
const PATH_WORDS: Record<EdgeRouting, Omit<Choice<EdgeRouting>, 'value'>> = {
  orthogonal: { label: 'Right-angled' },
  straight: { label: 'Straight' },
  curved: { label: 'Curved', tip: 'Curved: one bow where the two ends face each other, rounded corners elsewhere' },
}

/** The paths a connector can take, in the ONE order they stand in everywhere: the order Shift+E goes round them, which its command's title says. */
export const EDGE_ROUTINGS: Choice<EdgeRouting>[] = ROUTING_CYCLE.map((value) => ({ value, ...PATH_WORDS[value] }))

export const DASH_STYLES: Choice<DashStyle>[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
]

/** The frame of four corner brackets, as the row of the dashes of a zone offers it. */
export const CORNER_BRACKETS: Choice<typeof BRACKETS> = { value: BRACKETS, label: 'Corner brackets' }

/** What the outline of a zone is chosen from: the dashes of a line, the same entries, then corner brackets. A line keeps the three. */
export const ZONE_OUTLINES: Choice<ZoneOutline>[] = [...DASH_STYLES, CORNER_BRACKETS]

/** The widths of a line the bar offers as pictures; the second is a new connector's. Any other is typed beside them. */
export const LINE_WIDTHS: readonly number[] = [1.5, 2.5, 4, 6]

/** What a connector's width may be, wherever it is typed: the panel's field and the bar's. */
export const LINE_WIDTH_RANGE = { min: 0.5, max: 40, step: 0.5 } as const

/** The button that puts an arrowhead on both ends of a connector: its tooltip and its name for a screen reader. */
export const BOTH_ENDS = 'Arrow at both ends'

export const ARROW_HEADS: Choice<ArrowHead>[] = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'dot', label: 'Dot' },
  { value: 'bar', label: 'Bar' },
]

/**
 * The sides a connector can attach to, in words that mean one thing in both views. The four sides of the
 * footprint are compass sides: sides of the stage (north is the top of the page in the 2D view and the back of the
 * layer in 3D), however the shape is rotated; the two that reach to the layers above and below are faces. "Top" and "Bottom" are
 * never used for a side: in the 3D view they are the view cube's words for the faces.
 */
export const ANCHOR_SIDES: Choice<AnchorSide>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'n', label: 'North side' },
  { value: 'e', label: 'East side' },
  { value: 's', label: 'South side' },
  { value: 'w', label: 'West side' },
  { value: 'up', label: 'Top face', hint: 'It leaves upwards, towards the layer above.' },
  { value: 'down', label: 'Underside', hint: 'It leaves downwards, towards the layer below.' },
]

/** Says where north is, once, wherever a side is chosen. */
export const SIDES_EXPLAINED =
  'North is the top of the page in the 2D view and the back of the layer in 3D.'

/** What a side is called, everywhere it is named. */
export function sideName(side: AnchorSide): string {
  return ANCHOR_SIDES.find((s) => s.value === side)?.label ?? 'Automatic'
}

/** The four sides along which an end can be moved (the same test as `isCompassSide` in geometry/outline.ts). */
export function hasPosition(side: AnchorSide | null | undefined): side is 'n' | 'e' | 's' | 'w' {
  return side === 'n' || side === 'e' || side === 's' || side === 'w'
}

/**
 * The two ends of a side, in the order a position runs along it (-1 … 1, see `EdgeEnd.offset`): west to east
 * along the north and south sides, north to south along the east and west sides.
 */
export function sideEnds(side: 'n' | 'e' | 's' | 'w'): { from: string; to: string } {
  return side === 'n' || side === 's' ? { from: 'west', to: 'east' } : { from: 'north', to: 'south' }
}

/** How far along a side an end may be set from the panel: steps of a twentieth of half the side. */
export const POSITION_STEP = 0.05

/**
 * Where along its side an end attaches, in words: "Middle", "West end", "40% east". An end on one of the four
 * sides that has no position reads as the middle, which is where it is drawn. Where there is no side to be
 * along, no position is claimed (the document keeps none there either): "Automatic" for an end that finds its
 * own side, "None" for an end on a face, which has one place.
 */
export function positionName(side: AnchorSide, offset: number | undefined): string {
  if (side === 'auto') return 'Automatic'
  if (!hasPosition(side)) return 'None'
  if (offset === undefined || !Number.isFinite(offset)) return 'Middle'
  const percent = Math.round(Math.min(1, Math.abs(offset)) * 100)
  if (percent === 0) return 'Middle'
  const { from, to } = sideEnds(side)
  const towards = offset < 0 ? from : to
  return percent === 100 ? `${towards.charAt(0).toUpperCase()}${towards.slice(1)} end` : `${percent}% ${towards}`
}

/**
 * What the fill of a shape made of artwork is called where it is set. A picture keeps the colours it was drawn
 * in; its fill is the colour of its body alone, and the controls that set it say so.
 */
export const ARTWORK_FILL = "Colour of the artwork's body"

const QUICK_FILL_IDS = ['white', 'ink', 'red', 'orange', 'yellow', 'green', 'blue', 'violet']

/** The eight fills offered directly on the floating toolbar; the rest of the palette is one click further. */
export const QUICK_FILLS: Swatch[] = QUICK_FILL_IDS.map((id) => PALETTE.find((s) => s.id === id)).filter(
  (s): s is Swatch => !!s,
)
