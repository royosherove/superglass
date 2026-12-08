import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { WATCH_WINDOW } from '../../factory/words/watch'
import { useUI } from '../../store/uiStore'
import { pausedAtStop, putWatchAway, showWatch, watchInSight } from './windowKept'

export const WATCH = 'debug.watch'
export const WATCH_AWAY = 'debug.watchAway'

/** Why "Watch this stop" cannot run; undefined while it can: a run is paused at its stop, the window is not in sight and nobody presents. */
function whyNoWatch(): string | undefined {
  const { cannot } = WATCH_WINDOW.show
  if (!pausedAtStop()) return cannot.noStop
  if (useUI.getState().presenting) return cannot.presenting
  return watchInSight() ? cannot.inSight : undefined
}

/** Why "Put the watch window away" cannot run; undefined while the window is in sight. */
function whyNotAway(): string | undefined {
  return watchInSight() ? undefined : WATCH_WINDOW.away.cannot
}

/**
 * The watch window's two commands (the window is a debugger's watch window, for a run at a stop):
 * `debug.watch` brings it at a stop, and from then at every later stop; `debug.watchAway` puts it away, as its x
 * does. Each can run where the other cannot, so who types "watch" is handed the one
 * that will do something. AI factory's alone, and no key.
 */
export function watchCommands(): CommandDef[] {
  const { show, away } = WATCH_WINDOW
  return onlyIn('factory', [
    { id: WATCH, title: show.title, group: 'Factory', keywords: show.keywords, run: showWatch, enabled: () => whyNoWatch() === undefined, meta: { unavailable: whyNoWatch } },
    { id: WATCH_AWAY, title: away.title, group: 'Factory', keywords: away.keywords, run: putWatchAway, enabled: () => whyNotAway() === undefined, meta: { unavailable: whyNotAway } },
  ])
}
