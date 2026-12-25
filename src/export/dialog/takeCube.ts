import type { Take } from '../../record/take'

/** What was found of a take: the panel asks at each of its drawings, and a take holds thousands of looks. */
const found = new WeakMap<Take, boolean>()

/**
 * True where a film of this take can show the view cube: the take stood in the 3D view at the press or at a
 * later look. Read from the take once; asked again, the answer is the one that was found.
 */
export function takeShowsCube(take: Take): boolean {
  let shows = found.get(take)
  if (shows === undefined) {
    shows = !take.look.flat || take.looks.some((look) => !look.is.flat)
    found.set(take, shows)
  }
  return shows
}
