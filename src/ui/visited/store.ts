import { create } from 'zustand'
import type { ID } from '../../model/types'
import { NOWHERE } from '../../visited/history'
import type { Visited } from '../../visited/history'

/**
 * The places visited since this page was loaded (src/visited/history.ts). In memory alone: a reload begins a new
 * list, and each tab has its own.
 */
interface VisitedState {
  visited: Visited
  /** True while the arrows' own going has the stage: what is selected meanwhile is no visit, and the stage counts as on the place asked for last. */
  going: boolean
  /** The drawings, other than the open one, that a row of File, Recent diagrams opens, as the rows were when last asked (./drawing.ts). */
  recent: ReadonlySet<ID>
}

export const useVisited = create<VisitedState>()(() => ({ visited: NOWHERE, going: false, recent: new Set() }))
