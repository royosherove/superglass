import { conceptById, KINDS, runsLike } from '../model/defaults'
import { labelWords } from '../model/noteDocPlain'
import { nameKey } from '../model/shapeFilter'
import { kindName } from '../model/shapeWords'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'
import { otherDrawings } from './drawings'
import type { Where } from './drawings'
import { explainedOf } from './explained'
import type { Explained } from './explained'

/**
 * The items of a document that a person can find and go to, gathered ONCE a document: those of the open diagram
 * and, apart, those of its other drawings (./drawings.ts: the diagrams inside shapes, and from inside one the
 * drawings above and beside it); each with its name made comparable, with the words of what it is and with the
 * words of the explanation it shows. ./find.ts answers a typing from this at every key, so nothing here is done
 * at a key. Pure: the two things only the window's side knows are handed in (`Said`).
 */

/** A diagram as the finder reads it: its shapes, layers and connectors, with the explanations of its document. */
type Drawing = Pick<DiagramContent, 'layers' | 'nodes' | 'edges'> & Pick<ArchDocument, 'explanations'>

/** What the window's side says for the finder. */
export interface Said {
  /** The everyday words of a concept of the library ("db sql postgres" for a database), as one string; '' for none. */
  words: (concept: string) => string
  /** Shapes in the order a person reads their diagram. */
  order: (content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[]) => NodeItem[]
}

/** One way of saying what a shape is. */
export interface Kind {
  /** As a row says it after "also:". */
  said: string
  /** As it is compared: every word of it with a space before it, so that `' ' + typed` finds the START of a word alone. */
  starts: string
}

/** A name on one line, and as it is compared. */
interface Named {
  name: string
  key: string
}

export interface Item {
  id: ID
  /** The shape itself as it is drawn, for its picture. */
  node: NodeItem
  /** Its name on one line, as a row says it; '' for a shape with no text. */
  name: string
  /** The name as it is compared. */
  key: string
  /** The name the shape starts with, where the phase in hand draws it by another: it is found by that name too. */
  startsAs?: Named
  /** What it is called as a kind: the name of its concept, else of its outline. */
  what: string
  /** Every way of saying what it is, in the order a person means them: the nearest first. */
  kinds: readonly Kind[]
  /** Its layer's name; '' where the diagram has one layer (nothing to tell apart). */
  layer: string
  /** Its place, from 1, among the items whose rows would say the same words, in the order a person reads; and how many they are. */
  nth: number
  of: number
  /** For one of several such items: what the shape that leads into it is called; '' where it is the only one, or nothing leads into it. */
  after: string
  /** The words of the explanation it shows (./explained.ts); absent where it shows none. */
  explained?: Explained
  /** For an item of another drawing of the document: which, and the way there; absent for one of the open diagram. */
  where?: Where
}

export interface Index {
  /** In the order a person reads the diagram. */
  items: readonly Item[]
}

/** The items of a whole document: the open diagram's, and those of its other drawings. */
export interface DocumentIndex extends Index {
  /** Drawing by drawing, the nearest to the top drawing first, each in the order a person reads it. */
  elsewhere: readonly Item[]
}

const asKind = (said: string): Kind => ({ said, starts: ` ${nameKey(said).replace(/[^\p{L}\p{N}]+/gu, ' ')}` })

/**
 * The words of what a shape is, nearest first: its concept's name and AWS's short word for it ("S3"); for a
 * service of AWS the concept it runs like with that one's everyday words (DynamoDB is a "database" and a "db")
 * and AWS's category ("Storage"); the everyday words ("kafka"); the OUTLINE's name, read from the concept where
 * there is one (in a theme with pictures such a shape's own kind is "Artwork", a word nobody types); the family.
 */
function kindsOf(node: NodeItem, said: Said): Kind[] {
  const concept = conceptById(node.concept)
  const everyday = (id: string): string[] => said.words(id).split(/\s+/)
  const words = [kindName(node)]
  if (concept?.aws) {
    const like = conceptById(runsLike(concept.id))
    words.push(concept.aws.short ?? '', ...(like && like !== concept ? [like.name, ...everyday(like.id)] : []), concept.aws.category)
  }
  if (concept) words.push(...everyday(concept.id))
  words.push(KINDS[concept?.kind ?? node.kind].name, concept?.group ?? '')
  // Said once, as it is said first: "Lambda" is AWS's short word before it is an everyday word of a function.
  const kinds = new Map<string, Kind>()
  for (const word of words.filter(Boolean)) if (!kinds.has(nameKey(word))) kinds.set(nameKey(word), asKind(word))
  return [...kinds.values()]
}

