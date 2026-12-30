/**
 * THE ONE JUDGE OF PARTS THAT WERE SENT: what an operation brings in "parts", for a new shape (`addShape`) and
 * for a shape that gets a new figure (`updateShape`). What the parts form takes is `src/solid/parts.ts`'s to say;
 * this says what an operation does with it: the refusal, with EVERY thing that is wrong, what stands beside
 * parts and what does not, how the shape stands on its base afterwards, and the one sentence of what was built.
 * It stands beside `sentArtwork.ts`, the judge of a sent picture.
 */
import { becomeFigure } from '../model/become'
import { conceptById } from '../model/defaults'
import { markWritten } from '../model/formatMarks'
import type { NodeItem, Size3 } from '../model/types'
import { bodyParts } from '../solid/body'
import { FORM_1, readParts } from '../solid/parts'
import type { RoadOfAField, ShapeParts, SvgDoor } from '../solid/parts'
import { baseOf, fit, solidOf } from '../solid/solid'
import { BUILD_SPENT, builtWords, PARTS_MARK } from '../solid/words'
import type { OutOfSvg } from '../solid/words'
import { showBare } from './fields'
import type { Fields } from './fields'

/** What else an operation said of the shape. `concept` is the id of the one it names: it says what the figure is; the others are another body. */
export interface SentBeside {
  kind?: unknown
  concept?: string
  artSvg?: unknown
  image?: unknown
}

type SentParts = { ok: true; parts: ShapeParts } | { ok: false; refusal: string }

/** Letters of parts that are read and written again for one step of the work of a batch. */
const LETTERS_A_STEP = 4

const HOW = 'A part is { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", "at": [x, y, z], "size": [ … ], "colour": "#rrggbb" }; docs/api.md shows a whole figure.'

/** The word that an operation sends in place of a body, for a shape that keeps the one it has while it is given a concept. */
export const KEEP = 'keep'

/** The parts an operation was sent, as they came; undefined when it brought none. */
export function readSentParts(f: Fields): unknown {
  return f.peek('parts')
}

/**
 * Judges the parts an operation sent. Usable parts come back as the app keeps them; anything else is refused in
 * one answer that says EVERY thing that is wrong, each in a sentence that names its part. `shapes`: the shapes
 * an `updateShape` names, which must be one shape that has a body of its own already, or one that is sent its
 * concept with the parts. A plain list is taken as the parts of a figure with no name.
 * `svg`: the door for a part that is a picture (./svgPart.ts), which an operation has and a dropped file has not. The
 * figure draws on the steps of its batch, for the letters of its parts and for building it.
 * `road`: what to say of a field that a part does not have, from the operations' table of such fields.
 */
export function sentParts(value: unknown, beside: SentBeside = {}, shapes?: readonly Judged[], svg?: SvgDoor, road?: RoadOfAField): SentParts {
  const clash = (shapes && wrongShapes(shapes, beside.concept !== undefined)) ?? clashOf(beside)
  if (clash) return { ok: false, refusal: clash }
  const read = readParts(wholeFigure(value), svg, road)
  if (!read.ok) return { ok: false, refusal: `"parts" cannot be used: ${read.problems.join(' ')} ${HOW}` }
  if (svg) svg.work.left -= Math.ceil(read.text.length / LETTERS_A_STEP)
  const built = svg ? solidOf(read.parts, svg.work) : solidOf(read.parts)
  if (!built) return { ok: false, refusal: `"parts" cannot be used: ${BUILD_SPENT}` }
  if (!built.ok) return { ok: false, refusal: `"parts" cannot be used: ${built.problem}` }
  return { ok: true, parts: read.parts }
}

/** What the judge asks of a shape that an operation gives new parts. */
type Judged = Pick<NodeItem, 'id' | 'kind' | 'concept' | 'artSvg' | 'parts'>

/** A list of parts, sent as it is or as text, is a figure of which nothing but its parts is said. */
function wholeFigure(value: unknown): unknown {
  if (Array.isArray(value)) return { [markWritten('parts')]: FORM_1, parts: value }
  return typeof value === 'string' && value.trimStart().startsWith('[') ? `{${PARTS_MARK}:"${FORM_1}","parts":${value}}` : value
}

