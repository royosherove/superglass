import { luminance, mix } from '../../model/colors'
import type { Color, ShapeKind } from '../../model/types'
import type { GlyphPart } from './shapeGlyphs'

/**
 * A family's own mark, for its button on the rail.
 *
 * A family's button shows a concept the way the diagram's shape theme draws it. In a theme with pictures a
 * family the theme has not drawn yet would be a bare basic shape among pictures, and one pale box is much
 * like another. So such a button carries the family's mark on the shape: it still shows what a click adds
 * (the shape, in its colour) and says which family it is. The mark is the rail's and only a stand-in: the
 * day the theme has a picture for the concept, the picture shows instead. In the classic theme a concept's
 * basic shape is its picture, for every family alike, and nothing is added to it.
 *
 * Marks are drawn like the shapes' own glyphs (shapeGlyphs.ts): path data in the icon box, centred on the
 * origin, x right and y down.
 */

/** Stroke width the marks are drawn with, in icon-box units: finer than a shape's outline. */
export const MARK_STROKE = 1.2

export interface FamilyMark {
  /** `body` parts are filled with the mark's ink, `line` parts only drawn with it. */
  parts: GlyphPart[]
  /** What the mark covers around its own origin, its stroke included: half its width, and how far up and down. */
  reach: { across: number; up: number; down: number }
}

const MARKS: Record<string, FamilyMark> = {
  // An arrow: work going on from one step to the next.
  Workflows: {
    parts: [
      { d: 'M -3.8 0 L 3.6 0', role: 'line' },
      { d: 'M 1.1 -2.5 L 3.6 0 L 1.1 2.5', role: 'line' },
    ],
    reach: { across: 4.4, up: 3.1, down: 3.1 },
  },
  // A padlock: what may be reached, and what is kept shut.
  'Access and safety': {
    parts: [
      { d: 'M -2.7 0.4 L -2.1 -0.2 L 2.1 -0.2 L 2.7 0.4 L 2.7 3.1 L 2.1 3.7 L -2.1 3.7 L -2.7 3.1 Z', role: 'body' },
      { d: 'M -1.6 -0.2 L -1.6 -2 A 1.6 1.6 0 0 1 1.6 -2 L 1.6 -0.2', role: 'line' },
    ],
    reach: { across: 3.3, up: 4.2, down: 4.3 },
  },
  // The letters C and 4: the pack is no category, and its shapes are plain outlines in every icon set.
  'C4 model': {
    parts: [
      { d: 'M -1.1 -1.9 A 1.65 2.5 0 1 0 -1.1 1.9', role: 'line' },
      { d: 'M 3.1 2.5 L 3.1 -2.5 L 1.1 0.9 L 3.8 0.9', role: 'line' },
    ],
    reach: { across: 4.4, up: 3.1, down: 3.1 },
  },
}

/** The mark of a family or of a pack, by its name, or null for one that has none (the themes draw it). */
export function familyMark(group: string): FamilyMark | null {
  return Object.hasOwn(MARKS, group) ? MARKS[group] : null
}

interface Place {
  /** Where the mark's origin goes in the icon box. */
  x: number
  y: number
  /** How much smaller than drawn it is there. */
  scale: number
}

/**
 * Where a mark sits on each kind's glyph: in the middle of its body, clear of the lines drawn on it (a
 * cylinder's rim, a note's folded corner, a zone's title); on a person, on its shoulders. Kinds with no body
 * to carry a mark have no entry.
 */
const PLACES: Partial<Record<ShapeKind, Place>> = {
  roundedBox: { x: 0, y: 0, scale: 1 },
  box: { x: 0, y: 0, scale: 1 },
  hexagon: { x: 0, y: 0, scale: 1 },
  ellipse: { x: 0, y: 0, scale: 0.95 },
  diamond: { x: 0, y: 0, scale: 0.8 },
  parallelogram: { x: 0, y: 0, scale: 0.85 },
  cloud: { x: 0, y: 0.6, scale: 0.8 },
  cylinder: { x: 0, y: 2.6, scale: 0.95 },
  pipe: { x: -2.4, y: 0, scale: 0.8 },
  note: { x: -1.7, y: -1.3, scale: 0.95 },
  zone: { x: 1.4, y: 1.9, scale: 0.9 },
  person: { x: 0, y: 4.7, scale: 0.9 },
}

/**
 * The ink a mark is drawn in on a shape of colour `fill`: white on a dark shape, a deep shade of the
 * shape's own colour on a light one. A zone is see-through, so its mark is drawn like its outline, in the
 * zone's colour.
 */
export function markInk(kind: ShapeKind, fill: Color): Color {
  if (kind === 'zone') return fill
  return luminance(fill) < 0.18 ? '#ffffff' : mix(fill, '#000000', 0.72)
}

export interface PlacedMark extends Place {
  parts: GlyphPart[]
  ink: Color
}

/**
 * The mark of the family or the pack `group` as it is drawn on a shape of kind `kind` and colour `fill`; null
 * when it has no mark or the kind has no body to carry one (a playing-piece figure, free text).
 */
export function placeMark(group: string, kind: ShapeKind, fill: Color): PlacedMark | null {
  const mark = familyMark(group)
  const place = PLACES[kind]
  if (!mark || !place) return null
  return { ...place, parts: mark.parts, ink: markInk(kind, fill) }
}
