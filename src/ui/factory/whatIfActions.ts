import { toast } from '../../commands/context'
import { openScenario } from '../../factory'
import type { Fix } from '../../factory/advice'
import type { ID, ScenarioChange, StationId } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * One action for two views (ai-factory-toc.md, T9.7): what Simulate and Bottleneck both do to the what-ifs of the
 * scenario in hand. A Try writes the scenario and never the drawing, and both views' Try is this one action, so
 * that no view imports another view's folder. The bodies are Simulate's session's own in this build: Simulate's
 * `index.ts` hands them in (`registerWhatIfActions`) once its folder has loaded, and both views call
 * `whatIfActions()`.
 */
export interface WhatIfActions {
  /**
   * The specification's 10.6, rules 1 and 2; one undo step. `alone`: a what-if of its own goes on the stage in
   * place of what is there (Bottleneck's Try); without it the changes join the what-if on the stage, as in
   * Simulate. At 24 what-ifs: the session's sentence, and nothing is tried.
   */
  tryChanges(changes: readonly ScenarioChange[], opts?: { name?: string; play?: string; alone?: boolean }): void
  /** "Prove it" (T5.5): each on the stage, run, off again; one with no `play` is taken out of the scenario again. One undo step in all. */
  tryTrials(asks: ReadonlyArray<{ name: string; changes: readonly ScenarioChange[]; play: string | null }>): Promise<void>
  /** Puts a what-if of the scenario on the stage; null: "No what-if". */
  putOnStage(id: ID | null): void
  stepWhatIf(by: 1 | -1): void
  dropWhatIf(id: ID): void
  /** Writes the what-if into the drawing: `WRITE_WHAT_IF_TITLE` of ./whatIfWords.ts is its name on screen. */
  adoptWhatIf(id: ID): void
  /** "Keep its changes in this scenario". */
  keepWhatIf(id: ID): void
  /** The × of the Load section and of "On top of:". */
  dropOwnChange(index: number): void
  /**
   * "Remove the change that was kept last": the newest `count` of the scenario's own changes,
   * dropped in ONE undo step. False, and nothing changed, where the scenario has fewer. The shell's own body
   * stands where a view hands in none (`WhatIfActionsHandedIn`).
   */
  dropOwnChanges(count: number): boolean
  sendStream(): void
  /** Selects a shape of the run and brings it into view; false for a shape that is gone. */
  selectStation(id: StationId): boolean
  applyFix(fix: Fix, at: StationId): void
  /**
   * Three more of the session's own, each optional: there where the view that
   * registered brings it, as Simulate does, and absent where it brings none, so who offers one asks first
   * (`whatIfActions().newWhatIf?.()`). "An empty what-if": a new one with no change, on the stage, its name
   * ready to type; nothing at 24 what-ifs.
   */
  newWhatIf?(): void
  /** Renames a what-if of the scenario in hand. A name of nothing but spaces is not a name: the old one stays. */
  nameWhatIf?(id: ID, name: string): void
  /** "Duplicate": a copy of a what-if of the scenario in hand, on the stage; nothing at 24 what-ifs. */
  copyWhatIf?(id: ID): void
  /**
   * The × beside each change of a what-if (ai-factory-toc.md, T3.4): takes the change
   * at `index` out of the what-if `whatIf` of the scenario in hand, in one undo step, as the × of Simulate's own
   * list does. Nothing for a what-if the scenario does not have and for an index that is none of its changes.
   * Optional, as the three above: there where the view that registered brings it, so who offers it asks first
   * (`whatIfActions().dropWhatIfChange?.(id, index)`).
   */
  dropWhatIfChange?(whatIf: ID, index: number): void
}

/** What every action says until Simulate has handed its own in: why nothing happened, and what to do. */
export const WHAT_IFS_NOT_READY = 'What-ifs are still loading. Try again in a moment.'

/**
 * What stands in until Simulate has registered: each action says why in a toast and changes nothing. No shape is
 * selected (false), and the trials are over at once. The four optional ones are among them, so that what
 * offers one before Simulate's folder has loaded says why too, and need not be drawn again when it has.
 */
