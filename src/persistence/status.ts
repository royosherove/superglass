import { create } from 'zustand'
import type { ID } from '../model/types'

/**
 * What persistence knows about where the diagram on the stage is kept, for the interface to show all the time
 * (a toast is gone in three seconds; these facts are not).
 *
 * Everything here is set by this module and read by anyone: `useKeeping((s) => s.browserCopy)` in a component,
 * `useKeeping.getState()` anywhere else.
 */

/** What this browser holds of the diagram on the stage. */
export type BrowserCopy =
  /** Autosave is on and its last write went through (or nothing has changed yet). */
  | 'kept'
  /** Kept, but its pictures did not fit. */
  | 'withoutPictures'
  /** Nothing is kept: an example opened from a `?sample=` link, until another diagram takes its place. */
  | 'example'
  /** Nothing is kept: a practice drawing (`practice.ts`), which is nobody's work, until another diagram takes its place. */
  | 'practice'
  /** Nothing is kept: the diagram does not fit in what the browser allows. */
  | 'full'
  /** Nothing is kept: the browser will not store anything for this site. */
  | 'unavailable'

/** A diagram that was open before and can be opened again: File, Recent diagrams. */
export interface RecentDiagram {
  id: ID
  name: string
  /** It has changes that were never saved to a file, so this copy is the only one. */
  unsaved: boolean
  /** When it was put away (milliseconds since 1970). */
  keptAt: number
  /** `stored`: in browser storage, so it outlives the tab. `here`: only in this tab's memory. */
  where: 'stored' | 'here'
}

/** What was repaired in a diagram when it was opened: the list behind "2 problems were repaired". */
export interface RepairReport {
  /** The diagram it is about: the one on the stage when it was opened. */
  documentId: ID
  /** What was opened, as the message named it: a file name, or the diagram's name in quotes. */
  label: string
  /** One sentence per repair, at most 200 of them. */
  warnings: readonly string[]
  /** How many repairs there were (more than `warnings.length` when the list was cut). */
  repairs: number
  /**
   * The diagram came from the copy kept in this browser, and that copy is still there exactly as it was found,
   * before the repairs: it can be downloaded (`downloadSetAside`) for as long as this diagram is on the stage.
   */
  asFound?: boolean
}

export interface KeepingStatus {
  browserCopy: BrowserCopy
  /** Name of the file this diagram was opened from or last saved to ("Checkout.superglass.json"); null when it has none. */
  fileName: string | null
  /** The diagrams that can be reopened, most recent first. Never the one on the stage. */
  recent: readonly RecentDiagram[]
  /** What was repaired in the diagram on the stage when it was opened; null when nothing was (or it has been replaced). */
  repairs: RepairReport | null
  /**
   * A copy kept in this browser waits to be downloaded (`downloadSetAside`): one that could not be opened, or
   * the copy of the diagram on the stage as it was found before it was repaired (`repairs.asFound`).
   */
  setAside: boolean
  /**
   * The diagram on the stage came from the copy kept in this browser (after a reload, or at the next visit), as
   * opposed to a first run, an example from a link or something opened since. False again once another diagram
   * takes the stage. It tells "nobody has touched this" from "this is your work, as the browser kept it".
   */
  restored: boolean
  /**
   * The example this page load started on because this browser had nothing to bring back: the id of the
   * first-run sample (`FIRST_RUN_SAMPLE`). Null for every other start: a diagram restored from the browser's
   * copy, an example from a `?sample=` link, a blank diagram (the example could not be had). Null again once
   * another diagram takes the stage, as `restored` turns false. Nothing of an example that nobody has changed is
   * kept in the browser, so a reload of an untouched first run is a first run again and says so.
   *
   * Persistence only says it: whoever puts the stage up opens the example the way it asks to be opened
   * (`SampleInfo.opens`, docs/design/ai-factory-spec.md 2.11), and the welcome card reads it as "shown".
   */
  firstRunSample: string | null
  /**
   * This page load started with nothing to bring back: no practice session, no example from a link, nothing that
   * this browser kept. The stage then holds the first-run example (`firstRunSample` names it) or, where that
   * could not be had, a blank diagram. False again once another diagram takes the stage, as `firstRunSample`
   * turns null. Who asks whether this load is a first run reads this; who needs the example reads its id.
   */
  nothingToBringBack: boolean
  /**
   * This tab's own view of the diagram on the stage is on its way back (`restoreView`): the page was reloaded,
   * and the diagram is shown as it was left. False for every other start, and false again once another diagram
   * takes the stage. Whoever shows a diagram the way it says it opens (its start view) leaves this one alone.
   */
  viewRestored: boolean
}

export const useKeeping = create<KeepingStatus>()(() => ({
  browserCopy: 'kept',
  fileName: null,
  recent: [],
  repairs: null,
  setAside: false,
  restored: false,
  firstRunSample: null,
  nothingToBringBack: false,
  viewRestored: false,
}))
