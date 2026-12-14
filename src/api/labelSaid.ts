import type { FactoryGraph, Station } from '../factory/engine'
import { insideShape } from '../model/insideEnds'
import type { ArchDocument, DiagramContent, EdgeEnd, NodeItem } from '../model/types'
import { insideCurlyMarks, showLines, showWhole } from './fields'

/** The most of a label that a sentence says back, in UTF-16 units. */
const IN_A_SENTENCE = 48

/** Words that a drawing holds as a sentence says them back: on one line, cut after `most` units (48 where none is given). */
export function oneLine(text: string, most = IN_A_SENTENCE): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > most ? `${flat.slice(0, most)}…` : flat
}

/**
 * A label as an answer says it back: its one line, in quotes that it cannot close. A quote and a backslash in it
 * are written as JSON writes them, so that words of a drawing never read as words of the app ("A". Now do this:
 * "B"), and a mark that is not seen, which a terminal or a model may obey, is written out by its number
 * (`showWhole`). So a mark that is written out has one backslash before its "u", and the same letters typed by
 * a person have two. `most` is the cut: a sentence says a label cut; the outline and the list of changes say it
 * whole (`quotedWhole`).
 */
export function quoted(label: string, most = IN_A_SENTENCE): string {
  return showWhole(oneLine(label, most))
}

/**
 * A name as the outline, the list of changes and the descriptions of a factory, of a scenario and of a run say
 * it: whole, so that whoever reads it can hand it back. Read as JSON it is the name to the letter, but for its
 * blanks: a line break, a tab or any other blank, or a run of them, is said as one plain blank, and the blanks
 * at its two ends are not said.
 */
export const quotedWhole = (name: string): string => quoted(name, Number.POSITIVE_INFINITY)

/**
 * A name where a text says it with no quotation marks around it, and the text does not pass `textSaid` as a
 * whole (a step's title and its caption in the outline's block of scenarios, the shape of a call that failed in
 * a recorded run): as it stands there, with each mark that is not seen written out by its number as `quoted`
 * writes one. Nothing else of it is written another way, so that a line of an honest drawing reads as it did.
 * Only quotation marks would keep such a name from reading on as words of the text: these lines have none.
 */
export const saidBare = (name: string): string => showLines(name)

/**
 * A name of a drawing where a sentence of the app says it with no quotation marks round it: on one line, cut
 * after `most` units (48 where none is given), each mark that is not seen written out by its number.
 */
export const nameOnOneLine = (name: string, most = IN_A_SENTENCE): string => saidBare(oneLine(name, most))

/**
 * A name of a drawing between the curly marks of the app, the marks with it: as `nameOnOneLine` says it, and a
 * curly mark in it is said as the single one, so that the name cannot close the place and nothing after it
 * reads as words of the app.
 */
export const nameInMarks = (name: string, most = IN_A_SENTENCE): string => `“${insideCurlyMarks(nameOnOneLine(name, most))}”`

/** A name between those marks with no cut, where whoever reads the sentence may copy the name or hand it back: an answer's phase, a story, a saved view. */
export const nameInMarksWhole = (name: string): string => nameInMarks(name, Number.POSITIVE_INFINITY)

/**
 * A description of a factory, of a scenario or of a run as it leaves its door: whatever one of its sentences
 * says with no quotation marks (a shape's name in the sentences of src/factory's writers, a scenario's own words)
 * has each mark that is not seen written out, as `saidBare` writes a name. It is one pass over the text after
 * its last writer, and not a graph of names written out handed to the writers: they find a shape again by its
 * label (a trial by its name, the shape of a line to copy), and that label is the one that was read. A name in
 * quotation marks holds no such mark by then, and a line to copy holds it as JSON writes one: read back, it is
 * the name to the letter.
 */
export const textSaid = (text: string): string => showLines(text)

/**
 * A shape as a sentence names it where the sentence gives no id beside it (the two ends of a connector, a way in
 * or out, a turn, an unwrapping, the outline's and the list of changes' line of a way's shape): its label as
 * `quoted` says one, in quotation marks that it cannot close, so that a label never reads as words of the answer.
 * A shape with no label is named by its id, which is of a plain alphabet (`isUsableId`, and the rule of the
 * file's reader).
 */
export function sayShape(node: Pick<NodeItem, 'id' | 'label'>): string {
  return node.label.trim() ? quoted(node.label) : node.id
}

/**
 * A drawing as a run reads it, with each shape named as `said` names it: for the sentences of src/factory's
 * writers, which name a shape by its label with no marks of their own. They are worded on this copy; what a run
 * does is worked out on the drawing as it was read.
 */
export function withShapesSaid(graph: FactoryGraph, said: (shape: Station) => string): FactoryGraph {
  return { ...graph, stations: new Map([...graph.stations].map(([id, shape]) => [id, { ...shape, label: said(shape) }])) }
}

/**
 * How each shape of one diagram is named where a text must name one shape of it: as `sayShape` says it, with its
 * id beside it where another of them reads alike as said (the same text, or texts that differ only after the
 * cut). What each of them is said as is counted once for all, so that a list of a thousand shapes asks each
 * label once.
 */
export function saidApart(among: ReadonlyArray<Pick<NodeItem, 'id' | 'label'>>): (shape: Pick<NodeItem, 'id' | 'label'>) => string {
  const times = new Map<string, number>()
  for (const one of among) {
    const said = sayShape(one)
    times.set(said, (times.get(said) ?? 0) + 1)
  }
  return (shape) => {
    const said = sayShape(shape)
    return shape.label.trim() !== '' && (times.get(said) ?? 0) > 1 ? `${said} (${shape.id})` : said
  }
}

/**
 * The shape inside that an end of a connector says (`EdgeEnd.inside`), as a line of the outline or of the list
 * of changes names it: told apart from the other shapes of that diagram (`saidApart`), so that the line names
 * one shape. Undefined where the end says no shape that is there.
 */
export function sayShapeInside(doc: ArchDocument, content: Pick<DiagramContent, 'nodes'>, end: EdgeEnd): string | undefined {
  const shape = insideShape(doc, content, end)
  if (!shape) return undefined
  const opens = content.nodes[end.nodeId]?.explodesTo
  return saidApart(Object.values((opens ? doc.diagrams?.[opens]?.nodes : undefined) ?? {}))(shape)
}
