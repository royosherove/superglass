import { conceptById } from '../model/defaults'
import { isFrame } from './looks'
import type { Shape } from './shapes'
import { BOUNDARY, ENTITY, isGate, markOf, signOf, STEP } from './threat'

/** The sides of a mark at the most, twice those at which the library draws one: a table of a legend in one text is no mark. */
const MARK_AT_MOST = { width: 80, depth: 40 }

/** What makes its page a threat model: a sure sign. A dashed frame is none, whatever the colour of its line. */
const saysThreatModel = ({ concept }: Shape): boolean => signOf(concept) !== undefined

/**
 * The id of the shape of the pack that a shape of a page that is a threat model is read as: else empty. A frame is
 * a Trust boundary. A text that is drawn as a small box is the mark of its pair of colours. A shape whose style
 * names a soft sign is that shape where it is still drawn as its kind, which a box with rounded corners, a box
 * that became a zone and one that shows its words alone are not. `tree`: the page has a node of an attack tree, so
 * its plain rectangles are steps of an attack.
 */
function softSignOf(shape: Shape, tree: boolean): string {
  const { kind, width, depth, cell: { style } } = shape
  if (isFrame(shape)) return BOUNDARY
  if (style.outline === 'text') return kind === 'box' && width <= MARK_AT_MOST.width && depth <= MARK_AT_MOST.depth ? markOf(style.fill, style.line) : ''
  if (style.bare || conceptById(style.soft || undefined)?.kind !== kind) return ''
  return style.soft === ENTITY && tree ? STEP : style.soft
}

/**
 * THE PLAIN SHAPES OF A PAGE THAT IS A THREAT MODEL become the shapes of the pack Threat modelling that a person
 * drew them as. This is a guess, so it is bound to the page: on a page with no sure sign nothing is read so, and a
 * flowchart or a drawing of a cloud stays what it is, its dashed frames the dashed zones of `looks.ts`. One pass over the shapes of the page, after it is known which
 * boxes are zones.
 */
export function readAsThreatModel(shapes: readonly Shape[]): void {
  if (!shapes.some(saysThreatModel)) return
  const tree = shapes.some(({ concept }) => isGate(concept))
  for (const shape of shapes) {
    const ours = shape.concept ? undefined : conceptById(softSignOf(shape, tree) || undefined)
    if (!ours) continue
    shape.kind = ours.kind
    shape.concept = ours.id
  }
}
