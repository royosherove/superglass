import { create } from 'zustand'
import type { Tutorial } from './types'
import type { Held } from './waitWords'

/**
 * What is so of the tutorial in hand at this moment. The engine (./engine.ts) writes it; the card, the ring, the
 * handle and the keyboard's ways into the card read it. It lives in the module, not in the card: the card is
 * unmounted while the interface is hidden, and the engine goes on.
 */

export type Phase =
  /** No tutorial is in hand. */
  | 'none'
  /** The practice drawing is being put on the stage and the stage set: the card's buttons wait, all but "Leave". */
  | 'opening'
  /** A task is in hand. */
  | 'task'
  /** The person left: the practice drawing stays, the card is folded. */
  | 'left'
  /** The last task is done. */
  | 'ended'

export interface TutorialState {
  tutorial: Tutorial | null
  phase: Phase
  /** The task in hand: 0 is the first. */
  task: number
  /** How far the `done` list of the task in hand got: how many of its checks have held, one after another. */
  got: number
  /** The `then` of the task just done: the card keeps it, with a tick, as its first line. */
  before: string | null
  /**
   * What the card says under the sentence where the task cannot be done as said: why the command it names
   * cannot run now, in the command's own words, or how the name it asks for is opened again. Null otherwise.
   */
  note: string | null
  /**
   * The one sentence where the task cannot be done at all as the app stands: the interface, the view or the
   * mode is another than the task's, the shape it points at is gone, or the drawing is not what the task builds
   * on. The card offers "Put it back". Null otherwise.
   */
  amiss: string | null
  /** The engine is carrying a task's keys out ("Do it for me"): the card's buttons wait. */
  doing: boolean
  /** Escape moved the keyboard to "Leave": the card says what Enter and Escape do there. */
  asking: boolean
  /**
   * What the putting back waits for the person to let go of (a dialog or the list they opened, a name they are
   * typing): the card says so in place of "Putting the drawing back". Null while it does not wait for them.
   */
  waitsFor: Held | null
  /** How many tasks of the tutorial in hand have begun and how many were done since it opened: the card says each once. */
  begun: number
  finished: number
  /**
   * The task whose sentence was said as it began (0 is the first); null with none. It is kept while the SAME task
   * begins again ("Do it for me", "Put it back"), so a sentence is said once and not once more after the rebuild.
   */
  said: number | null
  /** A ring is drawn round what the task points at (the ring says so itself). */
  ring: boolean
  /** The browser would not close the tab when asked to. */
  closeRefused: boolean
}

/** The store with no tutorial in hand. */
export const NO_TUTORIAL: TutorialState = { tutorial: null, phase: 'none', task: 0, got: 0, before: null, note: null, amiss: null, doing: false, asking: false, waitsFor: null, begun: 0, finished: 0, said: null, ring: false, closeRefused: false }

export const useTutorial = create<TutorialState>(() => ({ ...NO_TUTORIAL }))
