import { useUI } from '../../../store/uiStore'
import type { AnyView, AppMode } from '../../../store/uiStore'
import { lookBegan, lookEnded } from '../../extend/look'

/**
 * "Look first" (the plan of "extend", section 3): a view that is offered is taken in for the look and opened,
 * its card under the band "Not added yet". What was open before is kept here, so that "Not now" gives the view
 * back and opens it again. One look at a time for an id; the host (./index.ts) says how a look is given back.
 *
 * The band carries the two answers, so the page's own card that offers the view steps back while a look is on:
 * it is told when one begins and when it ends (`lookBegan`, `lookEnded`), and each answer stands on the stage once.
 */

interface Look {
  /** The interface and the view that were open when the look began. */
  before: { appMode: AppMode; view: AnyView }
  /** Gives the view back: its row, its parts, what it laid on the stage. */
  giveBack: () => void
}

const looks = new Map<string, Look>()

export function isLooking(id: string): boolean {
  return looks.has(id)
}

/** Notes a look that began: what was open before it, and how the view is given back when it ends. */
export function beginLook(id: string, look: Look): void {
  looks.set(id, look)
  lookBegan(id)
}

/** The look is over because the view was added: it stays on the strip, and nothing is given back. */
export function adoptLook(id: string): void {
  looks.delete(id)
  lookEnded(id)
}

/**
 * Ends a look: the view is given back. `back`: the view that was open before the look is opened again (the
 * answer "Not now"); without it the person went somewhere themselves, and stays there. Nothing for an id that
 * is not looked at.
 */
export function endLook(id: string, how: { back?: boolean } = {}): void {
  const look = looks.get(id)
  if (!look) return
  looks.delete(id)
  lookEnded(id)
  const ui = useUI.getState()
  // First away from the view, then the view away: a view that is given back while it is the open one opens Build.
  if (how.back && ui.factoryView === id) {
    ui.setFactoryView(look.before.view)
    if (look.before.appMode !== useUI.getState().appMode) useUI.getState().setAppMode(look.before.appMode)
  }
  look.giveBack()
}

/** For tests: forgets every look without giving anything back. */
export function forgetLooks(): void {
  looks.clear()
}
