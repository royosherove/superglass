import type { Take } from '../../record/take'

/** What was found of a take: the panel asks at each of its drawings, and a take holds thousands of states. */
const found = new WeakMap<Take, boolean>()

/**
 * True where a film of this take can show a grid: its drawing showed its grid at the press or in a later state.
 * Read from the take once; asked again, the answer is the one that was found.
 */
export function takeShowsGrid(take: Take): boolean {
  let shows = found.get(take)
  if (shows === undefined) {
    shows = take.drawing.settings.showGrid || take.states.some((state) => state.is.settings.showGrid)
    found.set(take, shows)
  }
  return shows
}
