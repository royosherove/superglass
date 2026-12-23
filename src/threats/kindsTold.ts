import { quoted } from '../api/labelSaid'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { groupsOf } from '../model/group'
import type { ArchDocument, NodeItem } from '../model/types'
import { kindsOfLabel, kindsSaid, STRIDE, STRIDE_MARK } from './stride'
import type { StrideKind } from './stride'
import { counted, listed, listedBy, named } from './text'

/**
 * What the reader of threats says of the STRIDE kinds, as plain lines: only where a STRIDE mark stands, and only
 * what the marks say. Pure.
 *
 * - One document is read together: the main diagram and the diagrams inside its shapes.
 * - A kind has a response where a mark of that kind is grouped with an Incident anywhere in the document. That
 *   is by kind alone, and one line says so.
 * - Nothing is worked out and nothing is asked for: no line says which kinds a drawing does not name.
 * - A name of a shape and a label of a mark are the drawing's words: in quotes, cut, on one line.
 */

/** The most letters of the lines together, their line ends counted. */
export const KINDS_LETTERS_MOST = 6_000

/** How many shapes of a kind, and how many marks, one line names: the first of these with which the lines hold their letters. With none, a line gives the count alone. */
const NAMES_MOST = [6, 3, 1, 0] as const

const HEADING = 'Kinds of threat that STRIDE marks name'

const COARSE = 'A kind has a response where a mark of that kind is grouped with an Incident in this document: by kind alone, not threat by threat.'

type Shape = Pick<NodeItem, 'id' | 'label'>

/** What the marks of one document say, each list in the order of the document. */
interface MarksRead {
  /** The shapes at which each kind is named. */
  named: Map<StrideKind, Shape[]>
  /** The Incidents whose marks give each kind a response. */
  response: Map<StrideKind, Shape[]>
  /** The marks that stand in no group with another shape: alone, or grouped with marks only. */
  apart: Shape[]
  /** The marks whose label names no kind. */
  unread: Shape[]
}

function marksRead(doc: ArchDocument): MarksRead {
  const flat = flattenToRoot(doc)
  const read: MarksRead = { named: new Map(), response: new Map(), apart: [], unread: [] }
  for (const content of [flat, ...Object.values(subDiagramsOf(flat))]) {
    const isMark = (id: string): boolean => content.nodes[id].concept === STRIDE_MARK
    const marks = Object.keys(content.nodes).filter(isMark).map((id) => content.nodes[id])
    if (marks.length === 0) continue
    for (const { shape, kinds, response } of kindsSaid(content)) {
      const shapesOf = response ? read.response : read.named
      for (const kind of kinds) {
        const shapes = shapesOf.get(kind) ?? []
        shapes.push(content.nodes[shape])
        shapesOf.set(kind, shapes)
      }
    }
    const withAnotherShape = new Set(groupsOf(content).filter((group) => !group.every(isMark)).flat())
    for (const mark of marks) {
      if (!withAnotherShape.has(mark.id)) read.apart.push(mark)
      if (kindsOfLabel(mark.label).length === 0) read.unread.push(mark)
    }
  }
  return read
}

/** The lines with `most` names in each list of names, and a count of the rest. */
function linesWith({ named: namedAt, response, apart, unread }: MarksRead, most: number): string[] {
  const shapes = (list: readonly Shape[]): string => (most === 0 ? counted(list.length, 'shape', 'shapes') : listedBy(list, ({ label, id }) => named(label, id), most))
  const labels = (marks: readonly Shape[]): string => (most === 0 ? '.' : `: ${listedBy(marks, ({ label }) => quoted(label), most)}.`)
  const kinds = STRIDE.flatMap((kind) => {
    const said = [
      { words: 'named at', list: namedAt.get(kind) },
      { words: 'has a response at', list: response.get(kind) },
    ].flatMap(({ words, list }) => (list === undefined ? [] : [`${words} ${shapes(list)}`]))
    return said.length === 0 ? [] : [`- ${kind.name}: ${said.join('; ')}.`]
  })
  const bare = STRIDE.filter((kind) => namedAt.has(kind) && !response.has(kind)).map(({ name }) => name)
  return [
    ...(kinds.length === 0 ? [] : [HEADING, ...kinds, ...(bare.length === 0 ? [] : [`Named with no response in this document: ${listed(bare, STRIDE.length)}.`]), COARSE]),
    ...(apart.length === 0 ? [] : [`${counted(apart.length, 'STRIDE mark stands', 'STRIDE marks stand')} in no group with another shape and ${apart.length === 1 ? 'says' : 'say'} nothing${labels(apart)}`]),
    ...(unread.length === 0 ? [] : [`${counted(unread.length, 'STRIDE mark has', 'STRIDE marks have')} a label that names no kind${labels(unread)}`]),
  ]
}

/**
 * The lines about the kinds of one document, `KINDS_LETTERS_MOST` letters at the most; none where no STRIDE
 * mark stands. Where the names are long, fewer of them are said: every count stands.
 */
export function kindsLines(doc: ArchDocument): string[] {
  const read = marksRead(doc)
  const fits = (most: number): boolean => linesWith(read, most).join('\n').length <= KINDS_LETTERS_MOST
  return linesWith(read, NAMES_MOST.find(fits) ?? 0)
}
