/**
 * Where the diagram on the stage is kept, and whether it is safe: the words of the indicator beside the
 * diagram's name in the top bar.
 *
 * A diagram can be in three places. The browser keeps a copy as you work (autosave); a file holds what was last
 * saved to it; and a workspace diagram lives on the local Superglass server, which saves every change. The
 * indicator names the place that matters right now and turns to the warning colour only when work would be
 * lost: it stays that way for as long as that is true, which a three-second message cannot.
 *
 * Pure, so the wording for every situation can be tested.
 */
import { saidAlone } from '../../drop/words.ts'
import { NAME } from '../../name.mjs'

/** What this browser holds of the diagram on the stage. */
export type BrowserCopy =
  /** Autosave is on and its last write went through (or nothing has changed yet). */
  | 'kept'
  /** Kept, but its pictures did not fit. */
  | 'withoutPictures'
  /** Nothing is kept: a throwaway session opened from an example link. */
  | 'example'
  /** Nothing is kept: a practice drawing, which is nobody's work (a tutorial runs on one). */
  | 'practice'
  /** Nothing is kept: the diagram does not fit in what the browser allows. */
  | 'full'
  /** Nothing is kept: the browser will not store anything for this site. */
  | 'unavailable'

/** How the workspace diagram stands with the local server (`useRemote.state` without 'idle'). */
export type WorkspaceState = 'loading' | 'unsaved' | 'saving' | 'saved' | 'error'

export interface KeepingFacts {
  /** The diagram has changes that are not in a file (`useDoc.dirty`). */
  dirty: boolean
  browserCopy: BrowserCopy
  /** The diagram was saved to a file, or opened from one, in this session. */
  hasFile: boolean
  /** The name of that file, when it is known. */
  fileName?: string | null
  /**
   * The diagram came back from the copy kept in this browser (a reload, the next visit), so it is the person's
   * own work and not something nobody has touched. What file it was saved to before, nobody knows any more.
   */
  restored?: boolean
  /** Set while the diagram is a workspace diagram on the local server; null or absent when it is not. */
  workspace?: WorkspaceState | null
  /** The workspace's own sentence where it refused the last save of a workspace diagram; null or absent where it refused none. */
  refused?: string | null
}

/** safe: nothing to do. quiet: fine, with something worth knowing. busy: on its way. risk: work would be lost. */
export type KeepingTone = 'safe' | 'quiet' | 'busy' | 'risk'

/** Where the latest version of the diagram is right now. */
export type KeepingPlace = 'workspace' | 'file' | 'browser' | 'nowhere'

export interface Keeping {
  place: KeepingPlace
  tone: KeepingTone
  /** Nothing has changed since the diagram came onto the stage, so there is nothing to keep yet. */
  untouched?: boolean
  /** A few words for the top bar. */
  label: string
  /** What that means and what to do about it, for the tooltip. */
  detail: string
}

const SAVE = 'Save it to a file'

/** The file that holds the diagram, as a sentence says the one file that it names: a file's name is a stranger's words. */
function inFile(fileName: string | null | undefined): string {
  return saidAlone(fileName ?? '', 'the file')
}

/** Why the browser keeps nothing, as a sentence. */
function whyNotKept(copy: 'example' | 'full' | 'unavailable'): string {
  if (copy === 'example') return 'This example was opened from a link, so what you change in it is not kept in this browser.'
  if (copy === 'full') return 'This diagram is too large to keep in this browser.'
  return `This browser is not letting ${NAME.display} keep your work between visits.`
}

/** A stranger's sentence with its end: one full stop behind it where it ends in no full stop, question mark or exclamation mark. */
const ended = (sentence: string): string => (/[.?!]$/.test(sentence) ? sentence : `${sentence}.`)

