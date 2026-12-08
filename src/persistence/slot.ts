import type { ArchDocument, ID } from '../model/types'
import { isEmbeddedImage, serializeDocument } from '../model/validate'
import { afterEveryKept, identify } from './recent'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, readItem, removeItem } from './storage'

/**
 * The autosave slot as storage holds it: one diagram, the one a new tab opens with, and a few facts about it.
 * Every tab of the site shares the slot, so what it holds may have been written by another tab.
 */

/** Facts about the stored copy that are not part of the diagram. */
export interface AutosaveMeta {
  /** The diagram has changes that were never saved to a file. */
  dirty: boolean
  /** The diagram did not fit with its pictures, so it was stored without some or all of them. */
  withoutPictures: boolean
  /** The id of the stored diagram, so that nobody has to read the diagram to know which one it is. */
  id?: ID
  /**
   * Which version of the diagram this is: the page load that wrote it (a random name) and the number of that
   * write. A tab that finds another revision than the one it last wrote or read knows another tab has written.
   */
  rev?: string
  /**
   * Versions that this one was written over without holding their work: another tab had changed the diagram
   * too, and its version was kept as a diagram of its own. A tab that still shows one of them learns from this
   * that what it is about to take over is not a newer form of what it has.
   */
  instead?: string[]
}

export function parseAutosaveMeta(text: string | null): AutosaveMeta {
  try {
    const value: unknown = JSON.parse(text ?? 'null')
    if (typeof value === 'object' && value !== null) {
      const { dirty, withoutPictures, id, rev, instead } = value as Record<string, unknown>
      const meta: AutosaveMeta = { dirty: dirty !== false, withoutPictures: withoutPictures === true }
      if (typeof id === 'string' && id !== '') meta.id = id
      if (typeof rev === 'string') meta.rev = rev
      if (Array.isArray(instead)) {
        const revisions = instead.filter((other): other is string => typeof other === 'string')
        if (revisions.length > 0) meta.instead = revisions
      }
      return meta
    }
  } catch {
    // Unreadable is the same as absent.
  }
  // Nothing known: assume the cautious thing, that the diagram was never saved to a file.
  return { dirty: true, withoutPictures: false }
}

export function readAutosaveMeta(): AutosaveMeta {
  return parseAutosaveMeta(readItem(AUTOSAVE_META_KEY))
}

/**
 * Which version of its diagram the slot holds (`AutosaveMeta.rev`), when it holds this very text. Undefined when
 * it holds another text or none, or a copy from before versions were written.
 */
export function slotVersionOf(text: string): string | undefined {
  return readItem(AUTOSAVE_KEY) === text ? readAutosaveMeta().rev : undefined
}

/** Which diagram the slot holds right now, or null when it holds none (or something that is no diagram). */
export function slotHolds(): { id: ID; name: string; text: string; meta: AutosaveMeta } | null {
  const text = readItem(AUTOSAVE_KEY)
  if (text === null) return null
  const found = identify(text)
  return found ? { ...found, text, meta: readAutosaveMeta() } : null
}

/**
 * Empties the slot when it holds the given diagram, and hands back what it held (null when it holds another
 * diagram, or none). For when that diagram is being put away among the recent ones and there is no room for two
 * copies of it: it is moved rather than copied.
 */
export function releaseSlot(documentId: ID): { text: string; withoutPictures: boolean } | null {
  const held = slotHolds()
  if (held?.id !== documentId) return null
  removeItem(AUTOSAVE_KEY)
  removeItem(AUTOSAVE_META_KEY)
  return { text: held.text, withoutPictures: held.meta.withoutPictures }
}

/** The diagram the slot held as it left this tab's stage for a workspace diagram, and when (`noteSlotLeftStage`). */
let left: { id: ID; at: number } | null = null

