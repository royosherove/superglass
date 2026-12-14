import { tellNobody } from '../../art/drawn'
import { buildFlatDiagram } from '../../export/flat/build'
import type { FlatBounds, FlatConnector, FlatDiagram, FlatPart, FlatShape } from '../../export/flat/types'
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
 * artwork, which are finer, stay as fine as they are drawn); and a shape that is a picture is drawn as the plate
 * the picture lies on (a thumb cannot show it, and a picture's megabytes stay out of the text).
 *
 * This file brings the exporter with it: ./usePicture.ts loads it when a picture is first wanted.
 */

/** The picture is twice as wide as it is high: the box its readers show it in. */
const WIDE = 2

/** A hairline is one part in this many of the picture's width: one pixel where the picture is shown smallest. */
const HAIRLINES_ACROSS = 122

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

/** A shape with its outlines as hairlines, without its name, its picture and the mark of a diagram inside it. */
function plainShape(shape: FlatShape, hairline: number): FlatShape {
  return { ...shape, name: '', strokeWidth: hairline, parts: shape.parts.map((part) => thinPart(part, hairline)), image: null, label: null, inside: null }
}

const plainConnector = (connector: FlatConnector, hairline: number): FlatConnector => ({ ...connector, name: '', width: hairline, label: null })

/** The flat diagram as a thumb shows it: see the head of this file. */
function asThumb(flat: FlatDiagram): FlatDiagram {
  const bounds = pictureBox(flat.bounds)
  const hairline = bounds.width / HAIRLINES_ACROSS
  return {
    ...flat,
    name: '',
    bounds,
    layers: flat.layers.map((layer) => ({
      ...layer,
      name: '',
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
  return diagram && renderFlatSvg(asThumb(buildFlatDiagram(diagram, { background: 'document', tell: tellNobody }))).svg
}
