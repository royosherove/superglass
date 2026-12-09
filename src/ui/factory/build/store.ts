import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { useRun } from '../../../factory'
import type { Finding } from '../../../factory/advice'
import type { ID } from '../../../model/types'
import { browserKey, readItem, writeItem } from '../../../store/browserMemory'
import { useDoc } from '../../../store/docStore'

/**
 * The Build view's own state (docs/design/ai-factory-spec.md, 8.6 and 8.7): "Show ideas", which finding is open,
 * and the connector made last. Nothing here is in the document and nothing here is undone. The stage follows it
 * in `stage.ts`.
 *
 * The list of what to fix is not kept here: there is one list, the runtime's (`useRun.advice`, 5.2), which the
 * strip, the marks on shapes and the dock all read. Build hands the runtime the advice module's function when it
 * loads (`index.ts`), and the runtime asks it when the drawing, the scenario in hand or a mark of "intended"
 * changes, and once when a drag ends. `findings()` and `useFindings()` are that list under the names Build's
 * dock, panel, stage and commands have always called it by.
 */

export interface BuildState {
  /** Ideas are listed and stepped through. Remembered in this browser (`superglass.build.ideas`). */
  showIdeas: boolean
  /** The finding that is open (a `Finding.id` of the list), or null. */
  openFinding: string | null
  /** The connector made last in the diagram on the stage, or null. */
  lastEdge: ID | null

  setShowIdeas: (on: boolean) => void
  setOpenFinding: (id: string | null) => void
}

const IDEAS_KEY = browserKey('build.ideas')

function savedIdeas(): boolean {
  return readItem(IDEAS_KEY) === '1'
}

function saveIdeas(on: boolean): void {
  writeItem(IDEAS_KEY, on ? '1' : '0')
}

export const useBuild: UseBoundStore<StoreApi<BuildState>> = create<BuildState>()((set, get) => ({
  showIdeas: savedIdeas(),
  openFinding: null,
  lastEdge: null,

  setShowIdeas: (on) => {
    if (get().showIdeas === on) return
    saveIdeas(on)
    set({ showIdeas: on })
  },

  setOpenFinding: (id) => {
    if (get().openFinding !== id) set({ openFinding: id })
  },
}))

/* ---------------------------------------------------------- the connector made last */

/* Follows the document: the connector that was made last in the diagram on the stage (what "make it the next
   of hand-off, call, uses, relation" changes when nothing is selected). It is one the person made: a change
   that makes several at once (a block, a paste, an undo that brings some back) makes none of them the last, and
   neither does a fix (`actions.ts`). Another document or another diagram on the stage, and it is forgotten. */
useDoc.subscribe((state, before) => {
  const { doc } = state
  const was = before.doc
  if (doc === was) return
  const { lastEdge } = useBuild.getState()
  if (doc.id !== was.id || (doc.openDiagramId ?? null) !== (was.openDiagramId ?? null)) {
    if (lastEdge !== null) useBuild.setState({ lastEdge: null })
    return
  }
  // A shape that is dragged changes no connector: the map of connectors is the same one.
  if (doc.edges === was.edges) return
  const made: ID[] = []
  for (const id of Object.keys(doc.edges)) if (!was.edges[id]) made.push(id)
  const next = made.length === 1 ? made[0] : lastEdge !== null && doc.edges[lastEdge] ? lastEdge : null
  if (next !== lastEdge) useBuild.setState({ lastEdge: next })
})

/* ------------------------------------------------------------------- what to fix */

/**
 * The list of what to fix for the document on the stage and the scenario in hand: the runtime's. The same array
 * for as long as it says the same; until the advice has been handed to the runtime, and where it cannot read a
 * drawing, the engine's own problems with no fixes.
 */
export function findings(): readonly Finding[] {
  return useRun.getState().advice
}

/** The same for a component: it draws again when the list says something else. */
export function useFindings(): readonly Finding[] {
  return useRun((state) => state.advice)
}
