import { footprintPath, outlineToPath, personIcon } from '../../geometry/outline'
import type { ShapeKind, Vec2 } from '../../model/types'

/**
 * Little pictures of every shape kind, for the tool rail and the concept library.
 *
 * Kinds that read well from above are drawn straight from `footprintPath`, the same outline the 3D
 * extrusion and the exporters use, so the icon is the real silhouette. Kinds whose footprint says
 * nothing (a cylinder is just a circle from above) get a small side-on glyph instead.
 *
 * Everything is polylines in a square box centred on the origin, x right and y down, like the
 * footprint coordinates themselves.
 */

/** Side of the icon box: glyphs span −ICON_BOX/2 … +ICON_BOX/2. */
export const ICON_BOX = 20

/** Stroke width the glyphs are designed for; they keep half of it clear of the box edge. */
export const ICON_STROKE = 1.5

export interface GlyphPart {
  /** SVG path data in icon-box coordinates. */
  d: string
  /** `body`: a closed silhouette that takes the fill. `line`: detail drawn with the outline colour only. */
  role: 'body' | 'line'
  /** Zones are boundaries rather than things: their outline is dashed. */
  dashed?: boolean
}

/** Footprint (width, depth) each from-above kind is drawn at: its real proportions, eased toward the square box. */
const FOOTPRINT: Partial<Record<ShapeKind, readonly [number, number]>> = {
  roundedBox: [17, 12],
  box: [17, 12],
  diamond: [18, 14],
  ellipse: [17, 13],
  hexagon: [18, 13],
  parallelogram: [18, 11],
  cloud: [18, 13.5],
  zone: [18, 14],
  image: [17, 13],
}

/** Points along an ellipse from angle `from` to `to` (degrees; 0 = east, 90 = down the screen). */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, segments = 14): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i <= segments; i++) {
    const a = ((from + ((to - from) * i) / segments) * Math.PI) / 180
    out.push({ x: cx + Math.cos(a) * rx, z: cy + Math.sin(a) * ry })
  }
  return out
}

function closed(points: readonly Vec2[]): string {
  return outlineToPath(points)
}

function open(points: readonly Vec2[]): string {
  return outlineToPath(points).replace(/ Z$/, '')
}

function circle(cx: number, cy: number, r: number): string {
  return closed(arc(cx, cy, r, r, 0, 360, 24).slice(0, -1))
}

const body = (d: string, dashed?: boolean): GlyphPart => (dashed ? { d, role: 'body', dashed } : { d, role: 'body' })
const line = (d: string): GlyphPart => ({ d, role: 'line' })

/** An upright drum seen from the front: the database symbol. */
function cylinderGlyph(): GlyphPart[] {
  const rx = 6.5
  const ry = 2.6
  const top = -5.4
  const bottom = 5.4
  return [
    body(closed([...arc(0, top, rx, ry, 180, 360), ...arc(0, bottom, rx, ry, 0, 180)])),
    // the near half of the top rim
    line(open(arc(0, top, rx, ry, 180, 0))),
  ]
}

/** A drum lying along X, its open end toward the viewer: a queue or stream. */
function pipeGlyph(): GlyphPart[] {
  const rx = 2.6
  const ry = 4.8
  const end = 6.2
  return [
    body(closed([...arc(end, 0, rx, ry, -90, 90), ...arc(-end, 0, rx, ry, 90, 270)])),
    // the far half of the open end
    line(open(arc(end, 0, rx, ry, 270, 90))),
  ]
}

/** Head and shoulders: the same pictogram the flat person shape uses. */
function personGlyph(): GlyphPart[] {
  const icon = personIcon(13, 16.5)
  return [body(circle(icon.head.cx, icon.head.cz, icon.head.r)), body(closed(icon.body))]
}

/** A playing-piece figure standing up: head on a tapering body. */
function actorGlyph(): GlyphPart[] {
  return [
    body(circle(0, -5.6, 2.9)),
    body(
      closed([
        { x: -2.3, z: -1.7 },
        { x: 2.3, z: -1.7 },
        { x: 5.6, z: 8.4 },
        { x: -5.6, z: 8.4 },
      ]),
    ),
  ]
}

/** A sticky note with its corner turned up. */
function noteGlyph(): GlyphPart[] {
  const h = 7.5
  const fold = 5
  return [
    body(
      closed([
        { x: -h, z: -h },
        { x: h, z: -h },
        { x: h, z: h - fold },
        { x: h - fold, z: h },
        { x: -h, z: h },
      ]),
    ),
    line(
      open([
        { x: h, z: h - fold },
        { x: h - fold, z: h - fold },
        { x: h - fold, z: h },
      ]),
    ),
  ]
}

/** A capital T: free text has no body at all. */
function textGlyph(): GlyphPart[] {
  return [
    line(
      open([
        { x: -6, z: -3.6 },
        { x: -6, z: -6.5 },
        { x: 6, z: -6.5 },
        { x: 6, z: -3.6 },
      ]),
    ),
    line(
      open([
        { x: 0, z: -6.5 },
        { x: 0, z: 6.5 },
      ]),
    ),
    line(
      open([
        { x: -2.6, z: 6.5 },
        { x: 2.6, z: 6.5 },
      ]),
    ),
  ]
}

/** A dashed boundary with the stub of a title in its corner. */
function zoneGlyph(): GlyphPart[] {
  const [w, d] = FOOTPRINT.zone!
  return [
    body(footprintPath('zone', w, d), true),
    line(
      open([
        { x: -5.6, z: -3.5 },
        { x: -1.2, z: -3.5 },
      ]),
    ),
  ]
}

/** A framed picture: hills and a sun. */
function imageGlyph(): GlyphPart[] {
  const [w, d] = FOOTPRINT.image!
  return [
    body(footprintPath('image', w, d)),
    line(
      open([
        { x: -8.5, z: 3.6 },
        { x: -3.6, z: -1.2 },
        { x: 0.6, z: 3 },
        { x: 3, z: 0.8 },
        { x: 8.5, z: 5 },
      ]),
    ),
    line(circle(3.8, -2.9, 1.3)),
  ]
}

/**
 * A token with a spark on it: stands for artwork whose own picture cannot be shown. (Artwork has no button
 * on the rail, and the library draws the artwork itself; this is what is left when there is none to draw.)
 */
function artGlyph(): GlyphPart[] {
  const reach = 4.6
  const waist = 1.5
  return [
    body(footprintPath('roundedBox', 15.5, 15.5)),
    line(
      closed([
        { x: 0, z: -reach },
        { x: waist, z: -waist },
        { x: reach, z: 0 },
        { x: waist, z: waist },
        { x: 0, z: reach },
        { x: -waist, z: waist },
        { x: -reach, z: 0 },
        { x: -waist, z: -waist },
      ]),
    ),
  ]
}

/** The parts that make up the icon of a shape kind, bodies first. */
export function shapeGlyph(kind: ShapeKind): GlyphPart[] {
  switch (kind) {
    case 'art':
      return artGlyph()
    case 'cylinder':
      return cylinderGlyph()
    case 'pipe':
      return pipeGlyph()
    case 'person':
      return personGlyph()
    case 'actor':
      return actorGlyph()
    case 'note':
      return noteGlyph()
    case 'text':
      return textGlyph()
    case 'zone':
      return zoneGlyph()
    case 'image':
      return imageGlyph()
    default: {
      const [w, d] = FOOTPRINT[kind] ?? [17, 12]
      return [body(footprintPath(kind, w, d))]
    }
  }
}
