import { tellNobody } from '../../art/drawn'
import { buildFlatDiagram } from '../../export/flat/build'
import { isFillLines } from '../../export/flat/freehand'
import { toSvgPath, type PathCommand, type Pt } from '../../export/flat/path'
import type { FlatBand, FlatBounds, FlatConnector, FlatDiagram, FlatLayer, FlatPart, FlatShape } from '../../export/flat/types'
import { renderFlatSvg } from '../../export/svg'
import { diagramAsDocument, subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'

/**
 * The small picture of a diagram of the document that is not on the stage (a card shows it for a shape that
 * holds a diagram, before the diagram is opened): the flat exporter's drawing of it, made to
 * be read at the size of a thumb. It is shown as an `<img>`, where no sheet of the page reaches, so everything
 * that makes it readable that small is done in the flat diagram, before it is written: it stands on the
 * drawing's own canvas colour, as the stage shows it (automatic colours are worked out against that colour, so
 * the lines read on a dark canvas and on a light one); no name is in it (at this size a name is two pixels
 * high); no line is wider than a hairline (every outline and every connector is one; the lines of a shape's
 * artwork, which are finer, stay as fine as they are drawn); a shape that is a picture is drawn as the plate
 * the picture lies on (a thumb cannot show it, and a picture's megabytes stay out of the text); and a Sankey is
 * drawn with its bands, each the filled outline that a saved file draws with fewer of its points, with no word
 * beside a bar: as many bands as its text has room for.
 *
 * This file brings the exporter with it: ./usePicture.ts loads it when a picture is first wanted.
 */

/** The picture is twice as wide as it is high: the box its readers show it in. */
const WIDE = 2

/** A hairline is one part in this many of the picture's width: one pixel where the picture is shown smallest. */
const HAIRLINES_ACROSS = 122

/**
 * The most bands of Sankeys that one picture draws: more are not told apart across so few hairlines, and each
 * is an outline in the text of the picture. The bars are shapes: all of them are drawn.
 */
const MOST_BANDS = 300

/**
 * The most characters that the bands of one picture take in its text. An outline is written point by point,
 * so a few hundred bands weigh more than everything else that a card shows.
 */
const MOST_BAND_CHARACTERS = 120_000

/** Of so many points in a row of an outline the picture keeps one: a saved file's outline is far finer than a hairline shows. */
const POINTS_FOR_ONE = 4

/** An outline has a corner where it turns by more than 30 degrees: the cosine of that turn. */
const COSINE_AT_A_CORNER = Math.cos(Math.PI / 6)

/** What the writer of the picture lays around the outline and the id of a band, at the most: its group and its fill. */
const AROUND_AN_OUTLINE = 128

/** The same for a band that turns: the colours on its way and the line they lie along come with it. */
const AROUND_A_TURN = 512

/** The drawing's bounds grown about their middle to the picture's proportions: the picture fills its box whole. */
function pictureBox(drawn: FlatBounds): FlatBounds {
  const width = Math.max(drawn.width, drawn.height * WIDE)
  const height = width / WIDE
  return { x: drawn.x - (width - drawn.width) / 2, y: drawn.y - (height - drawn.height) / 2, width, height }
}

function thinPart(part: FlatPart, hairline: number): FlatPart {
  // A dashed outline keeps its rhythm, measured in widths of its line.
  const dash = part.dash && part.strokeWidth > 0 ? part.dash.map((length) => (length / part.strokeWidth) * hairline) : part.dash
  return { ...part, strokeWidth: hairline, dash }
}

/**
 * A shape with its outlines as hairlines, without its name, its picture and the mark of a diagram inside it. Its
 * fill stays plain: as hairlines the lines of a fill drawn by hand would stand closer than they are wide.
 */
function plainShape(shape: FlatShape, hairline: number): FlatShape {
  const parts = shape.parts.filter((part) => !isFillLines(part)).map((part) => thinPart(part, hairline))
  return { ...shape, name: '', strokeWidth: hairline, parts, image: null, label: null, inside: null }
}

const plainConnector = (connector: FlatConnector, hairline: number): FlatConnector => ({ ...connector, name: '', width: hairline, pair: undefined, label: null })

/** True where the way from `before` over `at` to `after` has a corner at `at`. Two points at one place count as one. */
function isCorner(before: Pt, at: Pt, after: Pt): boolean {
  const [inX, inY, outX, outY] = [at.x - before.x, at.y - before.y, after.x - at.x, after.y - at.y]
  return inX * outX + inY * outY <= COSINE_AT_A_CORNER * Math.hypot(inX, inY) * Math.hypot(outX, outY)
}

/**
 * An outline with fewer of its points: of the points between two straight steps it keeps every fourth and
 * each corner, so that the ends of a band and a dot keep their form; the first point, the last, and every
 * step that is no straight one stay.
 */
function withFewerPoints(outline: readonly PathCommand[]): PathCommand[] {
  let since = 0
  return outline.filter((step, nth) => {
    if (step.op === 'M') since = 0
    const before = outline[nth - 1]
    const after = outline[nth + 1]
    if (step.op !== 'L' || before === undefined || before.op === 'Z' || after?.op !== 'L') return true
    since += 1
    return since % POINTS_FOR_ONE === 0 || isCorner(before, step, after)
  })
}

/**
 * A band without its name and without the fine line inside it, which is finer than a hairline of the picture,
 * and with fewer points in its outline.
 */
const plainBand = (band: FlatBand): FlatBand => ({ ...band, name: '', edge: undefined, path: withFewerPoints(band.path) })

/** The characters that a band takes in the text of the picture, at the most. */
const charactersOf = (band: FlatBand): number => toSvgPath(band.path).length + band.id.length + (band.blend ? AROUND_A_TURN : AROUND_AN_OUTLINE)

/**
 * The bands that the picture draws of each layer: the first that the flat diagram lays, layer by layer, up to
 * `MOST_BANDS` and while their text stays within `MOST_BAND_CHARACTERS`: the first band that does not fit and
 * every band after it are left out.
 */
function bandsDrawn(layers: readonly FlatLayer[]): FlatBand[][] {
  const drawn: FlatBand[] = []
  let characters = 0
  for (const band of layers.flatMap((layer) => layer.bands ?? []).slice(0, MOST_BANDS)) {
    const next = plainBand(band)
    characters += charactersOf(next)
    if (characters > MOST_BAND_CHARACTERS) break
    drawn.push(next)
  }
  let from = 0
  return layers.map((layer) => drawn.slice(from, (from += layer.bands?.length ?? 0)))
}

/** The flat diagram as a thumb shows it: see the head of this file. */
function asThumb(flat: FlatDiagram): FlatDiagram {
  const bounds = pictureBox(flat.bounds)
  const hairline = bounds.width / HAIRLINES_ACROSS
  const bands = bandsDrawn(flat.layers)
  return {
    ...flat,
    name: '',
    bounds,
    layers: flat.layers.map((layer, nth) => ({
      ...layer,
      name: '',
      bands: bands[nth],
      shapes: layer.shapes.map((shape) => plainShape(shape, hairline)),
      connectors: layer.connectors.filter((connector) => !connector.upright).map((connector) => plainConnector(connector, hairline)),
      homeLoops: layer.homeLoops.map((loop) => ({ ...loop, name: '', width: hairline })),
    })),
  }
}

/** The small picture of one diagram of the document, as the text of an SVG; null for an id the document lacks. */
export function diagramPicture(doc: ArchDocument, diagramId: ID): string | null {
  // An id may be any word: the document's own entries alone are asked.
  const diagram = Object.hasOwn(subDiagramsOf(doc), diagramId) ? diagramAsDocument(doc, diagramId) : null
  // A thumb shows no picture, so it says nothing of one that a room gave up: nobody is told, and no export that is made meanwhile.
  return diagram && renderFlatSvg(asThumb(buildFlatDiagram(diagram, { background: 'document', tell: tellNobody, bands: 'alone' }))).svg
}
