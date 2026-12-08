import { shortcutLabel } from '../../commands/registry'
import { room } from '../../scene/stageRoom/room'
import type { RoomLast } from '../../scene/stageRoom/room'
import { sameData } from '../../scene/stageRoom/sameData'
import type { Placed, RoomBox, RoomPoint, RoomSaid } from '../../stageRoom'
import { HIDE_DOCK } from '../factory/shellWords'
import { SIDE_PANEL } from '../sidePanel/words'
import { STATUS_LINE } from './noRoomNotice'

/** A control by its own name, as a person finds it on the screen, with the key that does the same. */
function control(name: string, command: string): string {
  const key = shortcutLabel(command)
  return key ? `choose “${name}” (${key})` : `choose “${name}”`
}

/** What a person does to make room, for each thing the room may name. The room names only what is open (the one function's rule 5). */
const MAKES_ROOM: Record<RoomSaid['close'], () => string> = {
  dock: () => control(HIDE_DOCK, 'factory.dock'),
  sidePanel: () => control(SIDE_PANEL.hide, SIDE_PANEL.command),
  window: () => 'make the window larger',
}

/**
 * THE SENTENCE OF NO ROOM: what the app says where the stage has no place for the tools of a selection that is
 * clear of everything they must never lie on, not even for the one button they fold to. It says what happened
 * and the one thing that makes room, by the name the control has on the screen and its key.
 */
export function noRoomWords(said: RoomSaid): string {
  return `No room here for this selection’s tools. To make room, ${MAKES_ROOM[said.close]()}.`
}

/**
 * How long the room must have hidden a thing, never once giving it a place, before the sentence is said. A view
 * on its way passes through rooms that hide the tools and is told nothing of them: a shape that grows under the
 * wheel leaves no room over or under it some steps before the tools may stand on it (the one leave of
 * src/stageRoom/place.ts), and a panel that slides shut takes a place for a frame and gives it back. THE WAIT IS
 * OF A VIEW AT REST: it begins anew each time the selection is told elsewhere on the stage, so a view that glides
 * into such a room and out of it at the wheel's next step says nothing, however long the glide (in 3D about 250 ms
 * of a step, which with 100 ms of rest was longer than this).
 */
export const NO_ROOM_HOLDS_MS = 300

/** A selection this near, in px, to where it stood when the wait began stands where it stood: the view rests. */
const VIEW_RESTS_PX = 1

const SIDES = ['x', 'y', 'width', 'height'] as const

function restsAt(now: RoomBox | null, then: RoomBox | null): boolean {
  if (!now || !then) return now === then
  return SIDES.every((side) => Math.abs(now[side] - then[side]) < VIEW_RESTS_PX)
}

/** How the sentence comes on the screen and how it leaves it. */
export interface NoRoomVoice {
  say: (words: string) => void
  takeBack: (words: string) => void
}

/** Who says the sentence: told every place the room gives a thing, and told when the thing leaves the page. */
export interface NoRoomSayer {
  /** A place of the thing as the room's pass gave it: null where it has nothing to stand at. */
  placed: (place: Placed | null) => void
  /** The thing is off the page for something other than want of room: no sentence of no room is true of it. */
  away: () => void
}

/**
 * Says the sentence IN THE STAGE'S STATUS LINE, as its notice (noRoomNotice.ts; no box of it on the stage),
 * ONLY WHILE THE THING IS HIDDEN FOR WANT OF ROOM (never beside a thing that stands: whole,
 * on its shape, shorter, sent elsewhere or folded to one button). Told every place of a thing, it speaks once
 * that answer has held in a view at rest (`NO_ROOM_HOLDS_MS`): each time the thing goes from shown to hidden
 * or another selection finds no place, and at each press on the drawing that finds none. THE SENTENCE STANDS
 * FOR AS LONG AS THAT IS SO AND NO LONGER: the moment the thing stands again, for whatever selection, has
 * nothing to stand at or is `away`, it is taken back. Never for a view that moves or a press that ends.
 */
export function noRoomSayer(last: () => RoomLast | null = room.last, voice: NoRoomVoice = STATUS_LINE): NoRoomSayer {
  /** The selection it has spoken for since its thing last stood: until then, only a press makes it speak again. */
  let spokeFor: readonly string[] | null = null
  /** The press it last saw with the thing hidden. One press is one object of the room for as long as it holds. */
  let pressSeen: RoomPoint | null = null
  /** A sentence is owed: the thing went out of sight, or was pressed for while hidden, and nothing was said since. */
  let owes = false
  /** What the room said to close when it last hid the thing: null while the thing stands or has nothing to stand at. */
  let hidden: RoomSaid | null = null
  /** The selection the thing was last hidden for. */
  let hiddenFor: readonly string[] = []
  /** The sentence that is up by this sayer's word. */
  let up: string | null = null
  let holds: ReturnType<typeof setTimeout> | undefined
  /** Where the selection stood on the stage when the wait began. */
  let heldAt: RoomBox | null = null

  const selected = (): readonly string[] => last()?.input.selection?.ids ?? []

  const waitNoMore = (): void => {
    clearTimeout(holds)
    holds = undefined
  }

  /** The answer has held: said, unless the selection was let go or changed meanwhile with no pass to tell of it. */
  const speak = (): void => {
    holds = undefined
    if (!hidden || hiddenFor.length === 0 || !sameData(selected(), hiddenFor)) return
    owes = false
    spokeFor = hiddenFor
    up = noRoomWords(hidden)
    voice.say(up)
  }

  /** The thing stands, has nothing to stand at, or is not on the page to be spoken for: nothing is owed, and what was said is no longer so. */
  const nothingToSay = (): void => {
    waitNoMore()
    hidden = null
    owes = false
    spokeFor = null
    if (up !== null) voice.takeBack(up)
    up = null
  }

  return {
    placed(place) {
      const ids = selected()
      const pressed = last()?.input.pressed ?? null
      if (spokeFor !== null && !sameData(spokeFor, ids)) spokeFor = null
      hidden = place?.hidden ? place.said : null
      if (!hidden) {
        nothingToSay()
        return
      }
      hiddenFor = ids
      owes ||= spokeFor === null || (pressed !== null && pressed !== pressSeen)
      pressSeen = pressed
      if (!owes) return
      const at = last()?.input.selection?.box ?? null
      if (holds !== undefined && restsAt(at, heldAt)) return
      waitNoMore()
      heldAt = at
      holds = setTimeout(speak, NO_ROOM_HOLDS_MS)
    },
    away: nothingToSay,
  }
}

/**
 * THE APP'S ONE SAYER. Its memory is not the bar's: the bar over a selection is taken off the page and made anew
 * (ui/SelectionToolbar.tsx), and what was said for one bar is taken back for the next.
 */
export const noRoom: NoRoomSayer = noRoomSayer()
