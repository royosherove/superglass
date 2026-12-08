import { luminance, mix } from '../../model/colors'
import type { Color, ShapeKind } from '../../model/types'
import { MARK_STROKE } from './familyMarks'
import type { PlacedMark } from './familyMarks'
import { ICON_BOX, ICON_STROKE, shapeGlyph } from './shapeGlyphs'
import type { GlyphPart } from './shapeGlyphs'

export interface ShapeIconProps {
  kind: ShapeKind
  /**
   * Paint the shape in this colour, the way it will look on the stage (the concept library).
   * Leave out for a line icon that follows the surrounding text colour (the tool rail).
   */
  fill?: Color
  /** Rendered width and height in px. */
  size?: number
  /** A family's mark to draw on the shape (see familyMarks.ts): on a family's rail button only. */
  mark?: PlacedMark | null
  className?: string
}

const glyphs = new Map<ShapeKind, GlyphPart[]>()

function glyphOf(kind: ShapeKind): GlyphPart[] {
  let parts = glyphs.get(kind)
  if (!parts) {
    parts = shapeGlyph(kind)
    glyphs.set(kind, parts)
  }
  return parts
}

/** The outline shade the scene gives a filled shape: darker than the fill, or lighter when the fill is near black. */
function outlineFor(fill: Color): Color {
  return luminance(fill) < 0.08 ? mix(fill, '#ffffff', 0.38) : mix(fill, '#000000', 0.42)
}

const HALF = ICON_BOX / 2

/** A small picture of a shape kind, drawn from the same outline as the shape itself. Decorative: name it elsewhere. */
export function ShapeIcon({ kind, fill, size = ICON_BOX, mark, className }: ShapeIconProps) {
  // A zone is a see-through boundary, so even "in colour" it stays a tinted outline rather than a slab.
  const tinted = !fill || kind === 'zone'
  const stroke = !fill ? 'currentColor' : kind === 'zone' ? fill : outlineFor(fill)
  const bodyFill = fill ?? 'currentColor'
  const bodyOpacity = !tinted ? 1 : fill ? 0.24 : 0.14
  return (
    <svg
      className={className ? `shape-icon ${className}` : 'shape-icon'}
      width={size}
      height={size}
      viewBox={`${-HALF} ${-HALF} ${ICON_BOX} ${ICON_BOX}`}
      fill="none"
      stroke={stroke}
      strokeWidth={ICON_STROKE}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      {glyphOf(kind).map((part, i) => (
        <path
          key={i}
          d={part.d}
          fill={part.role === 'body' ? bodyFill : 'none'}
          fillOpacity={part.role === 'body' ? bodyOpacity : undefined}
          strokeDasharray={part.dashed ? '2.6 2.1' : undefined}
        />
      ))}
      {mark && (
        // Scaled down as a whole, so the stroke is thickened back to what it is drawn with.
        <g
          transform={`translate(${mark.x} ${mark.y}) scale(${mark.scale})`}
          stroke={mark.ink}
          strokeWidth={MARK_STROKE / mark.scale}
          data-family-mark=""
        >
          {mark.parts.map((part, i) => (
            <path key={i} d={part.d} fill={part.role === 'body' ? mark.ink : 'none'} />
          ))}
        </g>
      )}
    </svg>
  )
}
