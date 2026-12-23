import { groupsOf } from '../model/group'
import type { DiagramContent, ID } from '../model/types'

/**
 * STRIDE, the six kinds of threat: the one table of them, and how a drawing says which kinds are meant. Pure.
 *
 * - A kind is said by a shape, the STRIDE mark, whose label is the kind or the kinds: no field of the file says one.
 * - Where the mark stands is what it means. In the group of a shape, its kinds are named of that shape. With an
 *   Incident in the group, the kinds are the Incident's and have a response. In no group it says nothing.
 * - Nothing is worked out: a kind is read only where a person or an agent laid a mark and typed it.
 */

/** One kind of threat. */
export interface StrideKind {
  /** The letter of the kind in the word, a capital. */
  letter: string
  name: string
  /** What the kind means, as one everyday sentence that follows the name and a colon. */
  means: string
}

/** The six kinds, in the order of the word. */
export const STRIDE: readonly StrideKind[] = [
  { letter: 'S', name: 'Spoofing', means: 'someone pretends to be someone or something else.' },
  { letter: 'T', name: 'Tampering', means: 'something is changed that should not be.' },
  { letter: 'R', name: 'Repudiation', means: 'nobody can prove who did it.' },
  { letter: 'I', name: 'Information disclosure', means: 'someone reads what they should not.' },
  { letter: 'D', name: 'Denial of service', means: 'the service is kept from the people it is for.' },
  { letter: 'E', name: 'Elevation of privilege', means: 'someone gets rights they were never given.' },
]

/** The kind of the STRIDE mark: its label says the kinds of threat of the group it stands in. */
export const STRIDE_MARK = 'threat-stride'

/** The kind of the shape that says what went wrong: the kinds of a mark in its group have a response. */
export const INCIDENT = 'incident-case'

/** The most letters of a label that names a kind: a longer label names none. */
export const LABEL_LETTERS_MOST = 200

const BY_LETTER = new Map(STRIDE.map((kind) => [kind.letter.toLowerCase(), kind]))
const BY_NAME = new Map(STRIDE.map((kind) => [kind.name.toLowerCase(), kind]))

/** The kinds that one part of a label says: one name of the six, or single letters of the six with blanks between. Undefined where it says neither. */
function kindsOfPart(part: string): readonly StrideKind[] | undefined {
  const words = part.toLowerCase().split(/\s+/).filter((word) => word !== '')
  const named = BY_NAME.get(words.join(' '))
  if (named !== undefined) return [named]
  if (words.length === 0) return undefined
  const lettered = words.map((word) => BY_LETTER.get(word))
  return lettered.every((kind) => kind !== undefined) ? lettered : undefined
}

/** The six among which `said` are, in the order of the word. */
const inTheOrderOfTheWord = (said: ReadonlySet<StrideKind>): StrideKind[] => STRIDE.filter((kind) => said.has(kind))

/**
 * The kinds that a label says, each once, in the order of the word. The label is split at commas, and every part
 * must be a name or single letters of the six, capitals or not: a label with any other part says no kind. A label
 * of more than `LABEL_LETTERS_MOST` letters is not read and says no kind.
 */
export function kindsOfLabel(label: string): readonly StrideKind[] {
  if (label.length > LABEL_LETTERS_MOST) return []
  const said = new Set<StrideKind>()
  for (const part of label.split(',')) {
    const kinds = kindsOfPart(part)
    if (kinds === undefined) return []
    for (const kind of kinds) said.add(kind)
  }
  return inTheOrderOfTheWord(said)
}

/** The kinds that the marks of one group say of one shape of it. */
export interface KindsSaid {
  /** The shape spoken of: never a STRIDE mark. */
  shape: ID
  /** One kind or more, each once, in the order of the word. */
  kinds: readonly StrideKind[]
  /** True for an Incident: its kinds have a response. False: the kinds are named of the shape. */
  response: boolean
}

/**
 * Which kinds are said of which shapes of a diagram, in the order of the diagram. The marks of a group speak
 * together: of its Incidents alone where it has one, else of every shape of the group that is no STRIDE mark.
 * A mark in no group, and a mark whose label says no kind, says nothing.
 */
export function kindsSaid(content: Pick<DiagramContent, 'nodes'>): KindsSaid[] {
  const said = new Map<ID, KindsSaid>()
  const isA = (concept: string) => (id: ID) => content.nodes[id].concept === concept
  for (const group of groupsOf(content)) {
    const marks = new Set(group.filter(isA(STRIDE_MARK)))
    const kinds = inTheOrderOfTheWord(new Set([...marks].flatMap((id) => kindsOfLabel(content.nodes[id].label))))
    if (kinds.length === 0) continue
    const incidents = group.filter(isA(INCIDENT))
    const response = incidents.length > 0
    for (const shape of response ? incidents : group.filter((id) => !marks.has(id))) said.set(shape, { shape, kinds, response })
  }
  return Object.keys(content.nodes).flatMap((id) => said.get(id) ?? [])
}
