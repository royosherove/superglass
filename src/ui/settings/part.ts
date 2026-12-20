import type { ComponentType } from 'react'
import type { Shell } from '../../store/shellChoice'
import type { SaidValue } from './closedLine'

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
  /**
   * Whether the part's rows say, now, something that a person must not miss, such as a text of theirs that was
   * not kept: where the rows stand behind the heading, they are open as Settings opens, and the heading does
   * not close over them.
   */
  mustShow?: () => boolean
  /** Hears when the rows come to say such a thing: the dialog opens them then. The answer ends the hearing. */
  onMustShow?: (reader: () => void) => () => void
  /**
   * Keeps what a person typed into the part's rows, before Settings closes, and answers whether all of it is
   * kept; null where nothing is unkept, and Settings closes without a wait. Where a text is not kept, the part
   * says so in its rows, marks the field as one that does not take its words (the kit's `invalid`) and tells
   * who hears `onMustShow`. A part without it holds nothing that closing loses.
   */
  keepsAtClosing?: () => Promise<boolean> | null
  /**
   * The part's settings as a closed line says them, in the order of its rows: each in a few words, and whether it
   * is the value that the app opens with. The line of a fold that the part stands behind says them while it is
   * closed (./closedLine.ts). Asked of the value itself, never of `atDefaults`. A part without it says nothing there.
   */
  closedSays?: () => readonly SaidValue[]
  /** The part's rows. Each choice holds at once: a part has no "Save". */
  Body: ComponentType
  /**
   * How a person sees or hears what the part does while they choose: a picture in its rows, a sound that its
   * rows play, or the stage and the interface beside the window. Every part that changes something to see or
   * hear says one of the three, and only a part that changes nothing to see or hear says none.
   */
  preview?: 'picture' | 'sound' | 'stage'
  /** Whether every choice of the part that this browser keeps is its default: "Reset this tab to defaults" has nothing to bring back then. */
  atDefaults: () => boolean
  /** Brings back the defaults of the choices that this browser keeps, and keeps nothing of them there. It never writes a drawing. */
  reset: () => void
  /** Tells a reader whenever the answer of `atDefaults` may have changed; the answer ends the telling. */
  onChange: (reader: () => void) => () => void
  /**
   * The one interface in which the part stands; without it the part stands in both. In the other interface it
   * is not drawn, and the reset of its tab neither counts nor brings back its choice, which stays as this
   * browser keeps it. The table of the tabs (./tabs.ts) names the part all the same.
   */
  onlyIn?: Shell
}

/**
 * What a part answers "Reset this tab to defaults" where its choice is kept in the drawing and not in this browser. The
 * reset brings back what the browser keeps and leaves every drawing as it is: such a part is always at its
 * defaults, has nothing to bring back, and so has no change to tell.
 */
export const KEPT_IN_THE_DRAWING: Pick<SettingsPart, 'atDefaults' | 'reset' | 'onChange'> = {
  atDefaults: () => true,
  reset: () => {},
  onChange: () => () => {},
}
