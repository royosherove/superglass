import { create } from 'zustand'
import type { Word } from '../../docTabs/landing'
import type { PlaceTab } from '../../docTabs/places'
import { oneTab } from '../../docTabs/tabs'
import type { Strip } from '../../docTabs/tabs'
import type { ArchDocument, ID, Selection } from '../../model/types'
import type { ViewMemory } from '../../persistence/view'
import { useDoc } from '../../store/docStore'
import type { Played } from './playing'

/**
 * What a tab keeps of its diagram while it is not in front, in the page's memory: the document as it stood
 * (with the diagram inside that was open), every Undo and Redo step, whether it has changes that are not
 * saved, the view, the selection and the layers in focus, and the file it is saved in. The tab in front keeps
 * nothing here: its diagram is on the stage, in the app's own stores.
 */
export interface Kept {
  doc: ArchDocument
  past: ArchDocument[]
  future: ArchDocument[]
  dirty: boolean
  view: ViewMemory
  /** How tall the stage was when the view was taken, in pixels (null: no stage stood): the pose is given back for the stage as it is then. */
  stageHeight: number | null
  selection: Selection
  focusLayerIds: ID[]
  /** The file it is saved in, so that Save goes on saving in place; null where the browser gave no handle. */
  file: FileSystemFileHandle | null
  fileName: string | null
  /** The workspace's name for it where the tab was linked to a diagram of the workspace; null for the browser's own. */
  workspace: string | null
  /**
   * The id its largest pictures are kept under in the browser, where the document was read back without them as
   * the page began (./remembered.ts): they are put back when the tab comes to the front. Null: it has them all.
   */
  picturesUnder: ID | null
  /** What played on it as it left the stage, to play on when it comes back (./playing.ts); null where nothing played. */
  played: Played | null
}

interface DocTabsState {
  strip: Strip
  /** The diagrams inside shapes that have a tab of their own, beside the tabs of drawings and never among them (./placeTabs.ts). */
  places: readonly PlaceTab[]
  /** By a tab's key: every tab but the one in front. */
  kept: Readonly<Record<string, Kept>>
  /** The drawings whose tab a person closed: one that is opened again comes back in a tab of its own. */
  closed: readonly ID[]
  /** A door's word for the next opening alone (`landNext`). */
  next: Word
}

/** One tab, on the diagram that is on the stage: a session before a second diagram is opened beside it. */
export function freshTabs(): DocTabsState {
  return { strip: oneTab(useDoc.getState().doc.id), places: [], kept: {}, closed: [], next: null }
}

export const useDocTabs = create<DocTabsState>()(freshTabs)
