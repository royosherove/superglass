import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { ID } from '../../../model/types'
import { browserKey, saveJson, savedFields } from '../../../store/browserMemory'

/**
 * What only the Simulate view needs to know (docs/design/ai-factory-spec.md, 10.10 and 2.9; the core's 4.4): how
 * the card is folded, which tab of the dock is open and how its table is sorted, which what-if was last on the
 * stage for each scenario, and who was asked to take the keyboard. Nothing here is in the document, and nothing
 * here is undone.
 *
 * Read it with `useSimulate`. The four setters below are all a component calls on it; everything else in it is
 * kept by `session.ts`, the one code path by which this view changes anything.
 */

/** The tabs of the dock. */
export type ResultsTab = 'overTime' | 'shapes'

export interface SimulateState {
  /** The dock's tab. Remembered in this browser. */
  tab: ResultsTab
  /** The column the Shapes tab is sorted by, and which way. Remembered in this browser. */
  shapes: { sortBy: string; descending: boolean }
  /**
   * The card in its short form (10.3: the scenario, the load, the what-if, the verdict, three rows, "More"). It
   * opens so; "More" unfolds it, and from then on the fold is the person's. Remembered in this browser.
   */
  cardFolded: boolean
  /** The what-if last on the stage, by scenario id. */
  lastWhatIf: Record<ID, ID | null>
  /** How many times "Go to where work waits most" was pressed in a row. */
  waitsMostRank: number
  /**
   * A place asked to take the keyboard: the card's numbers, the what-if's name, the dock, the list of ready-made
   * what-ifs, "Compared with". `tick` goes up with every asking, so the same place can be asked twice.
   */
  asked: { what: 'here' | 'name' | 'results' | 'whatIfs' | 'compare'; tick: number } | null

  setTab(tab: ResultsTab): void
  /** Sorts the Shapes tab by a column: the largest first, and the other way round when it is asked for again. */
  sortShapes(by: string): void
  /** Folds the card to its short form, or unfolds it. Null (what the card held while the view still decided the fold by the stage's height) is read as the short form, as the card opens. */
  foldCard(folded: boolean | null): void
  ask(what: NonNullable<SimulateState['asked']>['what']): void
}

/** What is remembered in this browser, and under what (2.9). The rest is the session's. */
const KEY = browserKey('simulate')

type Remembered = Pick<SimulateState, 'tab' | 'shapes' | 'cardFolded'>

const TABS: Readonly<Record<ResultsTab, true>> = { overTime: true, shapes: true }

/**
 * How the view starts in a browser that remembers nothing: the table of shapes, led by "Waited in all" (10.4),
 * and the card in its short form (10.3).
 */
const STARTS: Remembered = { tab: 'shapes', shapes: { sortBy: 'waited', descending: true }, cardFolded: true }

/** The longest name of a column that is taken back from the browser: what is kept there is not ours to trust. */
const LONGEST_COLUMN = 40

/** What this browser remembers, each field by itself: one that is missing, or that this build does not know, starts as new. */
function remembered(): Remembered {
  const kept: Remembered = { tab: STARTS.tab, shapes: { ...STARTS.shapes }, cardFolded: STARTS.cardFolded }
  const saved = savedFields(KEY)
  if (saved === null) return kept
  const { tab, shapes, cardFolded } = saved
  if (typeof tab === 'string' && Object.hasOwn(TABS, tab)) kept.tab = tab as ResultsTab
  if (typeof shapes === 'object' && shapes !== null) {
    const { sortBy, descending } = shapes as Record<string, unknown>
    if (typeof sortBy === 'string' && sortBy !== '' && sortBy.length <= LONGEST_COLUMN) kept.shapes.sortBy = sortBy
    if (typeof descending === 'boolean') kept.shapes.descending = descending
  }
  if (typeof cardFolded === 'boolean') kept.cardFolded = cardFolded
  return kept
}

/** What the store holds beside its setters. */
export type SimulateValues = Omit<SimulateState, 'setTab' | 'sortShapes' | 'foldCard' | 'ask'>

/** The store as it is when the view is first opened in this browser session: what is remembered, and nothing in hand. */
export function initialSimulate(): SimulateValues {
  const { tab, shapes, cardFolded } = remembered()
  return {
    tab,
    shapes,
    cardFolded,
    lastWhatIf: {},
    waitsMostRank: 0,
    asked: null,
  }
}

export const useSimulate: UseBoundStore<StoreApi<SimulateState>> = create<SimulateState>()((set) => ({
  ...initialSimulate(),
  setTab: (tab) => {
    if (Object.hasOwn(TABS, tab)) set({ tab })
  },
  sortShapes: (by) => {
    if (by === '') return
    set(({ shapes }) => ({ shapes: shapes.sortBy === by ? { sortBy: by, descending: !shapes.descending } : { sortBy: by, descending: true } }))
  },
  foldCard: (folded) => set({ cardFolded: folded ?? STARTS.cardFolded }),
  ask: (what) => set(({ asked }) => ({ asked: { what, tick: (asked?.tick ?? 0) + 1 } })),
}))

/* Whoever changes one of the remembered fields, and however, it is kept: the store is the one place that knows. */
useSimulate.subscribe((state, before) => {
  if (state.tab === before.tab && state.shapes === before.shapes && state.cardFolded === before.cardFolded) return
  saveJson(KEY, { tab: state.tab, shapes: state.shapes, cardFolded: state.cardFolded } satisfies Remembered)
})
