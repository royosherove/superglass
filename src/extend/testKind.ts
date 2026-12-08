import type { Extension } from './format'
import { EXTENSION_FORMAT, EXTENSION_VERSION } from './format'
import { registerKind } from './kinds'
import type { KindRow, KindWork } from './kinds'
import type { Taken } from './taking'

/**
 * For tests alone: a kind made for the tests of the mechanism ("note": one line of words), an extension of it,
 * and a taker that writes down what it was asked. No app code imports this file.
 */

export interface NoteContent {
  words: string
}

export const noteRow: KindRow = {
  id: 'note',
  name: 'Note',
  plural: 'Notes',
  contract: 2,
  about: 'A note: one line of words, for the tests.',
  ask: 'add a note that ...',
  keeps: 3,
  builtIn: () => [{ id: 'first', name: 'First note' }],
  examples: async () => [{ name: 'Hello', extension: note('x-hello', 'Hello', 'hello there') }],
}

export const noteWork: KindWork<NoteContent> = {
  check(content, problems) {
    const raw = content as Record<string, unknown>
    const before = problems.length
    for (const key of Object.keys(raw)) {
      if (key !== 'words') problems.push(`"content.${key}" is not part of a note. A note has: words.`)
    }
    const words = Object.hasOwn(raw, 'words') ? raw.words : undefined
    if (typeof words !== 'string' || words.length === 0 || words.length > 40) problems.push('"content.words" must be a text of 1 to 40 characters.')
    return problems.length === before ? { words: words as string } : null
  },
  says: (content) => `It adds a note that says ${content.words.length} characters.`,
  shows: (content) => [content.words],
}

/** Registers the kind with its work at hand (as the server does). Answers what takes it back. */
export function registerNoteKind(): () => void {
  return registerKind(noteRow, noteWork)
}

/** A note as a caller sends it: no stamps. */
export function note(id: string, name: string, words: string): Record<string, unknown> {
  return { format: EXTENSION_FORMAT, version: EXTENSION_VERSION, id, kind: 'note', contract: 1, name, about: 'A note for the tests.', content: { words } }
}

/** A taker that writes down what it was asked, and what stands taken in. `inPlace` gives `change`. */
export function recordingTaker(options: { inPlace?: boolean; fails?: (extension: Extension) => boolean } = {}) {
  const log: string[] = []
  const standing = new Map<string, string>()
  const take = (extension: Extension): Taken => {
    if (options.fails?.(extension)) throw new Error(`no room for\n ${extension.name}`)
    const words = (extension.content as NoteContent).words
    log.push(`take ${extension.id} ${words}`)
    standing.set(extension.id, words)
    const taken: Taken = {
      giveBack() {
        log.push(`giveBack ${extension.id}`)
        standing.delete(extension.id)
      },
    }
    if (options.inPlace) {
      taken.change = (next) => {
        if (options.fails?.(next)) throw new Error(`cannot become ${next.name}`)
        const now = (next.content as NoteContent).words
        log.push(`change ${next.id} ${now}`)
        standing.set(next.id, now)
      }
    }
    return taken
  }
  return { take, log, standing }
}
