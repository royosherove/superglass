import { conceptById } from '../model/defaults'
import { isFrame } from './looks'
import { hasHead, piecesOf } from './pipePieces'
import type { Cell } from './read'
import type { Shape } from './shapes'
import { BOUNDARY, ENTITY, isGate, markOf, signOf, STEP } from './threat'

/** The sides of a mark at the most, twice those at which the library draws one: a table of a legend in one text is no mark. */
const MARK_AT_MOST = { width: 80, depth: 40 }

/** What makes its page a threat model: a sure sign. A dashed frame is none, whatever the colour of its line. */
const saysThreatModel = ({ concept }: Shape): boolean => signOf(concept) !== undefined

/** The page of these shapes is a threat model: it holds a sure sign. */
export const isThreatModel = (shapes: readonly Shape[]): boolean => shapes.some(saysThreatModel)

/** The id of the mark that a text which is drawn as a small box is, by its pair of colours: else empty. */
export const markIdOf = ({ kind, width, depth, cell: { style } }: Shape): string =>
  style.outline === 'text' && kind === 'box' && width <= MARK_AT_MOST.width && depth <= MARK_AT_MOST.depth ? markOf(style.fill, style.line) : ''

/**
 * The id of the shape of the pack that a shape of a page that is a threat model is read as: else empty. A frame is
 * a Trust boundary. A text that is drawn as a small box is the mark of its pair of colours. A shape whose style
 * names a soft sign is that shape where it is still drawn as its kind, which a box with rounded corners, a box
 * that became a zone and one that shows its words alone are not. `tree`: the page has a node of an attack tree, so
 * its plain rectangles are steps of an attack.
 */
function softSignOf(shape: Shape, tree: boolean): string {
  const { kind, cell: { style } } = shape
  if (isFrame(shape)) return BOUNDARY
  if (style.outline === 'text') return markIdOf(shape)
  if (style.bare || conceptById(style.soft || undefined)?.kind !== kind) return ''
  return style.soft === ENTITY && tree ? STEP : style.soft
}

/** What says a threat model whatever the stores of its page are: a sure sign, a process, or a frame, which is a Trust boundary. */
function saysMoreThanStores(shape: Shape): boolean {
  if (saysThreatModel(shape)) return true
  const soft = shape.cell.style.outline === 'text' ? '' : softSignOf(shape, false)
  return soft !== '' && soft !== ENTITY
}

/**
 * THE STORES THAT ARE THE PIPES OF A DRAWING. A stretch of pipe with its two ends off is drawn as the store of a
 * data flow drawing is, so a page of loose pieces (`piecesOf`) would be a threat model by its pipes alone. It is one
 * only where something else says so: a shape that is no piece and is a sure sign, a process or a frame, or a
 * connector that shows with a head and is tied to a piece, as a flow ends on its store. Where nothing does, the
 * pieces that were read as stores are answered, for the reader to draw each as its outline. `cells`: of the page,
 * its connectors among them, not yet made; `madeOf`: the shape that the cell of an id made. One walk of the shapes
 * and one of the cells: no shape is held against another.
 */
export function storesThatArePipes(shapes: readonly Shape[], cells: readonly Cell[], onShape: (cell: Cell) => boolean, madeOf: (id: string) => Shape | undefined): Shape[] {
  const pieces = piecesOf(shapes, onShape)
  if (!pieces || shapes.some((shape) => !pieces.has(shape) && saysMoreThanStores(shape))) return []
  const onPiece = (id: string): boolean => {
    const shape = madeOf(id)
    return shape !== undefined && pieces.has(shape)
  }
  if (cells.some((cell) => cell.edge && !cell.hidden && hasHead(cell) && (onPiece(cell.source) || onPiece(cell.target)))) return []
  return [...pieces].filter(saysThreatModel)
}

/**
 * THE PLAIN SHAPES OF A PAGE THAT IS A THREAT MODEL become the shapes of the pack Threat modelling that a person
 * drew them as. This is a guess, so it is bound to the page: on a page with no sure sign nothing is read so, and a
 * flowchart or a drawing of a cloud stays what it is, its dashed frames the dashed zones of `looks.ts`. One pass over the shapes of the page, after it is known which
 * boxes are zones.
 */
export function readAsThreatModel(shapes: readonly Shape[]): void {
  if (!isThreatModel(shapes)) return
  const tree = shapes.some(({ concept }) => isGate(concept))
  for (const shape of shapes) {
    const ours = shape.concept ? undefined : conceptById(softSignOf(shape, tree) || undefined)
    if (!ours) continue
    shape.kind = ours.kind
    shape.concept = ours.id
  }
}
