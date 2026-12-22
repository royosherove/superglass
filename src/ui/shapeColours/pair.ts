import { artworkFor, hasOfficialArt } from '../../art'
import type { Look, LookOf } from '../../look/palette'
import { resolveTextColor } from '../../model/colors'
import { PALETTE } from '../../model/defaults'
import { asDrawn, autoMarkColor, backgroundPatch, colourParts, drawnFill, isRepainted, resolveMarkColor, textPatch } from '../../model/shapeColours'
import type { ColourParts } from '../../model/shapeColours'
import type { ID, NodeItem, NodeStyle } from '../../model/types'
import { common, isMixed } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'
import { sameColor } from '../kit'
import type { FirstChoice } from '../kit'
import { defaultChoice } from './defaultChoice'
import { AUTO, CHIP, MIXED_WORD, NONE } from './words'

/**
 * A shape's two colours as a pair: BACKGROUND is what fills the shape, TEXT is what is written or drawn ON it.
 * The name UNDER a shape is neither and has a row of its own. Which of the three a shape has, and what a choice
 * writes, is the one rule of model/shapeColours.ts; this file says, for a selection of shapes, what each row
 * shows and which shapes it writes to. The chip on the bar and its chooser draw that and decide nothing themselves.
 */

export type Row = 'background' | 'text' | 'nameUnder'

/** The rows in the order the chooser lays them. */
const ROWS: readonly Row[] = ['background', 'text', 'nameUnder']

/** The rows one shape has, by the rule. */
export function rowsOf(node: NodeItem): readonly Row[] {
  const parts = colourParts(node)
  const has: Record<Row, boolean> = { background: parts.background.field !== null, text: parts.text.length > 0, nameUnder: parts.nameApart }
  return ROWS.filter((row) => has[row])
}

/** What the row "Text" paints for one shape: its words where the shape is a text, the mark on a picture, else the name on it. */
type TextPaints = 'words' | 'mark' | 'name'

function textPaints(node: NodeItem): TextPaints {
  if (node.kind === 'text') return 'words'
  return colourParts(node).text[0] === 'markColor' ? 'mark' : 'name'
}

/** One row of the chooser for the selected shapes that have it. */
export interface RowState {
  row: Row
  /** The shapes that have the row: a choice in it writes to these and to no other. */
  ids: ID[]
  /** The colour as the document has it: a hex colour, or 'auto' for a name or a mark left to the app. */
  value: MaybeMixed<string>
  /** The colour as it is drawn (what 'auto' comes to); undefined where the shapes differ. */
  drawn: string | undefined
  /** For a row of a name or a mark: what "Auto" comes to for these shapes; undefined where they differ. */
  auto: string | undefined
  /**
   * True where the value is only what a picture shows by itself: nobody chose its mark's colour yet. Nothing is
   * ticked then, and choosing that very colour is a change (a fill chosen later leaves the mark alone).
   */
  unchosen: boolean
  /** For the row "Text": what it paints, where every shape of the row agrees. */
  paints?: TextPaints
  /** For the row "Background": the choice that stands first in its palette. */
  first?: FirstChoice
}

/** Why a selection has no background to choose, in the rule's word. */
type NoBackground = Extract<ColourParts['background'], { field: null }>['reason']

/** Pictures that wear chosen colours: "As drawn" gives each its own back. */
export interface Repainted {
  ids: ID[]
  /** A maker's official icon is among them. */
  makers: boolean
}

export interface Pair {
  rows: RowState[]
  /** Set where the selection has no row "Background": why. */
  resting?: NoBackground
  /** The chip's sample: the background as drawn; null where there is none. */
  sample: MaybeMixed<string> | null
  /** The chip's letter A: the text's colour as drawn; null where nothing is written or drawn on a selected shape. */
  letter: MaybeMixed<string> | null
  /** What the chip is called, with the pair it shows. */
  name: string
  /** Set where a selected picture wears chosen colours. */
  repainted?: Repainted
  /** How many of the selected shapes are a maker's official icon. */
  makersIcons: number
}

/** What a row shows of ONE shape. */
interface Shown {
  value: string
  drawn: string
  auto: string | undefined
  unchosen: boolean
}

/** The one value the items share, or undefined where they differ. */
function shared<T, V>(items: readonly T[], read: (item: T) => V): V | undefined {
  const value = common(items, read)
  return isMixed(value) ? undefined : value
}

/** A shape as it is with its name's colour left to the app. */
const withAutoName = (node: NodeItem): NodeItem => ({ ...node, style: { ...node.style, textColor: 'auto' } })

