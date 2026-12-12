import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { afterUndo, noted, QUIET_MS, saying, withoutFlags, withoutGone } from '../flags/flagRules'
import type { Flag, Run } from '../flags/flagRules'
import { removedSaid } from '../flags/words'
import type { ArchDocument, ID } from '../model/types'
import { useUI } from './uiStore'

/**
 * The flags on what others changed, and this page's alone (an item wears its flag after
 * the change until it is clicked or the flags are cleared): the runs of outside changes
 * that still have a flag, by the drawing's `id`. In no document, no file and no Undo step, never sent to the
 * server, gone after a reload; each window has its own. The rules are ../flags/flagRules.ts: this keeps what
 * they answer.
 *
 * ONE DOOR IN: `noteOutsideChange`, called by the page's link to the workspace (../remote/sync.ts) with the two
 * versions of the file it holds when others changed it, before the person's own unsent work goes on top, and by
 * the tabs (../ui/docTabs/swap.ts) as a workspace diagram's tab comes back, with the copy that the tab kept. A
 * person's own change, their Undo and their unsent work never pass it.
 */

interface FlagsState {
  /** The runs that still have a flag or something removed to say, oldest first, by the drawing's id. */
  runs: Readonly<Record<ID, readonly Run[]>>
}

export const useFlags: UseBoundStore<StoreApi<FlagsState>> = create<FlagsState>()(() => ({ runs: {} }))

const NO_RUNS: readonly Run[] = []

function runsOf(drawing: ID): readonly Run[] {
  return useFlags.getState().runs[drawing] ?? NO_RUNS
}

/** Keeps a drawing's runs; a drawing with none left is forgotten. Runs that are the very ones kept change nothing. */
function keep(drawing: ID, runs: readonly Run[]): void {
  if (runs === runsOf(drawing)) return
  useFlags.setState((state) => {
    const { [drawing]: _old, ...rest } = state.runs
    return { runs: runs.length > 0 ? { ...rest, [drawing]: runs } : rest }
  })
}

/** The flags of some runs, in the order their changes arrived. */
export function flagsIn(runs: readonly Run[] | undefined): readonly Flag[] {
  return (runs ?? NO_RUNS).flatMap((run) => run.flags)
}

/** The flags that stand on a drawing, in the order their changes arrived. */
export function flagsOf(drawing: ID): readonly Flag[] {
  return flagsIn(runsOf(drawing))
}

/**
 * How many flags stand on a drawing: the one number the page says of it, wherever it says it. Asked with the
 * store's `runs`, so that who draws the number follows them as they change.
 */
export function flagCount(runs: FlagsState['runs'], drawing: ID): number {
  return flagsIn(runs[drawing]).length
}

const quiet = new Map<ID, ReturnType<typeof setTimeout>>()

/** Says what the drawing's runs removed, once, when they have been quiet for `QUIET_MS`: the names gathered in one message. */
function sayRemovedSoon(drawing: ID): void {
  clearTimeout(quiet.get(drawing))
  quiet.set(
    drawing,
    setTimeout(() => {
      quiet.delete(drawing)
      const { removed, runs } = saying(runsOf(drawing))
      if (removed.length === 0) return
      keep(drawing, runs)
      useUI.getState().toast(removedSaid(removed.map((flag) => flag.changed), removed[0].by))
    }, QUIET_MS),
  )
}

/**
 * Others changed the drawing from `before` (what the file and this page last agreed on) to `after` (the file
 * now): every item that differs wears a flag. `outside.by`: who, by the name the server gives; null where
 * nobody is named.
 */
export function noteOutsideChange(before: ArchDocument, after: ArchDocument, outside: { by: string | null }): void {
  keep(after.id, noted(runsOf(after.id), before, after, outside.by))
  sayRemovedSoon(after.id)
}

/** Takes the flags off some items of a drawing, by their keys (`flagKey`). */
export function clearFlag(drawing: ID, keys: readonly string[]): void {
  keep(drawing, withoutFlags(runsOf(drawing), new Set(keys)))
}

/** "Clear flags": takes every flag off a drawing, on and off the stage, and answers how many there were. */
export function clearFlags(drawing: ID): number {
  const count = flagsOf(drawing).length
  keep(drawing, [])
  return count
}

/** An Undo took the drawing from `was` to `now`: the flags of what it took back of others' changes go. */
export function dropUndoneFlags(was: ArchDocument, now: ArchDocument): void {
  keep(now.id, afterUndo(runsOf(now.id), was, now))
}

/** The drawing changed to `now`: the flags of shapes and connectors that are no longer in it go. */
export function dropFlagsOfGone(now: ArchDocument): void {
  keep(now.id, withoutGone(runsOf(now.id), now))
}