/** The name of a shape: on one line, and as it is compared. */
function namedOf(node: NodeItem): Named {
  const name = labelWords(node).replace(/\s+/g, ' ').trim()
  return { name, key: nameKey(name) }
}

/** The name of the shape of the file, where the shape that is drawn for it has another. */
function startsAs(drawn: Named, node: NodeItem, ofFile: NodeItem | undefined): Named | undefined {
  if (!ofFile || ofFile === node) return undefined
  const named = namedOf(ofFile)
  return named.key === '' || named.key === drawn.key ? undefined : named
}

/**
 * The items of a document: the shapes of its open diagram and, each saying where it is, the shapes of its other
 * drawings.
 * @param doc the document as the stage has it: its top-level fields are the open diagram
 * @param drawn the document with the shapes of its open diagram as the phase in hand draws them; the document
 *   itself where no phase is in hand. The other drawings are read from `doc`: no phase holds them.
 */
export function indexItems(doc: ArchDocument, said: Said, drawn: ArchDocument = doc): DocumentIndex {
  const elsewhere = otherDrawings(doc, said.order).flatMap(({ where, content }) => itemsIn({ ...content, explanations: doc.explanations }, said).map((item): Item => ({ ...item, where })))
  return { items: itemsIn(drawn, said, doc.nodes), elsewhere }
}

/**
 * The items of one diagram: its shapes (a text, a sticky note and a zone are shapes).
 * @param ofFile the shapes as the file has them, where `content` is the diagram as a phase draws it
 */
function itemsIn(content: Drawing, said: Said, ofFile: Readonly<Record<ID, NodeItem>> = content.nodes): Item[] {
  const layers = new Map(content.layers.map((layer) => [layer.id, layer.name.trim()]))
  // Shapes of one concept and one outline are what they are in the same words: gathered once for all of them.
  const kinds = new Map<string, Kind[]>()
  const twins = new Map<string, Item[]>()
  const items = said.order(content, Object.keys(content.nodes)).map((node) => {
    const made = `${node.concept ?? ''}|${node.kind}`
    const named = namedOf(node)
    const before = startsAs(named, node, ofFile[node.id])
    const explained = explainedOf(node, content)
    const item: Item = {
      id: node.id,
      node,
      ...named,
      ...(before ? { startsAs: before } : {}),
      what: kindName(node),
      kinds: kinds.get(made) ?? kinds.set(made, kindsOf(node, said)).get(made)!,
      layer: content.layers.length > 1 ? (layers.get(node.layerId) ?? '') : '',
      nth: 1,
      of: 1,
      after: '',
      ...(explained ? { explained } : {}),
    }
    const same = `${item.key}|${item.what}|${item.layer}`
    const alike = twins.get(same)
    if (alike) alike.push(item)
    else twins.set(same, [item])
    return item
  })
  const several = [...twins.values()].filter((alike) => alike.length > 1)
  const leadsInto = firstInto(content, items, new Set(several.flat().map((item) => item.id)))
  for (const alike of several) {
    alike.forEach((item, at) => {
      item.nth = at + 1
      item.of = alike.length
      const from = leadsInto.get(item.id)
      item.after = from ? from.name || from.what : ''
    })
  }
  return items
}

/**
 * What leads into each of the shapes asked for: the first shape, in the order a person reads, that a connector
 * leads from to it. Asked for the few shapes whose rows would say the same words, in one pass over the connectors.
 * @param items the diagram's items, in the order a person reads
 */
function firstInto(content: Pick<DiagramContent, 'edges'>, items: readonly Item[], asked: ReadonlySet<ID>): Map<ID, Item> {
  const first = new Map<ID, Item>()
  if (asked.size === 0) return first
  const place = new Map(items.map((item, at) => [item.id, at]))
  for (const { source, target } of Object.values(content.edges)) {
    const from = place.get(source.nodeId)
    if (from === undefined || !asked.has(target.nodeId) || source.nodeId === target.nodeId) continue
    const held = first.get(target.nodeId)
    if (!held || from < place.get(held.id)!) first.set(target.nodeId, items[from])
  }
  return first
}