function nameShown(node: NodeItem, canvas: string): Shown {
  return { value: node.style.textColor, drawn: resolveTextColor(node, canvas), auto: resolveTextColor(withAutoName(node), canvas), unchosen: false }
}

function markShown(node: NodeItem): Shown {
  const { markColor, iconMode } = node.style
  const auto = autoMarkColor({ fill: drawnFill(node) })
  if (markColor !== undefined) return { value: markColor, drawn: markColor === 'auto' ? auto : markColor, auto, unchosen: false }
  // Nobody chose: the picture's own. A picture in one colour or as an outline is drawn in the ink that reads on its fill.
  const own = (iconMode === undefined ? resolveMarkColor(node, artworkFor(node)) : null) ?? auto
  return { value: own, drawn: own, auto, unchosen: true }
}

function backgroundShown(node: NodeItem): Shown {
  const fill = drawnFill(node)
  return { value: fill, drawn: fill, auto: undefined, unchosen: false }
}

function shownOf(row: Row, node: NodeItem, canvas: string): Shown {
  if (row === 'background') return backgroundShown(node)
  return row === 'text' && textPaints(node) === 'mark' ? markShown(node) : nameShown(node, canvas)
}

function rowState(row: Row, nodes: readonly NodeItem[], drawing: LookOf): RowState {
  const canvas = drawing.background
  const shown = nodes.map((n) => shownOf(row, n, canvas))
  return {
    row,
    ids: nodes.map((n) => n.id),
    value: common(shown, (s) => s.value.toLowerCase()),
    drawn: shared(shown, (s) => s.drawn.toLowerCase()),
    auto: shared(shown, (s) => s.auto?.toLowerCase()),
    unchosen: shown.some((s) => s.unchosen),
    paints: row === 'text' ? shared(nodes, textPaints) : undefined,
    first: (row === 'background' && defaultChoice(nodes, drawing)) || undefined,
  }
}

/** A colour as it is said: "Auto", the palette's name for it, else its code. */
function said(value: MaybeMixed<string> | null): string {
  if (value === null) return NONE
  if (isMixed(value)) return MIXED_WORD
  if (value === 'auto') return AUTO
  return PALETTE.find((s) => sameColor(s.color, value))?.name ?? value.toUpperCase()
}

/** What the chip shows of a row: its colour as drawn, "Mixed" where the shapes differ, null where no shape has the row. */
function shown(row: RowState | undefined): MaybeMixed<string> | null {
  if (!row) return null
  return row.drawn ?? row.value
}

/** Why the first selected shape that has no background has none. */
function noBackground(nodes: readonly NodeItem[]): NoBackground | undefined {
  for (const node of nodes) {
    const { background } = colourParts(node)
    if (background.field === null) return background.reason
  }
  return undefined
}

/** A shape that is a picture: it has colours it was drawn in. */
export const isPicture = (node: NodeItem): boolean => asDrawn(node) !== null

function repaintedOf(nodes: readonly NodeItem[]): Repainted | undefined {
  const pictures = nodes.filter(isRepainted)
  if (pictures.length === 0) return undefined
  return { ids: pictures.map((n) => n.id), makers: pictures.some(hasOfficialArt) }
}

/** The pair of a selection of shapes on a canvas of the given colour, in a drawing of the given look where it has one. */
export function pairOf(nodes: readonly NodeItem[], canvas: string, look?: Look): Pair {
  const drawing: LookOf = { background: canvas, palette: look }
  const rows = ROWS.flatMap((row) => {
    const having = nodes.filter((n) => rowsOf(n).includes(row))
    return having.length > 0 ? [rowState(row, having, drawing)] : []
  })
  const background = rows.find((r) => r.row === 'background')
  const text = rows.find((r) => r.row === 'text')
  return {
    rows,
    resting: background ? undefined : noBackground(nodes),
    sample: shown(background),
    letter: shown(text),
    name: `${CHIP}: ${said(background?.value ?? null)}, ${said(text?.value ?? null)}`,
    repainted: repaintedOf(nodes),
    makersIcons: nodes.filter(hasOfficialArt).length,
  }
}

/**
 * What a choice in a row writes into ONE of the row's shapes: the patch the rule gives that shape. The name
 * under a shape is no part of the rule: its colour is the name's own field.
 */
export function ruleOf(row: Row, colour: string): (node: NodeItem) => Partial<NodeStyle> | null {
  if (row === 'background') return (node) => backgroundPatch(node, colour)
  if (row === 'text') return (node) => textPatch(node, colour)
  return () => ({ textColor: colour })
}
