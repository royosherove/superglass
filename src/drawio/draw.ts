import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import { group } from '../model/group'
import { markNotMeantToRun } from '../model/notMeantToRun'
import { framesNamed, withSankey } from '../model/sankey'
import { sankeyMade, withSankeyParts } from '../model/sankeyMade'
import { sankeyStyleOf } from '../model/sankeyStyle'
import type { SankeyStyleWord } from '../model/sankeyStyle'
import type { ArchDocument, NodeItem, NodeStyle } from '../model/types'
import { cutTo } from '../model/line'
import type { Connector, End } from './connectors'
import { labelOf } from './label'
import { DRAWIO_LIMITS } from './limits'
import { connectorLook, connectorRoute, shapeLook } from './looks'
import type { DrawnBand } from './sankey'
import { nameOf } from './shapes'
import type { FileLayer, Placed, Shape } from './shapes'
import type { Style } from './style'
import { standingOf } from './turn'

/** The name of a file without its ending. */
function withoutEnding(line: string): string {
  const ending = line.lastIndexOf('.')
  return ending < 0 ? line : line.slice(0, ending)
}

/** A name that draw.io itself gives a page by its place: "Page-1". */
const NAMED_BY_ITS_PLACE = /^page-\d+$/i

/**
 * The name of the diagram of one page of a file of several: the page's own, kept as the name of a layer is; where
 * the page has none, or only the one that draw.io gave it by its place, the name of the file with the page's number.
 */
export function pageNameOf(written: string, fileName: string, number: number): string {
  const { name } = nameOf(labelOf(written, false))
  if (name !== '' && !NAMED_BY_ITS_PLACE.test(name)) return name
  const numbered = ` ${number}`
  const file = nameOf(fileName, withoutEnding).name || 'Page'
  return `${cutTo(file, DRAWIO_LIMITS.name - numbered.length).trim()}${numbered}`
}

/** A new diagram named as its file without its ending, as far as a diagram keeps a name; as any new diagram where nothing of the name is kept. */
export const namedAsFile = (fileName: string): ArchDocument => createDocument(nameOf(fileName, withoutEnding).name || undefined)

/** A new diagram named as its file, with these layers of the file and nothing on them, the first at the bottom, marked as a picture that is not meant to run. A layer with no name is named by its place, as the app names one. */
function emptyDrawing(fileName: string, layers: readonly FileLayer[]): ArchDocument {
  const doc = namedAsFile(fileName)
  doc.layers = layers.map(({ name, hidden, locked }, at) => ({ ...createLayer(name || `Layer ${at + 1}`, at, `l${at + 1}`), visible: !hidden, locked }))
  doc.groundLayerId = doc.layers[0].id
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  markNotMeantToRun(doc.factory, true)
  return doc
}

/**
 * The diagram of the layers, shapes and connectors that were made of a file: named as the file without its ending,
 * each layer under its name, hidden or locked as the file says, the first at the bottom, and every shape on the
 * layer that it lay on, turned as `turn.ts` says, a box and the marks that ride it one group. A shape and a connector
 * have the colours of the file where `looks.ts` keeps them, else the app's own, and the diagram is marked as a
 * picture that is not meant to run. Its ids are its own, in the order of
 * the file: no id of the file is kept.
 */
export function documentOf(fileName: string, { layers, shapes, layerOf }: Placed, connectors: readonly Connector[]): ArchDocument {
  const doc = emptyDrawing(fileName, layers)
  const idOf = (shape: Shape): string => `n${shape.row}`
  const groups = new Map<Shape, string[]>()
  for (const shape of shapes) {
    // A shape of the catalogue is made as the catalogue draws it, which a kind that is named would undo.
    const what = shape.concept ? { concept: shape.concept } : { kind: shape.kind }
    doc.nodes[idOf(shape)] = createNode({ id: idOf(shape), layerId: doc.layers[layerOf(shape.cell)].id, ...what, label: shape.words ?? shape.cell.value, x: shape.x, z: shape.z, ...standingOf(shape), style: shapeLook(shape) })
    if (!shape.group) continue
    const together = groups.get(shape.group)
    if (together) together.push(idOf(shape))
    else groups.set(shape.group, [idOf(shape)])
  }
  // A box and the marks that ride it are one group, under a word of the box.
  for (const [box, together] of groups) group(doc, together, `g${box.row}`)
  connectors.forEach(({ cell, source, target, label }, at) => {
    const id = `e${at + 1}`
    doc.edges[id] = createEdge({ id, source: idOf(source), target: idOf(target), label, routing: connectorRoute(cell.style), style: connectorLook(cell.style, label !== '') })
  })
  return doc
}

