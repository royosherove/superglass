import { fileOfDiagram, isLinkedDiagramShape, LINKED_DIAGRAM_CONCEPT, linkAsKept, placeOfLink } from '../model/linkedDiagram'
import type { NodeItem } from '../model/types'
import { isFoundId, show, showSome } from './fields'
import type { Fail, Fields } from './fields'

/**
 * THE LINK OF A DIAGRAM SHAPE BY AN OPERATION: "linkedDiagram" of addShape and updateShape. It takes a diagram of
 * the workspace, by its id or by its file, and keeps it as the options of the shape do (../model/linkedDiagram). An
 * address of the web is a person's to type, and the answer says where an operation took one off. Nothing is opened, read or asked of the place that a link names.
 */

const FIELD = 'linkedDiagram'

/** Typed as an address of the web, with encryption or without. */
const WEB_ADDRESS = /^\s*https?:\/\//i

const IS_A_WEB_ADDRESS = `"${FIELD}" takes a diagram of the workspace, and this is a web address: a person types one in the options of the shape. Give the id of a diagram of the workspace, such as "payments".`

const CONCEPT = `"concept": "${LINKED_DIAGRAM_CONCEPT}"`

/** What an operation hands this file. `hasDiagram`: whether the workspace of the batch has a diagram of an id; absent where nobody knows. */
interface Hands {
  fail: Fail
  warn: (message: string) => void
  hasDiagram?: (id: string) => boolean
}

/** What an operation says of a link: the file as it is kept, null to take the link off, undefined where it says nothing. */
export type SentLink = string | null | undefined

/** Reads the field. Where the workspace is known and has no such diagram the answer says so, and the link is kept. */
export function readSentLink(c: Hands, f: Fields): SentLink {
  if (f.isNull(FIELD)) return null
  const sent = f.text(FIELD)
  if (sent === undefined) return undefined
  const place = placeOfLink(sent)
  if (WEB_ADDRESS.test(sent) || place.kind === 'address') return c.fail(IS_A_WEB_ADDRESS)
  if (place.kind === 'refused') return c.fail(place.why)
  // A name with no ending of a drawing is the id of one: the link keeps its file.
  const byId = place.id === undefined && isFoundId(place.file)
  const kept = byId ? fileOfDiagram(place.file) : linkAsKept(place)
  // What is left of `./https://host` once its first step is gone begins at a scheme: it is judged as it is kept.
  const again = placeOfLink(kept)
  if (again.kind === 'refused') return c.fail(again.why)
  const id = byId ? place.file : place.id
  if (c.hasDiagram && !(id !== undefined && isFoundId(id) && c.hasDiagram(id))) {
    c.warn(`The workspace has no diagram ${show(kept)}. The link is kept, and the shape says that it is not found until there is one.`)
  }
  return kept
}

/**
 * Lays what was sent on a shape as the operation leaves it, and answers whether an address of the web went with it.
 * `named`: the shape as a sentence names it, where it stood before.
 */
export function layLink(c: Pick<Hands, 'fail'>, node: NodeItem, link: SentLink, named?: string): boolean {
  if (link === undefined) return false
  const hadAddress = node.linkedDiagram !== undefined && placeOfLink(node.linkedDiagram).kind === 'address'
  if (link === null) {
    delete node.linkedDiagram
    return hadAddress
  }
  if (!isLinkedDiagramShape(node)) {
    const is = `"${FIELD}" is the link of a Diagram shape`
    c.fail(named === undefined ? `${is}: give ${CONCEPT} with it, or leave "${FIELD}" out.` : `${is}, and ${named} is none: name Diagram shapes alone, or send ${CONCEPT} with it. To have the diagram INSIDE the shape: insertDiagram.`)
  }
  node.linkedDiagram = link
  return hadAddress
}

/** Says of which shapes an operation took a link to a web address, which only a person can lay again. */
export function warnAddressesGone(c: Pick<Hands, 'warn'>, shapes: readonly NodeItem[]): void {
  if (shapes.length === 0) return
  const one = shapes.length === 1
  c.warn(`${showSome(shapes.map((node) => node.id))} linked to ${one ? 'a web address' : 'web addresses'} that a person laid, and ${one ? 'that link is' : 'those links are'} gone. No operation lays ${one ? 'it' : 'them'} again; one undo brings ${one ? 'it' : 'them'} back.`)
}
