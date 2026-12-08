import { factoryGraph, openScenario, useRun } from '../../../factory'
import { lucksText, namerOf, pairOf, sayPair } from '../../../factory/lucks'
import type { LuckTally } from '../../../factory/lucks'
import { luckFor } from '../../../factory/lucks/choose'
import type { LuckWhich } from '../../../factory/lucks/choose'
import { useLucks } from '../../../factory/lucks/live'
import type { LucksState } from '../../../factory/lucks/live'

/**
 * Which luck is on the stage (the owner's feature "lucks"): "Other luck" as a way to LOOK at one of the forty.
 * `showLuck` is the one function every button, row and command calls. It asks for no count: the forty are the
 * same forty whichever of them is on the stage, and the run on the stage stays one luck.
 */

/**
 * The count a luck is chosen from: the forty of the load on the stage, once they are in. Null while none is in
 * (another view, the count on its way, one piece of work) and where every luck gives the same run: there is
 * nothing to choose then.
 */
export function tallyToChoose(state: Pick<LucksState, 'state' | 'tally'> = useLucks.getState()): LuckTally | null {
  const { tally } = state
  return state.state === 'in' && tally !== null && tally.of > 0 && !tally.same ? tally : null
}

/** The same for a component: it draws again when the count lands, goes or changes. */
export function useTallyToChoose(): LuckTally | null {
  const state = useLucks((s) => s.state)
  const tally = useLucks((s) => s.tally)
  return tallyToChoose({ state, tally })
}

/**
 * True while a count's sentence stands on the card: the count that is in, or the last one, which stands muted
 * while the next is worked out. What the card says about few pieces of work ("other luck changes this a good
 * deal") is then said by the count itself and gives way, without coming back for the moment a count is made anew.
 */
export function useLucksCounted(): boolean {
  const state = useLucks((s) => s.state)
  const tally = useLucks((s) => s.tally)
  const last = useLucks((s) => s.last)
  const shown = state === 'in' ? tally : state === 'filling' ? last : null
  return shown !== null && shown.of > 0 && !shown.same
}

/**
 * Puts a luck on the stage: the worst of the forty, the typical one, the best, the scenario's own, or one by its
 * number. The order is the tally's own. The run is worked out again with that luck and the playhead stays; no
 * count is made again. False, and nothing done, while no count is in.
 */
export function showLuck(which: LuckWhich): boolean {
  const seed = luckFor(tallyToChoose(), which, openScenario().clock.seed)
  if (seed === null) return false
  useRun.getState().rerun({ seed })
  return true
}

/**
 * The count as the block of a copied text (`lucksText`: "Over 40 runs (1 to 40): …"), for the run on the
 * stage; with a what-if on the stage the pair's sentence is its second line, as a run's text from the server
 * has it. Nothing while no count is in: the text is then what it always was. And nothing while a what-if is on
 * the stage and the forty with none are still worked out: the block is whole or it is not there, so that two
 * copies of one card a moment apart never differ by a line that was still to come.
 */
export function lucksBlock(): { lucks?: string } {
  const { state, tally, without } = useLucks.getState()
  const run = useRun.getState().run
  if (state !== 'in' || tally === null || tally.of === 0 || !run) return {}
  if (run.whatIf !== undefined && without === null && !tally.same) return {}
  const graph = factoryGraph()
  const name = namerOf(graph)
  const block = lucksText({ tally, scenario: openScenario(), graph, name, stage: run.seed }).split('\n')
  if (run.whatIf !== undefined && without !== null && !tally.same) {
    const pair = pairOf(tally, without)
    const said = pair === null ? null : sayPair(pair, without, name)
    if (said !== null) block.splice(Math.min(2, block.length), 0, `- ${said}`)
  }
  return { lucks: block.join('\n') }
}
