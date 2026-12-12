import { selectedByGoing } from '../../commands/selectedByGoing'
import { bearerOf } from '../../hereMarker/place'
import type { Bearer } from '../../hereMarker/place'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { ringedForTheRoom } from '../../ui/find/go'
import { markerInUse } from '../../ui/settings/markerChoices'
import { pointedOut } from './pointOut'

/** The item that bears the marker now: what another part of the app points out, what a going has just shown, what is selected, always or only while a going selected it, as the person chose (src/hereMarker/place.ts). */
export function bearerNow(): Bearer | null {
  const { selection } = useUI.getState()
  return bearerOf({ pointedOut: pointedOut(), ringed: ringedForTheRoom(), ...selection, appears: markerInUse().appears, byGoing: selectedByGoing(selection) })
}

/** The gestures of a hand at work ON the item: the marker stands back from them. A shape that is moved or carried keeps its marker whole: it rides. */
const HANDS_AT_WORK: readonly GestureKind[] = ['connect', 'homeLoop', 'resize', 'rotate']
/** How strongly the marker is drawn while it stands back. */
export const STANDS_BACK = 1 / 3

/** How strongly the marker is drawn now: a third while a connector is drawn, a handle is pulled or a name is typed, whole again at the release. */
export function strengthNow(): number {
  const { gesture, editing } = useUI.getState()
  return editing !== null || (gesture !== null && HANDS_AT_WORK.includes(gesture)) ? STANDS_BACK : 1
}
