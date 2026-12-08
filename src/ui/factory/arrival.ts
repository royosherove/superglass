import { firstTaken } from '../../extend/start'
import type { Taken } from '../../extend/taking'
import { useUI } from '../../store/uiStore'

/**
 * The line an added member says when it comes into the running app: one toast, so that a person who pressed one
 * button is told where what they added is. Said for whatever comes in after the first taking is over (a
 * person's own adding, a switch on, a put back, a change); never at the app's start, where what was added
 * before is simply there, and never while the interface is Basic: the line names a place of AI factory (Build's
 * list), and Basic stays as it is whatever another tab or the agent adds. `line` is asked only when it is said:
 * nothing is worked out for a start.
 *
 * It answers what the member's taker answers: `taken`, once the line is said. A line that cannot be said gives
 * the member back and throws on, because a taker that throws has taken nothing in (src/extend/taking.ts): the
 * shelf then says why the member is not shown, and nothing stays in force that "Take out" could not reach.
 */
export function sayOnArrival(taken: Taken, line: () => string): Taken {
  if (!firstTaken() || useUI.getState().appMode !== 'factory') return taken
  try {
    useUI.getState().toast(line())
  } catch (error) {
    taken.giveBack()
    throw error
  }
  return taken
}
