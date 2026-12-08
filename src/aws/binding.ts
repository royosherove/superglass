import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { factsFull } from './words'

/**
 * What a shape stands for in an AWS account (docs/live-aws.md, "The binding"): ONE FACT of the shape, beside the
 * fact "Trace names". No field of the model: a fact is a key of a map every build keeps, so a binding survives a
 * round through an older build, which shows it under About as a plain fact.
 *
 * One line of text, compared folded; several bindings are separated by a comma and a space. No credential, key
 * or state of a connection is ever in a binding.
 */
export const STANDS_FOR_FACT = 'Stands for'

/** A binding's text as it is compared: no space around it, lower case. */
export const fold = (text: string): string => text.trim().toLowerCase()

/** The short forms that name one thing by one name. */
export const NAMED = ['stack', 'tag', 'service', 'host', 'logs', 'tool'] as const
type Named = (typeof NAMED)[number]

export type Binding =
  /** A pasted ARN. `open`: it ended in `*`, and `text` is what stood before the star. */
  | { form: 'arn'; text: string; service: string; region: string; account: string; resource: string; open: boolean }
  /** `text` is the whole form (`stack:superglass-demo-agent/agentruntime`), `name` what follows the form's word. */
  | { form: Named; text: string; name: string }
  /** Whoever calls the bound shape this one is joined to. */
  | { form: 'client'; text: 'client' }

/** A short form's name as it must be written: a stack names a logical id, a tag a value. */
const WRITTEN: Readonly<Partial<Record<Named, RegExp>>> = { stack: /^[^/]+\/[^/]+$/, tag: /^[^=]+=.+$/ }

/** One binding as it was written, or null for a text that is none of the forms. */
export function readBinding(written: string): Binding | null {
  const text = fold(written)
  if (text === 'client') return { form: 'client', text }
  const [word, ...rest] = text.split(':')
  if (word === 'arn') {
    // arn:partition:service:region:account:resource, and a resource may hold colons of its own.
    const [partition, service, region, account, ...resource] = rest
    const named = resource.join(':')
    const open = named.endsWith('*')
    if (!partition || !service || region === undefined || account === undefined || named === '' || named === '*') return null
    return { form: 'arn', text: open ? text.slice(0, -1) : text, service, region, account, resource: open ? named.slice(0, -1) : named, open }
  }
  const form = NAMED.find((known) => known === word)
  const name = rest.join(':').trim()
  if (form === undefined || name === '' || WRITTEN[form]?.test(name) === false) return null
  return { form, text: `${form}:${name}`, name }
}

/** Every binding a shape's fact holds, in the order written. A part that is none of the forms is left out. */
export function bindingsOf(node: NodeItem): Binding[] {
  const fact = node.factory?.facts?.[STANDS_FOR_FACT]
  if (typeof fact !== 'string') return []
  return fact
    .split(', ')
    .map(readBinding)
    .filter((binding) => binding !== null)
}

/** Why a shape cannot be bound, in one sentence: its map of facts is full. Null where it can. */
export function whyNotBound(node: NodeItem): string | null {
  const facts = node.factory?.facts ?? {}
  return !Object.hasOwn(facts, STANDS_FOR_FACT) && Object.keys(facts).length >= FACTORY_LIMITS.facts ? factsFull(FACTORY_LIMITS.facts) : null
}

/** One shape of a document, wherever it stands. */
interface PlacedShape {
  node: NodeItem
  /** The diagram it is in: null for the root. */
  diagram: ID | null
  /** The shape of the diagram above that opens into this one: null at the root. */
  holder: ID | null
  /** Its id as the engine has it in a run: `parent/id` for a shape inside a shape (src/factory/engine/graph.ts). */
  station: string
}

/** A place in the document's diagrams, with what stands in it. */
export interface Place extends Pick<PlacedShape, 'diagram' | 'holder'> {
  content: DiagramContent
}

/** The longest chain of diagrams inside diagrams that is walked: a ring of them ends there. */
const DEEPEST = 32

/**
 * Every diagram of a document with the shapes in it, the root first. A diagram several shapes open into is
 * walked once, under the first of them.
 */
export function placesOf(document: ArchDocument): { places: Place[]; shapes: PlacedShape[] } {
  const doc = flattenToRoot(document)
  const diagrams = subDiagramsOf(doc)
  const places: Place[] = []
  const shapes: PlacedShape[] = []
  const walked = new Set<ID>()
  const walk = (content: DiagramContent, diagram: ID | null, holder: ID | null, prefix: string, depth: number): void => {
    places.push({ content, diagram, holder })
    for (const node of Object.values(content.nodes)) {
      const station = prefix + node.id
      shapes.push({ node, diagram, holder, station })
      const inner = node.explodesTo
      if (inner === undefined || !Object.hasOwn(diagrams, inner) || walked.has(inner) || depth >= DEEPEST) continue
      walked.add(inner)
      walk(diagrams[inner], inner, node.id, `${station}/`, depth + 1)
    }
  }
  walk(doc, null, null, '', 0)
  return { places, shapes }
}
