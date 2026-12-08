import { isRefused } from '../../patterns/answers'
import { readReference } from '../../patterns/reference'
import { REFERENCES } from '../../patterns/registry'
import type { Reference } from '../../patterns/types'
import { browserKey, readItem } from '../../store/browserMemory'
import { KEEPING_UNREAD, refusedSays } from './words'

/**
 * The reference factories the gallery shows: the ones the app ships (`REFERENCES`) and the ones THIS BROWSER
 * keeps (its local storage), each of the browser's read as untrusted by the model's one reader. Nothing here
 * writes a reference, and no industry and no size is named here: they are read from the references.
 */

export const REFERENCES_KEY = browserKey('references.v1')

/** A reference with where it comes from: the app, or this browser's keeping. */
export interface Listed {
  reference: Reference
  from: 'shipped' | 'browser'
}

export interface ReferenceList {
  listed: readonly Listed[]
  /** Why a kept reference is not shown, a sentence each: its name, when it has one, then the reader's words. */
  refused: readonly string[]
}

/** The name an entry gives itself, whatever else it is. */
function nameOf(entry: unknown): string | null {
  const name = typeof entry === 'object' && entry !== null && 'name' in entry ? entry.name : null
  return typeof name === 'string' && name.trim() !== '' ? name : null
}

/** The references kept as text: a list, each entry a reference as its file writes it. A text that is no list says so. */
export function readKeptReferences(text: string | null): ReferenceList {
  let entries: unknown
  try {
    entries = text === null ? [] : JSON.parse(text)
  } catch {
    entries = null
  }
  if (!Array.isArray(entries)) return { listed: [], refused: [KEEPING_UNREAD] }
  const read = entries.map((entry: unknown) => ({ name: nameOf(entry), one: readReference(JSON.stringify(entry)) }))
  return {
    listed: read.flatMap(({ one }) => (isRefused(one) ? [] : [{ reference: one, from: 'browser' as const }])),
    refused: read.flatMap(({ name, one }) => (isRefused(one) ? [refusedSays(name, one.refused)] : [])),
  }
}

/** Every reference there is to show, the shipped ones first. */
export function listReferences(): ReferenceList {
  const kept = readKeptReferences(readItem(REFERENCES_KEY))
  return { listed: [...REFERENCES.map((reference) => ({ reference, from: 'shipped' as const })), ...kept.listed], refused: kept.refused }
}

/** The values of one field over the references, each once, in the order they first stand. */
function eachOnce(listed: readonly Listed[], field: 'industry' | 'size'): string[] {
  return [...new Set(listed.map((one) => one.reference[field]))]
}

/** What the two rows of chips offer: the industries and the sizes of the references themselves. */
export function chipsOf(listed: readonly Listed[]): { industries: string[]; sizes: string[] } {
  return { industries: eachOnce(listed, 'industry'), sizes: eachOnce(listed, 'size') }
}

/** The chips that are pressed: null for a row with none pressed, which narrows nothing. */
export interface Narrowed {
  industry: string | null
  size: string | null
}

/** The references the pressed chips leave, under their industries: the headings keep the order they have with no chip pressed. */
export function underIndustries(listed: readonly Listed[], narrowed: Narrowed): Array<{ industry: string; listed: Listed[] }> {
  const left = listed.filter(({ reference }) => (narrowed.industry ?? reference.industry) === reference.industry && (narrowed.size ?? reference.size) === reference.size)
  return eachOnce(listed, 'industry')
    .map((industry) => ({ industry, listed: left.filter((one) => one.reference.industry === industry) }))
    .filter((one) => one.listed.length > 0)
}
