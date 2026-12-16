import { factoryDoc } from '../factory/engine/testkit'
import type { ShapeSpec } from '../factory/engine/testkit'
import { contentOf, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramFrame } from '../model/types'

/** The shapes of the page, and those of the one diagram that its shapes open. */
const PAGE = 301
const INSIDE = 333

/**
 * A drawing that is too large to run by one shape: a page of 301 shapes of which `opening` open one diagram of
 * 333 shapes. With 300 it comes to 100,201 shapes and connectors, which a run does not take; with 299 it comes
 * to 99,868 and runs. `label` is what the first shape that opens the diagram is called.
 */
export function tooLarge(opening = 300, label = 'Holder'): ArchDocument {
  const page: ShapeSpec[] = Array.from({ length: PAGE - 1 }, (_, at) => ({ id: `door${at}`, ...(at < opening ? { inside: 'in' } : {}), ...(at === 0 ? { label } : {}) }))
  const inside: ShapeSpec[] = Array.from({ length: INSIDE }, (_, at) => ({ id: `in${at}` }))
  return factoryDoc([...page, { id: 'beside' }], [], { in: { shapes: inside, connectors: [] } })
}

/** The sentence of that drawing with 300 shapes opening the diagram, to the letter, with `name` for what its first shape is called. */
export const tooLargeSentence = (name = 'Holder'): string =>
  `This drawing is too large to run: the diagram inside ${name} is opened from 300 shapes, which makes 100,201 shapes and connectors, and a run takes 100,000 at the most. Open it from fewer shapes, or make it smaller.`

/** That drawing with the diagram inside its first shape open, as the document store opens it. */
export function insideFirst(doc: ArchDocument): ArchDocument {
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: null, viaNodeId: 'door0' }
  return { ...doc, ...contentOf(subDiagramsOf(doc).in), openDiagramId: 'in', trail: [frame] }
}

/**
 * A name that reads as words of the app ("This drawing is too large to run: is opened from 1 shape, ") and goes
 * on for 10,000 letters, with what a sentence says of it: its first 48 letters and the mark of a cut.
 */
const WORDS_OF_THE_APP = [84, 104, 105, 115, 32, 100, 114, 97, 119, 105, 110, 103, 32, 105, 115, 32, 116, 111, 111, 32, 108, 97, 114, 103, 101, 32, 116, 111, 32, 114, 117, 110, 58, 32, 105, 115, 32, 111, 112, 101, 110, 101, 100, 32, 102, 114, 111, 109, 32, 49, 32, 115, 104, 97, 112, 101, 44, 32]
export const LONG_NAME = `${String.fromCodePoint(...WORDS_OF_THE_APP)}${'n'.repeat(10_000)}`
export const LONG_NAME_SAID = `${LONG_NAME.slice(0, 48)}${String.fromCodePoint(0x2026)}`