function workspaceKeeping(state: WorkspaceState, refused: string | null): Keeping {
  const where = `This diagram lives in the workspace folder of the local ${NAME.display} server`
  switch (state) {
    case 'loading':
      return { place: 'workspace', tone: 'busy', label: 'Opening from the workspace', detail: `${where}.` }
    case 'saved':
      return {
        place: 'workspace',
        tone: 'safe',
        label: 'Saved to the workspace',
        detail: `${where}, which saves every change as you work.`,
      }
    case 'unsaved':
    case 'saving':
      return {
        place: 'workspace',
        tone: 'busy',
        label: 'Saving to the workspace',
        detail: `${where}. Your latest changes are on their way there.`,
      }
    case 'error':
      return {
        place: 'workspace',
        tone: 'risk',
        label: 'Could not save to the workspace',
        detail:
          refused === null
            ? `Your latest changes did not reach the local ${NAME.display} server. It will be tried again. ${SAVE} to be safe.`
            : `Your latest changes are not in the workspace. ${ended(refused)} ${SAVE} to be safe.`,
      }
  }
}

/** Where the diagram is kept right now, in words. */
export function keeping(facts: KeepingFacts): Keeping {
  if (facts.workspace) return workspaceKeeping(facts.workspace, facts.refused ?? null)

  const { dirty, browserCopy, hasFile, fileName } = facts
  const lost = browserCopy === 'example' || browserCopy === 'full' || browserCopy === 'unavailable'

  // A practice drawing says what it is, changed or not: it is nobody's work, so nothing of it is there to keep
  // and nothing is at risk. Saved to a file with nothing changed since, the file is the place, as for any diagram.
  if (browserCopy === 'practice' && (dirty || !hasFile)) {
    return {
      place: 'nowhere',
      tone: 'quiet',
      untouched: true,
      label: 'Practice drawing',
      detail: 'This is a practice drawing: nothing you change in it is kept.',
    }
  }

  if (!dirty) {
    // Nothing has changed since the file was written or read: the file is the place, whatever the browser holds.
    if (hasFile) {
      return {
        place: 'file',
        tone: 'safe',
        label: 'Saved to a file',
        detail: `Everything in this diagram is in ${inFile(fileName)}.`,
      }
    }
    if (lost) {
      // Nothing to lose yet, but worth knowing before the work starts.
      return {
        place: 'nowhere',
        tone: 'quiet',
        untouched: true,
        label: 'Changes will not be kept',
        detail: `${whyNotKept(browserCopy)} ${SAVE} to keep what you change.`,
      }
    }
    if (facts.restored) {
      // After a reload: the work is here because the browser kept it. "No changes yet" would deny there is any
      // (finding files-6), and "not saved to a file" could be untrue: it may well be in one, saved before.
      return {
        place: 'browser',
        tone: 'quiet',
        label: 'Kept in this browser',
        detail: `This is your diagram as this browser kept it, with nothing changed since, so a reload loses nothing. ${SAVE} whenever you want a copy of your own.`,
      }
    }
    return {
      place: 'browser',
      tone: 'quiet',
      untouched: true,
      label: 'No changes yet',
      detail: `${NAME.display} keeps your work in this browser as you go. ${SAVE} to have a copy of your own.`,
    }
  }

  if (lost) {
    return {
      place: 'nowhere',
      tone: 'risk',
      label: 'Not kept: save to a file',
      detail: `${whyNotKept(browserCopy)} Your changes will be lost when this tab closes. ${SAVE} to keep them.`,
    }
  }
  if (browserCopy === 'withoutPictures') {
    return {
      place: 'browser',
      tone: 'risk',
      label: 'Kept without its pictures',
      detail: `This diagram is too large to keep in this browser with its pictures. ${SAVE} so you do not lose them.`,
    }
  }
  if (hasFile) {
    return {
      place: 'browser',
      tone: 'quiet',
      label: 'Changes not in the file yet',
      detail: `Your changes since the last save are kept in this browser, but not in ${inFile(fileName)}. Save to write them to it.`,
    }
  }
  return {
    place: 'browser',
    tone: 'quiet',
    label: 'Kept in this browser',
    detail: `${NAME.display} keeps this diagram in this browser as you work, so a reload loses nothing. It is not saved to a file. ${SAVE} to have a copy of your own.`,
  }
}
