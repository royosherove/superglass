import { INKS_DRAWN } from '../../look/labelInks'
import { ARROW_HEADS, DASHES, ICON_MODES, SHAPE_FONTS } from '../../model/choices'
import { isHexColor, NO_TEXT_PLATE, parseHex, toHex } from '../../model/colors'
import { DEFAULT_EDGE_STYLE, DEFAULT_NODE_STYLE, KINDS } from '../../model/defaults'
import { HOME_LOOP_COLORS } from '../../model/homeLoop'
import { isPrompt } from '../../model/prompt'
import { CUT_CORNER, readRadiusWord } from '../../model/radiusWord'
import type { AutoColor, Color, DashStyle, EdgeItem, NodeItem, NodeStyle, ShapeKind } from '../../model/types'
import { ZONE_STRENGTH_BOUNDS } from '../../model/zoneStrengths'
import { BRACKETS, TAB, titleOnTab, zoneFrame } from '../../model/zoneWords'

/**
 * Copies of a shape or connector in which every number is finite and in range and every colour is a colour.
 *
 * Documents are validated when they are loaded, so this should never change anything. But what the exporters
 * write is read by programs that give up on a whole file over one bad value (a NaN in a path, a colour that
 * is not hex in a slide), so nothing reaches the output unchecked.
 */

function number(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

/** A colour written with six digits, or undefined for what is no colour. */
function colorIfAny(value: unknown): Color | undefined {
  return isHexColor(value) ? toHex(parseHex(value)) : undefined
}

function color(value: unknown, fallback: Color): Color {
  return colorIfAny(value) ?? fallback
}

function autoColor(value: unknown): AutoColor {
  return colorIfAny(value) ?? 'auto'
}

/** The strengths of a zone that a file draws: of its floor and of its frame. The share of its title is drawn by no file. */
const STRENGTHS_DRAWN = ['fillOpacity', 'strokeOpacity'] as const

/** The strengths that a style says, each where it is a number, within the bounds of the word (model/zoneStrengths.ts): a nought is a word. */
function strengthsSaid(style: Partial<NodeStyle>): Pick<NodeStyle, (typeof STRENGTHS_DRAWN)[number]> {
  const said: Pick<NodeStyle, (typeof STRENGTHS_DRAWN)[number]> = {}
  for (const word of STRENGTHS_DRAWN) {
    if (typeof style[word] === 'number' && Number.isFinite(style[word])) said[word] = number(style[word], ZONE_STRENGTH_BOUNDS.least, ZONE_STRENGTH_BOUNDS.least, ZONE_STRENGTH_BOUNDS.most)
  }
  return said
}

export function soundNode(node: NodeItem): NodeItem {
  const kind: ShapeKind = Object.hasOwn(KINDS, node.kind) ? node.kind : 'roundedBox'
  const spec = KINDS[kind]
  const style = { ...DEFAULT_NODE_STYLE, ...spec.style, ...node.style }
  const sound: NodeItem = {
    ...node,
    kind,
    label: typeof node.label === 'string' ? node.label : '',
    position: { x: number(node.position?.x, 0), z: number(node.position?.z, 0) },
    lift: number(node.lift, 0),
    size: {
      width: number(node.size?.width, spec.size.width, 1),
      depth: number(node.size?.depth, spec.size.depth, 1),
      height: number(node.size?.height, spec.size.height, 0),
    },
    rotation: number(node.rotation, 0),
    style: {
      fill: color(style.fill, spec.style.fill ?? DEFAULT_NODE_STYLE.fill),
      stroke: autoColor(style.stroke),
      strokeWidth: number(style.strokeWidth, DEFAULT_NODE_STYLE.strokeWidth, 0, 200),
      // A solid outline is no dash, as in the file: a word that is no dash is no word.
      ...(DASHES.includes(style.dash as DashStyle) && (style.dash as DashStyle) !== 'solid' && { dash: style.dash }),
      textColor: autoColor(style.textColor),
      ...(style.markColor !== undefined && { markColor: autoColor(style.markColor) }),
      ...(style.iconMode !== undefined && ICON_MODES.includes(style.iconMode) && { iconMode: style.iconMode }),
      fontSize: number(style.fontSize, DEFAULT_NODE_STYLE.fontSize, 1, 2000),
      bold: style.bold === true,
      italic: style.italic === true,
      ...(style.font !== undefined && SHAPE_FONTS.includes(style.font) && { font: style.font }),
      opacity: number(style.opacity, 1, 0, 1),
      // The corner radius is a word of the drawing: it stays where it is a length, within its bounds.
      ...readRadiusWord(style),
      // That its corners are cut is one word of the drawing: it stays where it is that word to the letter.
      ...(style.corner === CUT_CORNER && { corner: CUT_CORNER }),
      // That a zone draws corner brackets is one word of the drawing: it stays where the frame of the zone is that word (model/zoneWords.ts).
      ...(zoneFrame(kind, style) === BRACKETS && { frame: BRACKETS }),
      // That a zone lays its title on a tab is one word of the drawing: it stays where the zone says that word (model/zoneWords.ts).
      ...(titleOnTab(kind, style) && { titleAs: TAB }),
      // How strong a zone draws its floor and its frame are words of the drawing: each stays where it is a number.
      ...strengthsSaid(style),
      // The inks of its label are a word of the drawing: it stays where this build draws such inks, with the sign that they go by where that is a sign.
      ...(typeof style.inks === 'string' && INKS_DRAWN.includes(style.inks) && { inks: style.inks, ...(isPrompt(style.prompt) && { prompt: style.prompt }) }),
    },
  }
  if (typeof node.imageSrc !== 'string' || !node.imageSrc) delete sound.imageSrc
  if (typeof node.art !== 'string' || !node.art) delete sound.art
  if (typeof node.artSvg !== 'string' || !node.artSvg) delete sound.artSvg
  return sound
}

export function soundEdge(edge: EdgeItem): EdgeItem {
  const style = { ...DEFAULT_EDGE_STYLE, ...edge.style }
  // The colours of its text and of the plate under it stand only where they are colours.
  const textColor = colorIfAny(style.textColor)
  const textBackground = colorIfAny(style.textBackground)
  // That no plate is drawn stands only where the connector says the word itself: anything else is drawn with a plate, as on the stage.
  const noPlate = style.textPlate === NO_TEXT_PLATE
  // The font of its text stands only where it is a font that words may be set in, as for a shape.
  const font = style.font !== undefined && SHAPE_FONTS.includes(style.font) && style.font
  return {
    ...edge,
    label: typeof edge.label === 'string' ? edge.label : '',
    style: {
      color: autoColor(style.color),
      width: number(style.width, DEFAULT_EDGE_STYLE.width, 0.25, 200),
      dash: DASHES.includes(style.dash) ? style.dash : 'solid',
      arrowStart: ARROW_HEADS.includes(style.arrowStart) ? style.arrowStart : 'none',
      arrowEnd: ARROW_HEADS.includes(style.arrowEnd) ? style.arrowEnd : 'none',
      opacity: number(style.opacity, 1, 0, 1),
      ...(textColor && { textColor }),
      ...(textBackground && { textBackground }),
      ...(noPlate && { textPlate: NO_TEXT_PLATE }),
      ...(font && { font }),
    },
  }
}

/** The colour of a loop: its own where that is a colour, else the first of the colours a loop is given. */
export function soundHomeLoopColor(value: unknown): Color {
  return color(value, HOME_LOOP_COLORS[0])
}
