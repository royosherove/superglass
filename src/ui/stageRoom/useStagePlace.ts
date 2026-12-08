import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { room } from '../../scene/stageRoom/room'
import type { Hears, Room } from '../../scene/stageRoom/room'
import { watchSize } from '../../scene/stageRoom/sizes'
import type { Declared, Placed, RoomSize } from '../../stageRoom'

/** Shows an element in one of its sizes: a write to the page and nothing else (it runs inside the pass). */
export type Form = (element: HTMLElement) => void

/**
 * What a thing of the page says of itself to the stage's room: a declaration (src/stageRoom/types.ts) but for
 * its sizes, which are measured here, and in their place how each size is shown, the fullest first. A thing of
 * one size has one form that changes nothing.
 */
export interface StageThing extends Omit<Declared, 'sizes'> {
  forms: readonly [Form, ...Form[]]
  /** How it is shown folded, where it has such a form: the room gives it that form's place only where it has none at its own sizes. */
  folded?: Form
}

/** Every form of a thing, by the size the room names: its own, the fullest first, then the folded one. */
const formsOf = (thing: StageThing): readonly Form[] => (thing.folded ? [...thing.forms, thing.folded] : thing.forms)

/** A size the observer tells that is this near to the measured one is the measured one (`offsetWidth` is a whole number). */
const SAME_SIZE = 1

/** What a thing does besides standing where it is put, told the moment its place is written: null where it has nothing to stand at. */
export type PlaceHeard = (place: Placed | null) => void

export interface OnPage {
  /** The thing says what it is. Said as ANOTHER object it is measured anew (its contents may have changed, and so every size); the same object again costs nothing. */
  say: (thing: StageThing) => void
  leave: () => void
}

/**
 * One element of the page in the stage's room. Its sizes are HAD BEFORE THEY ARE NEEDED: every form is shown
 * once and measured when the thing speaks and when the browser tells another size than the measured one (the
 * text size of the interface), outside the pass. When the pass has its place, the place is written here with
 * no React render, in the pixels of the overlay it stands in: its transform, the form the room chose, and what
 * it was given for whoever holds the room against the page (`data-room`, `data-room-at`, `data-room-gave`).
 * A thing that has a folded form (`folded`) is measured in it too, and shows it where the room places it folded.
 * A thing the room hides for want of room says `data-room-gave="hide"` and has no `data-room-at`; a thing with
 * nothing to stand at (no selection on the stage) has neither. Its own sheet takes it out of sight: `heard` is
 * told every place, so the thing can say on the page what its sheet reads.
 */
export function thingOnPage(element: HTMLElement, into: Pick<Room, 'declare'> = room, heard?: PlaceHeard): OnPage {
  let said: StageThing | null = null
  let sizes: RoomSize[] = []
  let shown = 0
  let undeclare: (() => void) | null = null

  const write: Hears = (place, overlay) => {
    if (!said) return
    if (!place || place.hidden) {
      delete element.dataset.roomAt
      if (place) element.dataset.roomGave = place.gave
      else delete element.dataset.roomGave
      return
    }
    if (place.size !== shown) {
      shown = place.size
      formsOf(said)[shown](element)
    }
    const { x, y, width, height } = place.box
    // On whole pixels: a place that follows its anchor by a fraction of one would blur the thing's words.
    element.style.transform = `translate(${Math.round(x - overlay.x)}px, ${Math.round(y - overlay.y)}px)`
    element.dataset.roomAt = [x, y, width, height].map((px) => px.toFixed(1)).join(',')
    element.dataset.roomGave = place.gave
  }

  const placed: Hears = (place, overlay) => {
    write(place, overlay)
    if (said) heard?.(place)
  }

  const measure = (): void => {
    if (!said) return
    const { forms, folded, ...rest } = said
    const all = formsOf(said)
    shown = Math.min(shown, all.length - 1)
    sizes = all.map((show) => {
      show(element)
      return { width: element.offsetWidth, height: element.offsetHeight }
    })
    all[shown](element)
    const [fullest, ...smaller] = sizes.slice(0, forms.length)
    undeclare = into.declare({ ...rest, sizes: [fullest, ...smaller] }, placed, folded ? sizes[forms.length] : undefined)
  }

  const stopSizes = watchSize(element, (size) => {
    const measured = sizes[shown]
    if (measured && (Math.abs(size.width - measured.width) >= SAME_SIZE || Math.abs(size.height - measured.height) >= SAME_SIZE)) measure()
  })

  return {
    say(thing) {
      if (thing === said) return
      said = thing
      element.dataset.room = thing.id
      measure()
    },
    leave() {
      stopSizes()
      undeclare?.()
      said = null
      delete element.dataset.room
      delete element.dataset.roomAt
      delete element.dataset.roomGave
    },
  }
}

/**
 * THE ONE WAY A THING OF THE PAGE STANDS IN THE STAGE'S ROOM: it says what it is, and the room's one pass gives
 * it its place. The element must be absolutely positioned at the top left
 * of the stage's overlay. Nothing else may write its transform, and it never reads another thing's place.
 * ITS FORMS ARE SHOWN AND MEASURED ONCE FOR EACH `thing`: whoever calls keeps the same object (`useMemo`) while
 * what is in the element is the same, and makes it anew when its contents change.
 */
export function useStagePlace(ref: RefObject<HTMLElement | null>, thing: StageThing, heard?: PlaceHeard): void {
  const stands = useRef<{ element: HTMLElement; onPage: OnPage } | null>(null)
  const hears = useRef(heard)

  // A layout effect, so the thing has said its sizes before the browser first paints it. No dependency list: the
  // element may come to the ref, or be another, at any render; the same thing on the same element is two comparisons.
  useLayoutEffect(() => {
    hears.current = heard
    const element = ref.current
    if (stands.current && stands.current.element !== element) {
      stands.current.onPage.leave()
      stands.current = null
    }
    if (element && !stands.current) stands.current = { element, onPage: thingOnPage(element, room, (place) => hears.current?.(place)) }
    stands.current?.onPage.say(thing)
  })

  useLayoutEffect(
    () => () => {
      stands.current?.onPage.leave()
      stands.current = null
    },
    [],
  )
}