/**
 * A workspace diagram is about to take this tab's stage from the diagram `stage`: when that is the one the slot
 * holds, the slot's is from this moment a diagram that was open lately, and this is when: after every diagram
 * that was put away before it, so that "Reopen previous diagram" goes to it first.
 */
export function noteSlotLeftStage(stage: ID): void {
  if (slotHolds()?.id === stage) left = { id: stage, at: afterEveryKept() }
}

/** When the diagram the slot holds left this tab's stage (milliseconds since 1970); 0 when this tab never showed it. */
export function slotLeftStageAt(id: ID): number {
  return left?.id === id ? left.at : 0
}

let flusher: (() => void) | null = null

/** The running autosave offers a way to have the open diagram written to the slot at once (null: none is running). */
export function setSlotFlusher(flush: (() => void) | null): void {
  flusher = flush
}

/** Has the open diagram written to the slot now, if autosave is running: the slot then holds it as it is. */
export function flushSlot(): void {
  flusher?.()
}

/**
 * Whether `whole`, a part of a diagram's text read as JSON, holds all that `slim` holds and nothing more but
 * pictures: what a copy that was stored without its largest pictures shares with the diagram it was written from,
 * wherever in a diagram a picture lives. Each picture's place stays in such a copy, empty.
 */
function sameButPictures(slim: unknown, whole: unknown): boolean {
  if (typeof slim !== 'object' || slim === null || typeof whole !== 'object' || whole === null) return slim === whole
  if (Array.isArray(slim) || Array.isArray(whole)) {
    return Array.isArray(slim) && Array.isArray(whole) && slim.length === whole.length && slim.every((part, n) => sameButPictures(part, whole[n]))
  }
  const [has, had] = [slim as Record<string, unknown>, whole as Record<string, unknown>]
  const leftOut = (part: unknown): boolean => typeof part === 'string' && isEmbeddedImage(part)
  return (
    Object.keys(has).every((key) => Object.hasOwn(had, key)) &&
    Object.keys(had).every((key) => (Object.hasOwn(has, key) ? sameButPictures(has[key], had[key]) : leftOut(had[key])))
  )
}

/** Whether `slim` is the diagram of the text `whole` as it is stored without some of its pictures. */
function isSlimCopy(slim: string, whole: string): boolean {
  try {
    return sameButPictures(JSON.parse(slim), JSON.parse(whole))
  } catch {
    // A text that cannot be read is a copy of nothing.
    return false
  }
}

/**
 * Whether the slot keeps this very diagram with no autosave of this tab running: nothing of this tab writes over
 * it then, and another tab moves it among the recent diagrams before it writes. It keeps it text for text, or, as
 * the slot says of a diagram that did not fit with its pictures (`AutosaveMeta.withoutPictures`), in all but
 * pictures: the slim copy of a drawing is that drawing, and comes back with its pictures from where they are kept
 * (`pictures.ts`). So it is from the moment a workspace diagram takes the stage of the drawing the browser kept
 * (`pausePersistence` has it written first): that drawing has its place already, and needs no second one among
 * the recent diagrams.
 */
export function slotKeeps(doc: ArchDocument): boolean {
  if (flusher !== null) return false
  const held = slotHolds()
  if (held?.id !== doc.id) return false
  const text = serializeDocument(doc, { compact: true })
  return held.text === text || (held.meta.withoutPictures && isSlimCopy(held.text, text))
}

type PictureListener = (before: ArchDocument, after: ArchDocument) => void
let pictureListener: PictureListener | null = null

/** The running autosave asks to be told when pictures that were left out of a stored copy are put back on the stage. */
export function onPicturesBack(listener: PictureListener | null): void {
  pictureListener = listener
}

/**
 * Tells the running autosave that the open diagram went from `before` to `after` by nothing but getting back
 * pictures that its stored copy was written without: when that copy is the slot's, there is nothing new to write.
 */
export function picturesBack(before: ArchDocument, after: ArchDocument): void {
  pictureListener?.(before, after)
}
