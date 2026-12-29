import { selectedByGoing } from '../../commands/selectedByGoing'
import { bearerOf } from '../../hereMarker/place'
import type { Bearer } from '../../hereMarker/place'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { ringedForTheRoom } from '../../ui/find/go'
import { markerInUse } from '../../ui/settings/markerChoices'
import { pointedOut } from './pointOut'

/**
 * The item that bears the marker in a picture or a film: the neighbour that the hand pointed at in the card that a
 * recording shows with its hover (src/store/filmCardLaid.ts), and nothing else. Of the person at the page it asks
 * nothing.
 */
function bearerInFilm(): Bearer | null {
  const { filmShowsHover, filmCard } = useUI.getState()
  const neighbour = filmShowsHover ? (filmCard?.neighbour ?? null) : null
  return neighbour === null ? null : { id: neighbour, kind: 'shape', by: 'pointed' }
}

/** The item that bears the marker now: what another part of the app points out, what a going has just shown, what is selected, always or only while a going selected it, as the person chose (src/hereMarker/place.ts). */
export function bearerNow(): Bearer | null {
  const { selection, exporting } = useUI.getState()
  if (exporting) return bearerInFilm()
  return bearerOf({ pointedOut: pointedOut(), ringed: ringedForTheRoom(), ...selection, appears: markerInUse().appears, byGoing: selectedByGoing(selection) })
}

/** The gestures of a hand at work ON the item: the marker stands back from them. A shape that is moved or carried keeps its marker whole: it rides. */
const HANDS_AT_WORK: readonly GestureKind[] = ['connect', 'homeLoop', 'resize', 'rotate']
/** How strongly the marker is drawn while it stands back. */
export const STANDS_BACK = 1 / 3

/** How strongly the marker is drawn now: a third while a connector is drawn, a handle is pulled or a name is typed, whole again at the release and always in a film. */
export function strengthNow(): number {
  const { gesture, editing, exporting } = useUI.getState()
  if (exporting) return 1
  return editing !== null || (gesture !== null && HANDS_AT_WORK.includes(gesture)) ? STANDS_BACK : 1
}
