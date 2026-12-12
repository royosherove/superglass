import { canonicalChord, chordTokens, MAC_SYMBOLS } from '../commands/registry'
import { hashText } from '../factory/traces/names'
import type { ArchDocument } from '../model/types'
import type { Act, Tutorial } from './types'
import { wordsOf } from './words'

/**
 * A task's clip: a small film of the task being done in the real app, shown beside the task's words. A task
 * names its clip by being what it is: the file is `clips/<tutorial id>/<task id>.<theme>.<digest>.webm`, and the
 * digest is made from what the picture shows. So no lesson names a clip, there is no list to keep, and a clip
 * that no longer shows what the task asks is known by its name alone. Three read the digest from here: the test
 * that keeps the files true (./clipFiles.test.ts), the page's handle for the recorder (./handle.ts), and the
 * card (src/ui/tutorials/Clip.tsx).
 *
 * No window and no store: what a film shows of the registry is read as the card's words read it (./words.ts).
 */

/** Raised when the recorder's own picture changes (its pace, the look of a cap, the part it films): every clip is then made anew. */
const CLIP_FORM = 2

/** A clip is filmed once in each theme. */
export const CLIP_THEMES = ['dark', 'light'] as const
export type ClipTheme = (typeof CLIP_THEMES)[number]

/**
 * A held key by both its names, so that one film is right on a Mac and everywhere else: the word the registry
 * prints elsewhere and the sign it prints on a Mac ("Shift ⇧"); the key that is Ctrl elsewhere and ⌘ on a Mac
 * reads "Ctrl / ⌘", apart from the Ctrl key itself ("Ctrl ⌃").
 */
function bothNames(held: string): string {
  const sign = MAC_SYMBOLS[held]
  if (sign === undefined) return held
  return held === 'Mod' ? `Ctrl / ${sign}` : `${held} ${sign}`
}

/**
 * The key caps a film draws for a chord, the same on every machine: each held key by both its names, the last
 * key as the registry prints it on a Mac ("3", "→", "⏎"). Two held keys stand in the registry's own order,
 * which is the order a card prints them in on a Mac ("⇧⌘Z"); elsewhere the card prints Ctrl first, and one film
 * cannot follow both.
 */
export function capsOf(chord: string): string[] {
  const held = canonicalChord(chord).split('+').slice(0, -1)
  return [...held.map(bothNames), chordTokens(chord, 'mac').at(-1) ?? '']
}

/** What a film shows of one act: a command by the caps of its key, else by the list of commands' caps and its title; the rest as written. */
function shownOf(act: Act): unknown {
  if (!('run' in act)) return act
  return wordsOf(`{${act.run}}`).map((word) => {
    if (word.kind === 'key') return capsOf(word.chord)
    if (word.kind === 'named') return [word.chord ? capsOf(word.chord) : null, word.title]
    return word.text
  })
}

/** A date as a document writes it: the day a drawing was built is in no picture. */
const DATE = /^\d{4}-\d{2}-\d{2}T/

/** Every id a drawing gives: what stands under a key named `id`, anywhere in it. */
function idsIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const one of value) idsIn(one, found)
  else if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'id' && typeof inner === 'string') found.add(inner)
      else idsIn(inner, found)
    }
  }
  return found
}

/**
 * A practice drawing as every building of it has it: each id replaced by the order it first appears in (a
 * drawing is built anew each time, with other ids) and no date.
 */
function asBuiltEachTime(doc: ArchDocument): unknown {
  const ids = idsIn(doc)
  const order = new Map<string, string>()
  const text = (raw: string): string => {
    if (!ids.has(raw)) return DATE.test(raw) ? '' : raw
    const known = order.get(raw)
    if (known !== undefined) return known
    const next = `#${order.size}`
    order.set(raw, next)
    return next
  }
  const copy = (value: unknown): unknown => {
    if (typeof value === 'string') return text(value)
    if (Array.isArray(value)) return value.map(copy)
    if (typeof value !== 'object' || value === null) return value
    return Object.entries(value).map(([key, inner]) => [text(key), copy(inner)])
  }
  return copy(doc)
}

/**
 * The digest of each task's clip, by the task's id: made from what the picture shows and nothing else. The form
 * of the recorder's picture, the interface and how the stage opens, the practice drawing whole, the keys of every
 * task before as written, and of the task itself where it points and its keys as the film shows them (a
 * command's key and title are the registry's at this moment). Not the sentence: the card is not in the picture.
 *
 * Null for a tutorial that is shown without clips. Today that is every tutorial of Basic: its stage does not
 * move the drawing out from under the card, and with a clip the card lay over three of the four shapes of "Build
 * a drawing" at seven tasks. The day Basic frames its drawing clear of the card, this line goes.
 */
export function clipDigests(tutorial: Tutorial): Map<string, string> | null {
  if (tutorial.app === 'basic') return null
  const stage = [CLIP_FORM, tutorial.app, tutorial.opens ?? null, asBuiltEachTime(tutorial.drawing())]
  const before: Act[][] = []
  const digests = new Map<string, string>()
  for (const task of tutorial.tasks) {
    digests.set(task.id, hashText(JSON.stringify([stage, before, task.point, task.keys.map(shownOf)])))
    before.push(task.keys)
  }
  return digests
}

/** A clip's file, from the folder of the clips. */
export function clipFile(tutorialId: string, taskId: string, theme: ClipTheme, digest: string): string {
  return `${tutorialId}/${taskId}.${theme}.${digest}.webm`
}

/** One task's clip as the recorder is told of it: its digest, and its file in each theme. */
export interface ListedClip {
  tutorial: string
  task: string
  digest: string
  files: Record<ClipTheme, string>
}

/** Every clip a tutorial is due, in the order of its tasks; none for a tutorial that is shown without clips. */
export function clipsOf(tutorial: Tutorial): ListedClip[] {
  return [...(clipDigests(tutorial) ?? [])].map(([task, digest]) => ({
    tutorial: tutorial.id,
    task,
    digest,
    files: { dark: clipFile(tutorial.id, task, 'dark', digest), light: clipFile(tutorial.id, task, 'light', digest) },
  }))
}
