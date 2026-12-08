import { explanationOf, wordsOf } from '../model/explanation'
import type { ArchDocument, NodeItem } from '../model/types'
import type { Run } from './find'

/**
 * A shape's explanation, for the finder: its words as ./items.ts holds them, and the run of them that a row
 * says round a typed word ./find.ts found there. Its headings, its text and its list items are read; what a
 * picture says it shows is not.
 */

/** The words of the explanation a shape shows. */
export interface Explained {
  /** On one line, as they were written. */
  said: string
  /** As they are compared: lower case. */
  key: string
}

/** The words of the explanation a shape shows; undefined where it shows none, or one with no words. */
export function explainedOf(node: NodeItem, doc: Pick<ArchDocument, 'explanations'>): Explained | undefined {
  const blocks = explanationOf(doc, node.explainedBy)?.blocks.filter((block) => block.block !== 'picture')
  const said = blocks ? wordsOf(blocks).replace(/\s+/g, ' ').trim() : ''
  return said === '' ? undefined : { said, key: said.toLowerCase() }
}

/** How many letters of an explanation a row says at the most, and how many of them before the typed word. */
const RUN_OF_WORDS = 32
const BEFORE = 10

/** A run of an explanation's words as a row says it, with the typed part of it. */
export interface RunOfWords {
  said: string
  runs: readonly Run[]
}

/** Where the run begins: at the first word that begins `BEFORE` letters before the typed word or nearer, else at the typed word. */
function beginning(said: string, typedAt: number): number {
  const from = typedAt - BEFORE
  if (from <= 0) return 0
  const word = said.indexOf(' ', from - 1) + 1
  return word > 0 && word <= typedAt ? word : typedAt
}

/** Where the run ends: with the last word that ends within `RUN_OF_WORDS` letters, and never before the typed word does. */
function ending(said: string, from: number, typedEnd: number): number {
  const to = from + RUN_OF_WORDS
  return to >= said.length ? said.length : Math.max(said.lastIndexOf(' ', to), typedEnd)
}

/**
 * The run of words round a typed word of an explanation: whole words, with "…" on a side where the explanation
 * goes on. An explanation whose lower case has another count of letters (a few scripts) is said from its
 * beginning, and no part of it is marked.
 * @param at where the typed word begins in the explanation as it is compared
 * @param length how many letters were typed of it
 */
export function runRound({ said, key }: Explained, at: number, length: number): RunOfWords {
  const counted = key.length === said.length
  const typedAt = counted ? at : 0
  const from = beginning(said, typedAt)
  const to = ending(said, from, counted ? at + length : 0)
  const lead = from > 0 ? '…' : ''
  const typed = lead.length + typedAt - from
  return { said: `${lead}${said.slice(from, to)}${to < said.length ? '…' : ''}`, runs: counted ? [[typed, typed + length]] : [] }
}
