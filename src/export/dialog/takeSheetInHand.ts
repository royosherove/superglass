import { countAt } from '../../record/take'
import type { Take } from '../../record/take'
import { layerAt } from '../../record/takeLayer'
import { sheetStanding } from '../../scene/stage/sheets/surface'

/** What was found of a take: the panel asks at each of its drawings, and a take holds thousands of states. */
const found = new WeakMap<Take, boolean>()

/** Whether the picture of the film at `ms` draws the frame of the layer in hand: a sheet of that layer stands in the 3D view. */
function frameStandsAt(take: Take, ms: number): boolean {
  const layer = layerAt(take, ms)
  if (layer === null) return false
  const looks = countAt(take.looks, ms)
  if ((looks === 0 ? take.look : take.looks[looks - 1].is).flat) return false
  const states = countAt(take.states, ms)
  return sheetStanding(states === 0 ? take.drawing : take.states[states - 1].is, layer) !== null
}

/**
 * True where a film of this take can show which layer was in hand: at some moment of it the view was the 3D view
 * and the layer in hand had a sheet there. It is asked at the press and at each moment at which the layer, the
 * way of looking or the drawing changed. Read from the take once; asked again, the answer is the one that was found.
 */
export function takeShowsSheetInHand(take: Take): boolean {
  let shows = found.get(take)
  if (shows === undefined) {
    const holds = take.layer ?? []
    shows = holds.length > 0 && [{ ms: 0 }, ...holds, ...take.looks, ...take.states].some(({ ms }) => frameStandsAt(take, ms))
    found.set(take, shows)
  }
  return shows
}
