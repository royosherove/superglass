import { standsAsPut } from '../../lanes'
import type { Places } from '../../lanes'
import type { ArchDocument, StationId } from '../../model/types'
import { browserKey, readItem, writeItem } from '../../persistence/storage'

/**
 * Where the places from before the lanes are kept: in the browser's storage on this computer, by the
 * document's id and the open diagram, never in a file. They outlive a reload, a switch of tabs and the night.
 * The drawings arranged last are kept, `KEPT_MOST` of them. Where the browser refuses the write, the page
 * holds them until it is closed. This file alone reads and writes the key.
 */

export const LANES_KEY = browserKey('lanes.v1')
export const KEPT_MOST = 20

interface Kept {
  /** The document and the diagram of it (`memoryId`). */
  id: string
  places: Places
}

/** What the page holds since the browser refused a write: it wins over what the browser has. */
let onPage: Kept[] | null = null
/** The last text read from the browser with what it says: the list is asked at every look at a command. */
let read: { text: string | null; list: Kept[] } = { text: null, list: [] }

/** The open diagram of a document, as the memory names it: `scope` is '' for the main diagram. */
export function memoryId(doc: ArchDocument, scope: StationId): string {
  return `${doc.id}/${scope}`
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function isKept(value: unknown): value is Kept {
  return isRecord(value) && typeof value.id === 'string' && isRecord(value.places) && isRecord(value.places.shapes) && isRecord(value.places.connectors)
}

function listFrom(text: string | null): Kept[] {
  if (text === null) return []
  try {
    const parsed: unknown = JSON.parse(text)
    return Array.isArray(parsed) ? parsed.filter(isKept) : []
  } catch {
    return []
  }
}

function kept(): Kept[] {
  if (onPage) return onPage
  const text = readItem(LANES_KEY)
  if (text !== read.text) read = { text, list: listFrom(text) }
  return read.list
}

/** The places kept for a diagram, or null when none are. */
export function placesFor(id: string): Places | null {
  return kept().find((one) => one.id === id)?.places ?? null
}

/**
 * The places of a press made in this browser, while the open diagram still stands as that press left it; null
 * otherwise. The ONE answer to "was this drawing laid in lanes here": the titles on the stage, the message as a
 * drawing opens, the next press and the way back all ask it. A drawing that only looks like lanes has none.
 */
export function laidHere(doc: ArchDocument, scope: StationId): Places | null {
  const held = placesFor(memoryId(doc, scope))
  return held !== null && standsAsPut(doc, held) ? held : null
}

/** Keeps the places of a diagram, newest first. Answers where they are kept now. */
export function remember(id: string, places: Places): 'computer' | 'page' {
  const list = [{ id, places }, ...kept().filter((one) => one.id !== id)].slice(0, KEPT_MOST)
  if (writeItem(LANES_KEY, JSON.stringify(list)) === 'ok') {
    onPage = null
    return 'computer'
  }
  onPage = list
  return 'page'
}