const NOT_READY: Required<WhatIfActions> = {
  tryChanges: () => toast(WHAT_IFS_NOT_READY),
  tryTrials: async () => toast(WHAT_IFS_NOT_READY),
  putOnStage: () => toast(WHAT_IFS_NOT_READY),
  stepWhatIf: () => toast(WHAT_IFS_NOT_READY),
  dropWhatIf: () => toast(WHAT_IFS_NOT_READY),
  adoptWhatIf: () => toast(WHAT_IFS_NOT_READY),
  keepWhatIf: () => toast(WHAT_IFS_NOT_READY),
  dropOwnChange: () => toast(WHAT_IFS_NOT_READY),
  dropOwnChanges: () => {
    toast(WHAT_IFS_NOT_READY)
    return false
  },
  sendStream: () => toast(WHAT_IFS_NOT_READY),
  selectStation: () => {
    toast(WHAT_IFS_NOT_READY)
    return false
  },
  applyFix: () => toast(WHAT_IFS_NOT_READY),
  newWhatIf: () => toast(WHAT_IFS_NOT_READY),
  nameWhatIf: () => toast(WHAT_IFS_NOT_READY),
  copyWhatIf: () => toast(WHAT_IFS_NOT_READY),
  dropWhatIfChange: () => toast(WHAT_IFS_NOT_READY),
}

/**
 * The shell's own body of `dropOwnChanges`: the newest `count` of the own changes of the scenario in hand go in
 * one write of the document, which is one undo step. False, and nothing written, for a count that is no whole
 * number from 1 up, and where the scenario has fewer changes of its own (a built-in scenario has none).
 */
function dropNewestOwnChanges(count: number): boolean {
  if (!Number.isInteger(count) || count < 1) return false
  const scenario = openScenario()
  const own = Array.isArray(scenario?.changes) ? scenario.changes.length : 0
  if (own < count) return false
  const before = useDoc.getState().doc
  useDoc.getState().updateScenario(scenario.id, (draft) => {
    draft.changes.splice(draft.changes.length - count, count)
  })
  return useDoc.getState().doc !== before
}

/**
 * What a view hands in: the eleven actions of T9.7. `dropOwnChanges` may be left to the shell, whose own body
 * then stands (Simulate's session has none of its own in this build). The three optional ones and the × of
 * a change are handed on where the view brings them; the shell has no body of its own for them.
 */
export type WhatIfActionsHandedIn = Omit<WhatIfActions, 'dropOwnChanges'> & Partial<Pick<WhatIfActions, 'dropOwnChanges'>>

/** What was handed in, and the same with the shell's own `dropOwnChanges` where it brought none: made once a registration. */
let registered: { own: WhatIfActionsHandedIn; whole: WhatIfActions } | null = null

/**
 * Hands the actions in: Simulate's `index.ts` calls it with its session's own. Returns what takes them back; a
 * later registration is not undone by an earlier one's taking back.
 */
export function registerWhatIfActions(actions: WhatIfActionsHandedIn): () => void {
  const bringsAll = (one: WhatIfActionsHandedIn): one is WhatIfActions => typeof one.dropOwnChanges === 'function'
  registered = { own: actions, whole: bringsAll(actions) ? actions : { ...actions, dropOwnChanges: dropNewestOwnChanges } }
  return () => {
    if (registered?.own === actions) registered = null
  }
}

/**
 * The actions as they are now, for both views: ask each time and keep nothing, since they come when Simulate's
 * folder has loaded. Before that every action says why in a toast. What was handed in whole is handed on as it
 * is; the answer is the same object for as long as the registration stands.
 */
export function whatIfActions(): WhatIfActions {
  return registered?.whole ?? NOT_READY
}

/* ------------------------------------------------------------------ a thing to try, handed from view to view */

let taker: ((play: string) => void) | null = null

/**
 * Hands in what takes a thing to try in hand: Bottleneck's `index.ts` calls it with what
 * puts its playbook's cursor on that entry. Returns what takes it back; a later registration is not undone by
 * an earlier one's taking back, as for the what-ifs.
 */
export function registerPlayInHand(take: (play: string) => void): () => void {
  taker = take
  return () => {
    if (taker === take) taker = null
  }
}

/**
 * Takes a thing to try in hand, by its id (a finding's `play`): what Observe's "What to try" calls before it
 * opens Bottleneck, so that no view imports another view's folder. False while no view has registered: nothing
 * is taken, and nothing is said.
 */
export function takePlayInHand(play: string): boolean {
  if (!taker) return false
  taker(play)
  return true
}
