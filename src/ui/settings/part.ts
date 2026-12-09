import type { ComponentType } from 'react'

/**
 * One part of the dialog "Settings": a person's own choices about one thing, under one heading. A part is one
 * file, the component that draws its rows, and one row of the list in ./parts.ts; the dialog knows nothing else
 * of it.
 */
export interface SettingsPart {
  id: string
  /** The heading over the part's rows. */
  title: string
  /**
   * What stands at the right of the heading, on the heading's line: a choice that is seen and made without the
   * part's rows. A control of the kit there is named by the heading. A part without it has its heading alone.
   */
  Beside?: ComponentType
  /**
   * The part's rows stand behind its heading: the heading's line opens and closes them, and what stands beside
   * the heading stays in sight. They are closed as Settings opens, but for the part it was asked to open at.
   */
  folds?: boolean
  /** The part's rows. Each choice holds at once: a part has no "Save". */
  Body: ComponentType
  /** Whether every choice of the part is its default: "Reset to defaults" has nothing to bring back then. */
  atDefaults: () => boolean
  /** Brings the part's defaults back and keeps nothing of it in this browser. */
  reset: () => void
  /** Tells a reader whenever a choice of the part changes; the answer ends the telling. */
  onChange: (reader: () => void) => () => void
}
