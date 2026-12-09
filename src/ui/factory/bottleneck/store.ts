import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { Kept } from '../../../factory/bottleneck'
import type { ID } from '../../../model/types'
import { browserKey, saveJson, savedFields } from '../../../store/browserMemory'

/**
 * What only the Bottleneck view needs to know (ai-factory-toc.md, T3.7, T5.4 and T5.6): the thing to try in
 * hand, those put aside for each scenario, what "Keep this change and look for the next bottleneck" kept and for which bottleneck, what
 * was last made the drawing's own, the card's fold, and which of the five the tab was asked to open. Nothing
 * here is in the document, and nothing here is undone.
 *
 * Read it with `useBottleneck`. A component folds the card and asks for a heading; everything else in it is
 * kept by `session.ts`, the one code path by which this view changes anything.
 *
 * Remembered in this browser, under `superglass.bottleneck`: what was put aside ("Not now" holds for this browser
 * and this scenario), what was kept, and the card's fold. The cursor, what was made the drawing's own, what was
 * asked and how the card stands while it is short by itself are the session's.
 */

/** One of the five things the theory does in order. */
export type Heading = 1 | 2 | 3 | 4 | 5

/**
 * What is noted of a keep: what the playbook reads (`Kept`, T9.2), and how many of the scenario's own changes the
 * keep added, so that "Remove the change that was kept last" drops all of them in one step.
 * Absent on a note of a build that did not count: taking back then drops one.
 */
export type KeptNote = Kept & { added?: number }

export interface BottleneckState {
  /**
   * The thing to try in hand, by scenario id: the id of an entry of the playbook, where a person moved the
   * list's cursor. Absent or null: the one the rule names (`inHand` of the view's pure half).
   */
  cursor: Record<ID, string | null>
  /** The things to try that were put aside, by scenario id. Remembered in this browser. */
  aside: Record<ID, readonly string[]>
  /** What "Keep this change and look for the next bottleneck" kept, by scenario id, the oldest first. Remembered in this browser, each with how many changes it added. */
  kept: Record<ID, readonly KeptNote[]>
  /** The thing to try last made the drawing's own in this session; null: none was. */
  adopted: string | null
  /** The card in its short form. It opens whole; from then on the fold is the person's. Remembered in this browser. */
  cardFolded: boolean
  /**
   * The card says that it would be short by itself as things stand: the whole card would not fit the stage and
   * would scroll (card/Card.tsx). It is what `foldCard` needs to know to give a person the other form than the
   * one they see.
   */
  cardLow: boolean
  /** The person asked for the whole card while it was short by itself: it stays whole until it fits again, or the dock is opened or closed. */
  cardUnfolded: boolean
  /** The heading of the tab that was asked to open. `tick` goes up with every asking, so the same one can be asked twice. */
  asked: { of: Heading; tick: number } | null

  /**
   * Folds the card to its short form, or unfolds it. Whoever flips the fold gets the other form than the one on
   * the stage: asked to fold a card that is short by itself, it is unfolded for now instead; unfolded while it
   * would be short by itself, it stays whole until it fits again, or the dock is opened or closed.
   */
  foldCard(folded: boolean): void
  /** The card says whether it would be short by itself as things stand. */
  noteCardLow(low: boolean): void
  /** Takes back that the whole card was asked for: it fits again, or the dock was opened or closed. */
  forgetUnfolded(): void
  /** Asks the tab to open one of the five. */
  ask(of: Heading): void
  /** Puts the list's cursor on a thing to try; null gives it back to the rule. */
  setCursor(scenario: ID, play: string | null): void
  /** "Not now": puts a thing to try aside for a scenario. Asked twice it is aside once. */
  putAside(scenario: ID, play: string): void
  /** Takes a thing to try out of those put aside. */
  takeUp(scenario: ID, play: string): void
  /** Notes what was kept, after what was kept before. */
  noteKept(scenario: ID, kept: KeptNote): void
  /** Forgets what was kept last for a scenario: it was taken back. */
  dropKept(scenario: ID): void
  /** Notes which thing to try was made the drawing's own; null: none. */
  noteAdopted(play: string | null): void
}

/** What is remembered in this browser, and under what (the specification's 2.9, as the chapter amends it). */
const KEY = browserKey('bottleneck')

type Remembered = Pick<BottleneckState, 'aside' | 'kept' | 'cardFolded'>

/** How many scenarios, and how many entries for each, are taken back from the browser: what is kept there is not ours to trust. */
const MOST_SCENARIOS = 64
const MOST_EACH = 64
const LONGEST_ID = 80
/** A scenario holds a hundred changes of its own at the most (`changes: 100` in the model's validate.ts): no keep added more. */
const MOST_ADDED = 100

const usable = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= LONGEST_ID

/** A table by scenario id as the browser kept it, each row read by `row`; what this build does not know is left out. */
function table<T>(saved: unknown, row: (value: unknown) => T | null): Record<ID, T> {
  const out: Record<ID, T> = {}
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return out
  for (const [id, value] of Object.entries(saved).slice(0, MOST_SCENARIOS)) {
    if (!usable(id) || !Object.hasOwn(saved, id)) continue
    const read = row(value)
    if (read !== null) out[id] = read
  }
  return out
}

