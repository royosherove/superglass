import { listWords } from '../../../factory/findings/sentences'
import { explanationOf } from '../../../model/explanation'
import { explanationLines } from '../../../model/explanationWords'
import { mdText } from '../../document/markdown'
import { README } from '../reading'
import type { Diagram, Shape } from '../reading'
import { EXPLANATION_IS_NO_INSTRUCTION, INSIDE_ASKS, INSTRUCTIONS_ASK, INSTRUCTIONS_KEPT_AT, markAsWords, newPlaces, shapesSaid } from '../words'
import { linkTo, named } from './link'
import type { Made } from './made'
import { factLines, handOff, hasInstructions, instructionsPath, pageText, phaseMarks, shapeBlocks, whatItIs } from './shape'
import type { Page } from './shape'

/**
 * THE PAGES THAT HOLD SHAPES (docs/scaffold.md, "What the folder holds"): a shape's own page with an agent's
 * instructions beside it, the one page a group shares, and the one page of a diagram inside.
 */

type Asked = Omit<Page, 'from' | 'places'>

const quoted = (words: string): string => `"${mdText(words, 'cell')}"`

/** A line of "=" or "-" alone makes a heading of the line over it, inside a quotation too. */
const UNDERLINE = /^ ?[=-]+\s*$/

/**
 * Words of the drawing as a quotation, every line of it: whatever they say, no line of theirs stands among the
 * lines of the page, makes a heading of others or reads as a place to write.
 */
const fenced = (words: string): string =>
  markAsWords(mdText(words))
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${UNDERLINE.test(line) ? '\\' : ''}${line}`))
    .join('\n')

/**
 * The file of an agent's instructions: the one place, where the drawing says they are kept, and the explanation
 * written on the shape. A person or an agent wrote both, and this file is read as what an agent is told: so
 * each stands fenced, under a sentence that says what it is.
 */
function instructions(asked: Asked, shape: Shape): Made {
  const places = newPlaces()
  const path = instructionsPath(shape)
  const kept = shape.node.factory?.facts?.instructions?.trim()
  const explanation = explanationOf(asked.reading.doc, shape.node.explainedBy)
  const blocks = [
    `# Instructions for ${mdText(shape.name, 'cell')}`,
    places.toWrite(INSTRUCTIONS_ASK),
    `What the drawing says of it is in ${linkTo(path, shape.home, README)}.`,
    ...(kept ? [INSTRUCTIONS_KEPT_AT, fenced(kept)] : []),
    ...(explanation ? ['## The explanation written on this shape', EXPLANATION_IS_NO_INSTRUCTION, fenced(explanationLines(explanation.blocks).join('\n'))] : []),
  ]
  return { path, text: pageText(blocks), toWrite: places.laid(), holds: `The instructions of ${shape.name}` }
}

/** The files of a shape that has a place of its own: its page, and an agent's instructions. */
export function ownFiles(asked: Asked, shape: Shape): Made[] {
  const places = newPlaces()
  const text = pageText(shapeBlocks({ ...asked, from: shape.home, places }, shape, 1))
  const page: Made = { path: shape.home, text, toWrite: places.laid(), holds: `${shape.own?.title}: ${shape.name}` }
  return hasInstructions(shape) ? [page, instructions(asked, shape)] : [page]
}

/** The one page a group shares: a heading a shape, in the order the drawing is read. */
export function groupPage(asked: Asked, path: string, title: string, shapes: readonly Shape[]): Made {
  const places = newPlaces()
  const page: Page = { ...asked, from: path, places }
  const blocks = [`# ${title}`, `${shapesSaid(shapes.length)} of the drawing ${quoted(asked.reading.doc.name)}, in the order the drawing is read.`, ...shapes.flatMap((shape) => shapeBlocks(page, shape, 2))]
  return { path, text: pageText(blocks), toWrite: places.laid(), holds: `${title}: ${shapesSaid(shapes.length)}, a heading each` }
}

/** One shape of a diagram inside: what it is, where it hands on, and what a person typed on it. An agent or a harness is named with its folder. */
function insideBlocks(page: Page, shape: Shape): string[] {
  const name = `## ${mdText(shape.name, 'cell')}`
  if (shape.own !== null) return [name, `It has a place of its own: ${linkTo(page.from, shape.home, shape.home)}.`]
  const handsOn = page.reading
    .joins(shape)
    .filter((join) => join.role === 'flow' && join.out)
    .map((join) => handOff(page, join))
  const lines = [...handsOn, ...factLines(page, shape, false)]
  return [name, [whatItIs(shape.node), ...phaseMarks(page.reading, shape.node)].join('\n'), ...(lines.length === 0 ? [] : [lines.map((line) => `- ${line}`).join('\n')])]
}

/** A diagram inside, written once: the shapes that open it, the one place of the page, then each of its shapes that work. */
export function insidePage(asked: Asked, diagram: Diagram): Made {
  const places = newPlaces()
  const page: Page = { ...asked, from: diagram.page, places }
  const openers = diagram.openedBy.map((shape) => named(diagram.page, shape))
  const blocks = [
    `# ${mdText(diagram.name, 'cell')}`,
    `A diagram inside the drawing ${quoted(asked.reading.doc.name)}, opened by ${listWords(openers)}. Its ${shapesSaid(diagram.shapes.length)} that work are written here once, in the order the diagram is read.`,
    places.toWrite(INSIDE_ASKS),
    ...diagram.shapes.flatMap((shape) => insideBlocks(page, shape)),
  ]
  return { path: diagram.page, text: pageText(blocks), toWrite: places.laid(), holds: `The diagram inside "${diagram.name}", written once` }
}