function wrongShapes(shapes: readonly Judged[], withConcept: boolean): string | null {
  if (shapes.length !== 1) return `"parts" belongs to one shape, and this operation names ${shapes.length}: change it one shape at a time.`
  const [shape] = shapes
  // A concept that has no body of its own is drawn by the shape theme: it gets one where the operation says again what it is.
  if (shape.concept !== undefined && shape.kind !== 'zone' && shape.artSvg === undefined && shape.parts === undefined) {
    if (withConcept) return null
    return `"parts" changes the figure of a shape of your own, and ${shape.id} is the concept "${shape.concept}", which the shape theme draws. To give it a body of its own and keep what it is, send "parts" and "concept" together.`
  }
  if (shape.kind === 'art') return null
  return `"parts" changes the figure of a shape of your own (kind "art"), and ${shape.id} is ${/^[aeiou]/.test(shape.kind) ? 'an' : 'a'} ${shape.kind}. For a new figure: addShape with "parts".`
}

/** Why a figure of parts cannot be this concept; null for one that it can be. */
export function noFigureOf(concept: string, field: 'parts' | 'artSvg' = 'parts'): string | null {
  if (conceptById(concept)?.kind !== 'zone') return null
  const body = field === 'parts' ? 'a figure of parts' : 'a picture of its own'
  return `"${concept}" is a zone, which holds shapes: ${body} is none. Leave "${field}" or "concept" out.`
}

/** Parts are a body of their own: a kind or a picture beside them says another, and is refused by name. A concept says what the figure is. */
function clashOf({ kind, concept, artSvg, image }: SentBeside): string | null {
  if (kind !== undefined && kind !== 'art') {
    return `"parts" makes a shape of your own that stands in 3D (kind "art"), so it cannot also be a ${String(kind)}: leave "kind" out.`
  }
  if (concept !== undefined) {
    const zone = noFigureOf(concept)
    if (zone) return zone
  }
  if (artSvg !== undefined) return 'A shape has "parts" (it stands in 3D) or "artSvg" (a flat drawing), not both: leave one out.'
  if (image !== undefined) return 'A shape has "parts" or an "image", not both: leave one out.'
  return null
}

/** Gives a shape new parts: they are its body now, and whatever picture it had is not drawn beside them. `docTheme`: the shape theme that drew a shape with no body of its own. */
export function takeParts(node: NodeItem, parts: ShapeParts, docTheme = ''): void {
  becomeFigure(docTheme, node, parts)
}

/** Whether a shape is a picture that lies flat, with no figure yet. */
export function liesFlat(node: NodeItem): boolean {
  return bodyParts(node) === null && (node.artSvg !== undefined || node.art !== undefined)
}

/**
 * Room for a figure to stand as wide as the picture before it lay, where nobody gave a size: a flat shape is
 * hardly higher than a sheet, and a figure fitted into that would be tiny. It gets no higher than the longest
 * side that the shape had.
 */
export function giveHeight(node: NodeItem): void {
  const { width, height, depth } = node.size
  const longest = Math.max(width, height, depth)
  node.size = { width, height: longest, depth: longest }
}

/**
 * Stands a figure on its base again after its parts or its size changed: the solid is fitted evenly into the
 * size the shape has now, and the shape keeps the base of that. Nothing for a shape that is no figure.
 */
export function standOnBase(node: NodeItem): void {
  const parts = bodyParts(node)
  const built = parts ? solidOf(parts) : null
  if (built?.ok) node.size = baseOf(built.solid, node.size)
}

/**
 * What was built, for the operation's answer: the size the shape keeps (its base), and one sentence that counts
 * the parts and the triangles, measures the figure as it stands and says how to look at it. Null for a shape
 * that is no figure. `svg`: what of the parts came out of a picture with this operation.
 */
export function builtParts(node: Pick<NodeItem, 'kind' | 'label' | 'size' | 'parts'>, svg?: OutOfSvg): { size: Size3; note: string } | null {
  const parts = bodyParts(node)
  const built = parts ? solidOf(parts) : null
  if (!parts || !built?.ok) return null
  const { solid } = built
  const scale = fit(solid, node.size)
  const fitted = { width: solid.width * scale, height: solid.height * scale, depth: solid.depth * scale, thinned: solid.thinned }
  // The sentence sets the name between quotation marks of its own: it is handed the label as a message says a text, without those marks.
  return { size: { ...node.size }, note: builtWords(showBare(node.label), parts.parts.length, solid.triangles, fitted, svg) }
}