function asideRow(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null
  const plays = [...new Set(value.filter(usable))].slice(0, MOST_EACH)
  return plays.length > 0 ? plays : null
}

function keptRow(value: unknown): readonly KeptNote[] | null {
  if (!Array.isArray(value)) return null
  const rows: KeptNote[] = []
  for (const one of value.slice(0, MOST_EACH)) {
    if (typeof one !== 'object' || one === null) continue
    const { play, for: at, ground, added } = one as Record<string, unknown>
    if (typeof ground !== 'string') continue
    const row: KeptNote = { play: usable(play) ? play : null, for: usable(at) ? at : null, ground }
    // How many changes the keep added: a whole number of one or more. Anything else is left out, and taking back drops one.
    if (typeof added === 'number' && Number.isInteger(added) && added >= 1 && added <= MOST_ADDED) row.added = added
    rows.push(row)
  }
  return rows.length > 0 ? rows : null
}

/** What this browser remembers, each field by itself: one that is missing, or that this build does not know, starts as new. */
function remembered(): Remembered {
  const kept: Remembered = { aside: {}, kept: {}, cardFolded: false }
  const saved = savedFields(KEY)
  if (saved === null) return kept
  const { aside, kept: rounds, cardFolded } = saved
  kept.aside = table(aside, asideRow)
  kept.kept = table(rounds, keptRow)
  if (typeof cardFolded === 'boolean') kept.cardFolded = cardFolded
  return kept
}

/** What the store holds beside its setters. */
export type BottleneckValues = Pick<BottleneckState, 'cursor' | 'aside' | 'kept' | 'adopted' | 'cardFolded' | 'cardLow' | 'cardUnfolded' | 'asked'>

/** The store as it is when the view is first opened in this browser session: what is remembered, and nothing in hand. */
export function initialBottleneck(): BottleneckValues {
  return { ...remembered(), cursor: {}, adopted: null, asked: null, cardLow: false, cardUnfolded: false }
}

const NONE: readonly never[] = Object.freeze([])

/** The things to try put aside for a scenario; the same empty list when there are none. */
export function asideFor(state: Pick<BottleneckState, 'aside'>, scenario: ID): readonly string[] {
  return state.aside[scenario] ?? NONE
}

/** What was kept for a scenario, the oldest first; the same empty list when nothing was. */
export function keptFor(state: Pick<BottleneckState, 'kept'>, scenario: ID): readonly KeptNote[] {
  return state.kept[scenario] ?? NONE
}

export const useBottleneck: UseBoundStore<StoreApi<BottleneckState>> = create<BottleneckState>()((set) => ({
  ...initialBottleneck(),
  foldCard: (folded) =>
    set(({ cardFolded, cardLow, cardUnfolded }) => {
      // Short by itself, and asked to fold: what the person sees is the short form, so they get the whole one.
      if (folded === true) return cardLow && !cardUnfolded && !cardFolded ? { cardUnfolded: true } : { cardFolded: true }
      return { cardFolded: false, cardUnfolded: cardLow ? true : cardUnfolded }
    }),
  noteCardLow: (low) => set(({ cardLow }) => (cardLow === (low === true) ? {} : { cardLow: low === true })),
  forgetUnfolded: () => set(({ cardUnfolded }) => (cardUnfolded ? { cardUnfolded: false } : {})),
  ask: (of) => set(({ asked }) => ({ asked: { of, tick: (asked?.tick ?? 0) + 1 } })),
  setCursor: (scenario, play) =>
    set(({ cursor }) => ((cursor[scenario] ?? null) === play ? {} : { cursor: { ...cursor, [scenario]: play } })),
  putAside: (scenario, play) =>
    set(({ aside }) => {
      const now = aside[scenario] ?? NONE
      return play === '' || now.includes(play) ? {} : { aside: { ...aside, [scenario]: [...now, play] } }
    }),
  takeUp: (scenario, play) =>
    set(({ aside }) => {
      const now = aside[scenario] ?? NONE
      if (!now.includes(play)) return {}
      const { [scenario]: _gone, ...rest } = aside
      const left = now.filter((one) => one !== play)
      return { aside: left.length > 0 ? { ...rest, [scenario]: left } : rest }
    }),
  noteKept: (scenario, kept) => set(({ kept: all }) => ({ kept: { ...all, [scenario]: [...(all[scenario] ?? NONE), kept].slice(-MOST_EACH) } })),
  dropKept: (scenario) =>
    set(({ kept: all }) => {
      const now = all[scenario] ?? NONE
      if (now.length === 0) return {}
      const { [scenario]: _gone, ...rest } = all
      return { kept: now.length > 1 ? { ...rest, [scenario]: now.slice(0, -1) } : rest }
    }),
  noteAdopted: (play) => set({ adopted: play }),
}))

/* Whoever changes one of the remembered fields, and however, it is kept: the store is the one place that knows. */
useBottleneck.subscribe((state, before) => {
  if (state.aside === before.aside && state.kept === before.kept && state.cardFolded === before.cardFolded) return
  saveJson(KEY, { aside: state.aside, kept: state.kept, cardFolded: state.cardFolded } satisfies Remembered)
})
