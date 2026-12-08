import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { ID } from '../../../../model/types'
import { seenWith } from './model'
import type { Of, PlaysRow, SeenOffer } from './model'

/**
 * What only the side tab "Bottleneck" knows of itself (ai-factory-toc.md, T3.4): which of the five a person
 * folded or unfolded by hand, which lists are unfolded, the row whose number has the keyboard, the what-if whose
 * name is being typed, and that the picker was asked for. The session's: nothing here is kept in the browser or
 * in the document, and nothing here is undone. What is in hand, what was put aside and what was kept are the view's store's (../store.ts).
 */
export interface TabOwnState {
  /** The headings a person folded or unfolded by hand, by scenario id. Absent: as the rule has it (the one in hand is open). */
  folds: Record<ID, Partial<Record<Of, boolean>>>
  /** The headings whose "do not fit here" is unfolded. */
  misfits: Partial<Record<Of, boolean>>
  /** Every finding is listed under "Worth a look", not the first six. */
  all: boolean
  /** "What these numbers cannot tell you" is unfolded. */
  cannot: boolean
  /** The thing to try whose number has the keyboard ("Change the number this sets"); null: none. */
  editing: string | null
  /** Goes up each time the picker "Choose something to try…" is asked for. */
  picker: number
  /** The what-if under "Other what-ifs" whose name is being typed ("Rename", and the one "An empty what-if" has just made); null: none. */
  renaming: ID | null

  /** A press on a heading: folds it or unfolds it, whatever the rule would do. */
  setFold(scenario: ID, of: Of, open: boolean): void
  showMisfits(of: Of, open: boolean): void
  showAll(all: boolean): void
  showCannot(open: boolean): void
  edit(play: string | null): void
  askPicker(): void
  rename(whatIf: ID | null): void
}

export const useTab: UseBoundStore<StoreApi<TabOwnState>> = create<TabOwnState>()((set) => ({
  folds: {},
  misfits: {},
  all: false,
  cannot: false,
  editing: null,
  picker: 0,
  renaming: null,
  setFold: (scenario, of, open) => set(({ folds }) => ({ folds: { ...folds, [scenario]: { ...folds[scenario], [of]: open } } })),
  showMisfits: (of, open) => set(({ misfits }) => ({ misfits: { ...misfits, [of]: open } })),
  showAll: (all) => set({ all }),
  showCannot: (open) => set({ cannot: open }),
  edit: (play) => set({ editing: play }),
  askPicker: () => set(({ picker }) => ({ picker: picker + 1 })),
  rename: (whatIf) => set({ renaming: whatIf }),
}))

const NO_FOLDS: Partial<Record<Of, boolean>> = Object.freeze({})

/** What a person folded or unfolded by hand in a scenario; the same empty table when nothing was. */
export function foldsFor(state: Pick<TabOwnState, 'folds'>, scenario: ID): Partial<Record<Of, boolean>> {
  return state.folds[scenario] ?? NO_FOLDS
}

/** What the things to try last offered, by scenario id: the session's memory of the tab, outside the store since nothing draws from a change of it alone. */
const seenBy = new Map<ID, Readonly<Record<string, SeenOffer>>>()
const NOTHING_SEEN: Readonly<Record<string, SeenOffer>> = Object.freeze({})

/**
 * What the things to try of a scenario have offered so far in this session, with what they offer now added
 * (`seenWith`): a row whose own what-if is on the stage (`staged`) says why it was tried and what to watch from
 * it, and what that thing offers on that run is not taken for it.
 */
export function seenOffers(scenario: ID, rows: readonly PlaysRow[], staged: ID | null = null): Readonly<Record<string, SeenOffer>> {
  const next = seenWith(seenBy.get(scenario) ?? NOTHING_SEEN, rows, staged)
  seenBy.set(scenario, next)
  return next
}

/** Forgets what was offered. For tests. */
export function resetSeenOffers(): void {
  seenBy.clear()
}
