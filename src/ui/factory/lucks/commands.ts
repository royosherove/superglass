import { onlyIn } from '../../../commands/interface'
import { commandUnavailable } from '../../../commands/meta'
import type { CommandDef } from '../../../commands/meta'
import { getCommand, isEnabled } from '../../../commands/registry'
import { openScenario, useRun } from '../../../factory'
import { sayFilling, sayWhyNot } from '../../../factory/lucks'
import { useLucks } from '../../../factory/lucks/live'
import type { LuckWhich } from '../../../factory/lucks/choose'
import { useUI } from '../../../store/uiStore'
import { showLuck, tallyToChoose } from './show'

/**
 * The four commands of "which luck is on the stage" (the owner's feature "lucks"): the worst of the forty, the
 * typical one, the best, and the scenario's own. Commands of the AI factory interface with no chord (every chord
 * a view may use is taken); in Basic each is the other interface's. "The next" stays what it is: `run.again`.
 */

/** The command of each word a luck is shown by. */
export const LUCK_COMMANDS = {
  worst: 'run.luck.worst',
  typical: 'run.luck.typical',
  best: 'run.luck.best',
  own: 'run.luck.own',
} as const satisfies Record<Exclude<LuckWhich, number>, string>

/** Why a luck cannot be shown, where `run.again` can run. */
export const SAME_RUN = 'Every run comes out the same: nothing is left to chance'
/** With no count in, in another view: nothing of Simulate is on the screen there. */
export const NO_TALLY = 'The 40 runs are worked out in Simulate: open it first'
/**
 * With no count in, in Simulate itself, where nothing on the screen shows a count and so none is made:
 * the card's short form with a what-if on the stage, while the side panel shows another
 * tab. "More" on the card and the Simulate tab each show the count, and with it the commands run. It names the
 * two by the words on the screen, and it is short so that a row of the palette shows it whole: beside the
 * longest of the four titles a reason has about 300 px, and a sentence that also says why is cut there.
 */
export const NOT_IN_SIGHT = 'Press More on the card or open the Simulate tab first'
export const OWN_IS_SHOWN = 'The scenario’s own run is shown'

/**
 * Simulate's own "What if…". It opens its list at the card or in the Simulate tab, the two places that show a
 * count, so it is greyed exactly where neither has anything to show: while the interface is hidden, and on a
 * drawing where nothing takes part in a run. No count is made there either, and what that command says to do
 * first is what the four say: the registry is asked, as it is for `run.again`.
 */
const WHAT_IF = 'simulate.whatIf.new'

/**
 * Why no count is in, in Simulate itself, the first that holds, each in the words the app already has for it:
 * where "What if…" is greyed, its reason; where a count is refused, the card's line for it; while a count is
 * on its way, how far it is, as the card says it; else nothing on the screen shows a count (`unshown` in
 * `live.ts`), and the sentence names the two things that do.
 */
function noCountInSimulate(): string {
  const whatIf = getCommand(WHAT_IF)
  const itsReason = whatIf && !isEnabled(whatIf) ? commandUnavailable(WHAT_IF) : undefined
  if (itsReason !== undefined) return itsReason
  const { state, why, done, of } = useLucks.getState()
  // As a greyed row is written: with no full stop at its end.
  if (why !== null) return sayWhyNot(why).replace(/\.$/, '')
  if (state === 'filling') return sayFilling(done, of)
  return NOT_IN_SIGHT
}

/**
 * Why a luck cannot be shown now, the first that holds: where `run.again` is greyed, that
 * command's own reason (one piece of work, a tour, a recorded run); where every luck gives the same run; while
 * no count is in (in another view, that the forty are worked out in Simulate; in Simulate itself, why none is
 * in there); and, of the scenario's own luck, while it is on the stage. Undefined while it can.
 */
export function luckUnavailable(which: Exclude<LuckWhich, number>): string | undefined {
  const again = getCommand('run.again')
  if (again && !isEnabled(again)) return commandUnavailable('run.again') ?? NO_TALLY
  const { state, tally } = useLucks.getState()
  if (state === 'in' && tally !== null && tally.of > 0 && tally.same) return SAME_RUN
  if (tallyToChoose() === null) return useUI.getState().factoryView === 'simulate' ? noCountInSimulate() : NO_TALLY
  if (which === 'own' && useRun.getState().run?.seed === openScenario().clock.seed) return OWN_IS_SHOWN
  return undefined
}

function command(which: Exclude<LuckWhich, number>, title: string, hint: string): CommandDef {
  return {
    id: LUCK_COMMANDS[which],
    title,
    group: 'Factory',
    keywords: 'luck seed chance worst best typical median',
    run: () => {
      showLuck(which)
    },
    enabled: () => luckUnavailable(which) === undefined,
    meta: { hint, unavailable: () => luckUnavailable(which) },
  }
}

export function lucksCommands(): CommandDef[] {
  return onlyIn('factory', [
    command('worst', 'Show the worst of the 40 runs', 'The stage plays that run; the count stays as it is'),
    command('typical', 'Show the typical one of the 40 runs', 'The twentieth of the forty, from the worst'),
    command('best', 'Show the best of the 40 runs', 'The stage plays that run; the count stays as it is'),
    command('own', 'Go back to the scenario’s own run', 'The run this scenario ships with'),
  ])
}