/** A bar of a Sankey as its page draws it: its name, what it keeps of the look of the file, and where it stands and how large, by its middle. */
interface BarDrawn {
  name: string
  look: Partial<NodeStyle>
  x: number
  z: number
  width: number
  depth: number
}

/** The colour of the body of a band: of one that is drawn filled its fill, else that of its line. None where the file says none that is kept. */
const bodyOf = (style: Style): string => (style.filledLine && style.fill) || style.line

/** An end of a band, with the band that it is an end of. */
interface Stand {
  end: End
  band: DrawnBand
}

/**
 * The bar that an end of a band stands on: the shape of the file, named and coloured as any shape of a file is;
 * or, at an end that lies free, a bar made there, named by the label of the band and filled with the colour of
 * its body, as thick as a bar of `thickness` and as long as the band is wide.
 */
function barAt({ end, band: { connector, width } }: Stand, thickness: number): BarDrawn {
  if ('shape' in end) {
    const { shape } = end
    return { name: shape.words ?? shape.cell.value, look: shapeLook(shape), x: shape.x, z: shape.z, width: shape.width, depth: shape.depth }
  }
  const body = bodyOf(connector.cell.style)
  return { name: connector.label, look: body ? { fill: body } : {}, ...end.at, width: thickness, depth: width }
}

/** A page of wide connectors opens in the style that draws flat strips with a fine edge. */
export const SANKEY_PAGE_STYLE: SankeyStyleWord = 'paper'

/** A page of bands as the diagram of one Sankey, with how many shapes and connectors it holds and how many of its bars were made at ends that lie free. */
export interface SankeyDrawn {
  doc: ArchDocument
  counts: { shapes: number; connectors: number }
  barsMade: number
}

/**
 * THE DIAGRAM OF A PAGE WHOSE BANDS ARE A SANKEY: one Sankey in the style of such a page on one layer, that of the page
 * that lies at the bottom, named as the file. A bar stands for each shape that a band stands on and for each end
 * that lies free (`barAt`), and the amount of a band is its width as the file draws it; no unit is said. The
 * maker of a Sankey of rows lays it: it is asked with a number for each bar, since two bars of a file may wear
 * one name and a bar may wear none, and each bar then gets its name, its look, and its place and size on the
 * page. So the frame is the box of the drawing, the bars of a column stand in the order of the drawing, and the
 * Sankey is settled as one that was pasted is. Nothing where the maker makes no Sankey of the bands, where it
 * makes fewer bands than there are (two that join the same two bars one way are one to it), and where the bars
 * or the bands are more than the pages of a file may hold of each, before anything is laid out.
 */
export function sankeyDocumentOf(fileName: string, bands: readonly DrawnBand[], layer: FileLayer): SankeyDrawn | null {
  const stands: Stand[] = []
  const numbers = new Map<Shape | End, string>()
  const numberOf = (end: End, band: DrawnBand): string => {
    const on = 'shape' in end ? end.shape : end
    const number = numbers.get(on) ?? String(stands.push({ end, band }) - 1)
    numbers.set(on, number)
    return number
  }
  const rows = bands.map((band) => ({ from: numberOf(band.source, band), to: numberOf(band.target, band), value: band.width }))
  if (Math.max(stands.length, bands.length) > DRAWIO_LIMITS.ofEach) return null
  const doc = emptyDrawing(fileName, [{ ...layer, hidden: false }])
  const dealt = { n: 0, e: 0 }
  const made = sankeyMade(doc, { rows, layer: doc.layers[0].id, drawing: doc.settings, newId: (prefix) => `${prefix}${++dealt[prefix]}`, at: { x: 0, z: 0 } })
  if (!made.ok || made.bands.length !== bands.length) return null
  const sankey = { ...made.sankey, style: SANKEY_PAGE_STYLE }
  const thickness = sankeyStyleOf(sankey.style).barThickness
  // The maker makes a bar for each number in the order in which the rows say them, which is the order of `stands`.
  const bars = made.bars.map((bar, at): NodeItem => {
    const { name, look, x, z, width, depth } = barAt(stands[at], thickness)
    return { ...bar, label: name, style: { ...bar.style, ...look }, position: { x, z }, size: { ...bar.size, width, depth } }
  })
  const laid = withSankeyParts(doc, { ...made, sankey, bars })
  const framed = withSankey(laid, { ...sankey, ...framesNamed(laid)(sankey.id) })
  const barsMade = stands.filter(({ end }) => 'at' in end).length
  return { doc: withSankeysSettled(undefined, framed), counts: { shapes: bars.length, connectors: made.bands.length }, barsMade }
}
