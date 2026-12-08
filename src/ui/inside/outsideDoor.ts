import type { ID } from '../../model/types'
import type { firstPressBy } from '../neighbours/secondPress'
import type { EndName } from './words'

/**
 * How the lists come by the going out of a diagram (`goOutside.ts`) without loading it themselves: the going
 * travels by the visited places, which listen to the whole app, and the lists are read by the stage's menu and
 * the panel, which are built to run without all that. The stage's layer of this feature
 * (`src/scene/inside/InsideLayer.tsx`) hands the going in while it is mounted, as it hands in the runtime's
 * graph (`graphDoor.ts`): a list about a connector of the diagram above is only shown while that layer draws
 * the rim. With no going handed in, a row that would leave does nothing.
 */

/** A way out: a connector of the diagram above, and the end of it that is at the shape the person came through. */
export interface OutsideWay {
  edgeId: ID
  end: EndName
}

/** A press of the pointer that made a going: its place, its time and what it was made on. */
export type OutsidePress = Parameters<typeof firstPressBy>[0]

type Going = (way: OutsideWay, from?: ID, press?: OutsidePress) => boolean

let going: Going | null = null

/** Hands in the going out of a diagram, or takes it back with null. */
export function registerGoOutside(go: Going | null): void {
  going = go
}

/** The press of the pointer that a click on a list's row is; none where a key or a program made the click (its `detail` is 0). */
export function pressOf(click: MouseEvent | undefined): OutsidePress | undefined {
  return click && click.detail > 0 ? click : undefined
}

/**
 * A row of a list was chosen that leaves the open diagram by `way`, by `click` where a pointer chose it. False
 * where nobody handed the going in, and where the going itself answers false.
 */
export function leaveByRow(way: OutsideWay, click: MouseEvent | undefined): boolean {
  return going?.(way, undefined, pressOf(click)) ?? false
}
