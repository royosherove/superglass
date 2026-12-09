import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { readListed } from './otherWords'
import { listRecent, removeRecent } from './recent'
import type { RecentDiagram } from './status'

/** An id as `newId` makes it: a built-in example gets new ones each time it is loaded. */
const ID = /\b[A-Za-z]+_[a-z0-9]{8}\b/g

/** A document's text with every id replaced by its place among the ids, in the order they first stand in it. */
function withoutIds(text: string): string {
  const places = new Map<string, number>()
  return text.replace(ID, (id) => {
    if (!places.has(id)) places.set(id, places.size)
    return `#${places.get(id)}`
  })
}

/** The text of a built-in example as the examples give it now, or null when it cannot be had. */
function exampleText(id: string): string | null {
  try {
    const example = loadSample(id)
    return example && serializeDocument(example, { compact: true })
  } catch {
    return null
  }
}

/**
 * Whether a diagram is a built-in example exactly as the examples give it: such a copy can be had again from
 * File, Browse examples. Told by what the diagram holds, never by its name alone: a person's own diagram may go
 * by an example's name, and an example that was changed is the person's own.
 *
 * @param text the diagram as `serializeDocument` writes it, compact; asked for only when the name is an example's
 */
export function isBuiltInExample(name: string, text: () => string): boolean {
  const named = SAMPLES.filter((sample) => sample.name === name)
  if (named.length === 0) return false
  const held = withoutIds(text())
  return named.some((sample) => {
    const example = exampleText(sample.id)
    return example !== null && withoutIds(example) === held
  })
}

/** Whether a diagram is an example as the examples give it: looked at once for each document. */
const documentIsExample = new WeakMap<ArchDocument, boolean>()
/** The same of a kept copy, by its id and when it was put away. */
const copyIsExample = new Map<string, boolean>()

/** Whether a diagram is a built-in example that nobody changed (`isBuiltInExample`), which can be had again from the examples. */
export function isExample(doc: ArchDocument): boolean {
  if (!documentIsExample.has(doc)) documentIsExample.set(doc, isBuiltInExample(doc.name, () => serializeDocument(doc, { compact: true })))
  return documentIsExample.get(doc) === true
}

/** Whether a kept copy with nothing of the person's own in it is a built-in example (see `isExample`). */
export function keptIsExample(kept: RecentDiagram): boolean {
  if (kept.unsaved) return false
  const key = `${kept.id}:${kept.keptAt}`
  if (!copyIsExample.has(key)) copyIsExample.set(key, isBuiltInExample(kept.name, () => readListed(kept.id) ?? ''))
  return copyIsExample.get(key) === true
}

/**
 * Takes the kept copies of an example off the list of recent diagrams when `doc`, which is about to be put away,
 * is that example as the examples give it: one example is one diagram to come back to, however often it was
 * opened, and needs one place among the kept copies.
 */
export function forgetCopiesOfExample(doc: ArchDocument): void {
  if (!isExample(doc)) return
  for (const kept of listRecent()) if (kept.name === doc.name && keptIsExample(kept)) removeRecent(kept.id)
}
