import type { FindingCode } from '../../factory/advice'
import { explainItems } from '../../model/explanation'
import { createHomeLoop, HOME_LOOP_COLORS, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, Color } from '../../model/types'
import type { ContentBuilder, LinkSpec, Point, ShapeSpec } from '../builder'
import { intended } from '../factory/kit'

/**
 * What the examples of the tab "Loop engineering" share: who answers through a loop and in which colour, the
 * loops themselves, a line of text beside the drawing, and the one line that says where the idea came from.
 *
 * The builder has no call for a loop, so loops are laid on the document it built, by the keys its shapes were
 * drawn with. A loop's id is written from those keys and never made up, so that an example is the same document
 * at every load.
 */

/**
 * Who answers through a loop, from the fastest to the slowest: the coding agent's own session, CI, a reviewer
 * agent, a person, the main line (merge, deploy, production), and the loops of the factory itself. Each has one
 * of the colours a loop is given, in their order: one colour means one pace in every example of the tab.
 */
export const PACES = ['session', 'ci', 'review', 'person', 'main', 'factory'] as const

/** Who answers through a loop: one of `PACES`. */
export type Pace = (typeof PACES)[number]

/** The colour of the loops that are answered at this pace. */
export const paceColor = (pace: Pace): Color => HOME_LOOP_COLORS[PACES.indexOf(pace)]

/** A loop of an example: the keys of the shape it leaves and of the shape it comes back from, and who answers. */
export type Ring = readonly [home: string, end: string, pace: Pace]

function fail(doc: ArchDocument, message: string): never {
  throw new Error(`Sample "${doc.name}": ${message}`)
}

/**
 * Lays loops on a document the builder built, in place and in the order given, and returns that document. A
 * mistake is refused loudly, as the builder refuses its own: a key that names no shape, and a loop the model
 * does not allow (from a shape to itself, or a second one between the same two shapes).
 */
export function rings(doc: ArchDocument, loops: readonly Ring[]): ArchDocument {
  for (const [home, end, pace] of loops) {
    for (const key of [home, end]) if (!Object.hasOwn(doc.nodes, `n_${key}`)) fail(doc, `a loop names the unknown shape "n_${key}"`)
    const loop = createHomeLoop(doc, { id: `h_${home}_to_${end}`, home: `n_${home}`, end: `n_${end}`, color: paceColor(pace) }, doc)
    if (!loop) fail(doc, `there can be no loop from "${home}" to "${end}"`)
    putHomeLoop(doc, loop)
  }
  return doc
}

/**
 * A shape off the row of the change that would start work where it stands, by its kind or by its place before
 * the row: it starts none and takes no part in a run, which follows the connectors of the row. Any other shape
 * off the row keeps its part and says in its drawing's `Meant` that no connector is meant to reach it.
 */
export const OFF_THE_ROW: Pick<ShapeSpec, 'factory'> = { factory: { role: 'none' } }

/**
 * What a drawing means as drawn, by the key of the shape: the names of what Build would say there, as "That is
 * intended" stores them. A way out and back is a loop in these drawings and no connector: a step of the row that
 * can fail or send work back is meant to have no connector for it, and a shape at the far end of a loop is meant
 * to have none that reaches it; and the first step of a row is meant to start.
 */
export type Meant = Readonly<Record<string, readonly FindingCode[]>>

/** What the shape of that key stores of `meant`: nothing for a key it does not name. */
export const meantAt = (meant: Meant, key: string): Pick<ShapeSpec, 'factory'> | undefined => (Object.hasOwn(meant, key) ? { factory: intended(...meant[key]) } : undefined)

/**
 * One shape reads another, west to east: a dotted connector, and nothing travels along it. Reading sends nothing
 * back, so it is no loop.
 */
export const READS: LinkSpec = { from: 'e', to: 'w', style: { dash: 'dotted' }, flow: { enabled: false } }

/** A letter's width as a share of the size of its font, on average: enough room for a line of text to fit whole. */
const LETTER = 0.62

/** A line of text only says something: it starts no work and takes no part in a run. */

/**
 * One line of text beside a drawing, centred on `at`. Text is centred in its shape, so the shape is as wide as
 * its words need, in whole pairs of grid squares: its middle stays on the grid.
 */
export function textLine(d: ContentBuilder, layer: string, key: string, words: string, at: Point, fontSize: number): void {
  d.shape(layer, key, {
    kind: 'text',
    label: words,
    at,
    size: { width: 40 * Math.ceil((words.length * fontSize * LETTER) / 40), depth: 40 },
    style: { fontSize, bold: false },
  })
}

/** The key of the line of credit on a drawing. */
const CREDIT = 'credit'
/** Where the idea of these examples came from: the words before the address, and the address as a person reads it. */
const INSPIRED_BY = 'Inspired by the Uber deck: '
const DECK = 'eng.uber.com/slides/portcon/deck.html'

/** The line of credit at the foot of a drawing, smaller than the drawing's own words. */
export function credit(d: ContentBuilder, layer: string, at: Point): void {
  textLine(d, layer, CREDIT, `${INSPIRED_BY}${DECK}`, at, 24)
}

/** Lays the explanation of the line of credit on the built document: the same words, with the address as a link. */
export function creditSaid(doc: ArchDocument): ArchDocument {
  if (!Object.hasOwn(doc.nodes, `n_${CREDIT}`)) fail(doc, 'the line of credit is explained before it is drawn')
  explainItems(doc, doc, [`n_${CREDIT}`], [], {
    id: `x_${CREDIT}`,
    blocks: [{ block: 'text', runs: [{ text: INSPIRED_BY }, { text: DECK, link: `https://${DECK}` }, { text: '.' }] }],
  })
  return doc
}
