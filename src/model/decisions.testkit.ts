import { createDocument, createEdge, createNode } from './defaults'
import { aboutOpen } from './decisions'
import type { DecisionAbout, DecisionFields } from './decisions'
import { decisionsText } from './decisionsText'
import type { ArchDocument } from './types'

/** Three shapes (a "Gateway", b "Bedrock", c "Review") and a connector a to b ("calls"), for the decisions' tests. */
export function drawing(): ArchDocument {
  const doc = createDocument()
  const names = { a: 'Gateway', b: 'Bedrock', c: 'Review' }
  for (const [id, label] of Object.entries(names)) doc.nodes[id] = createNode({ layerId: doc.layers[0].id, id, label })
  doc.edges.ab = createEdge({ source: 'a', target: 'b', id: 'ab', label: 'calls' })
  return doc
}

/** An entry for a shape or a connector of the open diagram, as the dialog makes one. */
export function about(doc: ArchDocument, ref: { node: string } | { edge: string }): DecisionAbout {
  const entry = aboutOpen(doc, ref)
  if (!entry) throw new Error('no such item')
  return entry
}

/** What a person wrote of a decision, with a title and whatever else a test says. */
export const fields = (title: string, more: Partial<DecisionFields> = {}): DecisionFields => ({ title, state: 'decided', about: [], ...more })

/** Words that hold a quotation mark of their own and end in a backslash: as a title, a name or an option, a text says them in quotation marks. */
export const WITH_A_MARK = 'A "way" \\'

/** A line of Markdown as a renderer shows it, by Markdown's own rule for a backslash before a sign: the sign alone. */
const rendered = (line: string): string => line.replace(/\\([!-/:-@[-`{-~])/g, '$1')

/** How many quotation marks of a written line a reader of the file takes as marks: those behind an even run of backslashes, or behind none. */
const marksRead = (line: string): number => [...line.matchAll(/(\\*)"/g)].filter(([, run]) => run.length % 2 === 0).length

/**
 * A Markdown text as its FILE is written, held against Copy as text, for a decision D1 whose title, the name of the
 * one thing it is about and its one option are quoted: of the register's line, the head line under `heading`, the
 * About line and the option's line, how many quotation marks a reader of the file takes as marks in the line that a
 * renderer shows as the line of Copy as text. Undefined where the file has no line that is shown so.
 */
export function marksReadWhereQuoted(doc: ArchDocument, markdown: string, heading: string): Array<number | undefined> {
  const [, register, , head, about, , option] = decisionsText(doc, { whole: true })
  const written = markdown.split('\n')
  return [register, `${heading} ${head}`, about, option].map((said) => {
    const line = written.find((one) => rendered(one) === said)
    return line === undefined ? undefined : marksRead(line)
  })
}
