import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'

/** What the rows of the tests of this folder share: a drawing made of states, and what a text of a stranger may not keep. */

/** A drawing with one shape for each entry of the list, in that order ("Shape 1", "Shape 2"): with the state that the entry says, or with none. */
export function drawing(states: readonly (string | undefined)[]): ArchDocument {
  return applyOps(
    createDocument(),
    states.map((state, at) => ({ op: 'addShape', label: `Shape ${at + 1}`, ...(state !== undefined && { state }) })),
  ).doc
}

/** The id of the shape of this name. */
export const idOf = (doc: ArchDocument, label: string): ID => Object.values(doc.nodes).find((node) => node.label === label)!.id

/**
 * The drawing with these texts as the states of its first shapes, laid past the operations, which refuse a
 * state of more than one line or past its bound: a card says what it is handed.
 */
export function handed(doc: ArchDocument, texts: readonly string[]): ArchDocument {
  const shapes = Object.values(doc.nodes)
  return { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(texts.map((text, at) => [shapes[at].id, { ...shapes[at], state: text }])) } }
}

/** A text with a line break, a tab and a mark that turns the direction of a text in it, each by its number. */
export const HOSTILE = `in${String.fromCharCode(10)}review${String.fromCharCode(9)}${String.fromCodePoint(0x202e)}now`

/** True for a text of one line: no control character in it, and no mark that turns or fences the direction of a text. */
export function oneLineOnly(text: string): boolean {
  return [...text].every((letter) => {
    const code = letter.codePointAt(0)!
    return code >= 0x20 && !(code >= 0x202a && code <= 0x202e) && !(code >= 0x2066 && code <= 0x2069)
  })
}
