import { vi } from 'vitest'
import { drawApart, rasterOf } from '../drawn'
import { ASK_MS, PAUSE_MS, ROOMS } from '../room/client'
import type { Holds, LaysRoom, Span } from '../room/client'
import { HOLD_MS } from '../room/page'
import type { Ask } from '../room/page'
import { DRAWN } from './browserImages'

/** What a canvas that holds a room's bytes writes itself out as, in a case: a PNG of one pixel. */
export const ROOM_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

/** What such a canvas writes itself out as where a JPEG is asked of it: the head of a JPEG and nothing more. */
export const ROOM_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2Q=='

/** What a case says of the pixels that a room draws from now on: opaque, as a picture on a ground of its own; else see-through, as a room's empty bytes are. */
export interface RoomDraws {
  opaque: boolean
}

/** A room that a case laid in the place of a frame. It says nothing by itself: the case says each of its words. */
export interface StoodIn {
  /** Every word that the page said to the room, in order. */
  asks: Ask[]
  /** How often the room was taken out. */
  takenOut: number
  /** The room says a word over its port. */
  says: (word: unknown) => void
  /** The room answers the last ask that it was handed, under that ask's number. */
  answers: (word: object) => void
}

/** The frames of a page, stood in for, with the case's own clock. */
export interface StoodInRooms {
  /** What lays a room. */
  lay: LaysRoom
  /** What holds the page's own thread: the case's clock passes the time, and nothing runs meanwhile. */
  hold: Holds
  /** Every hold of the page's own thread, in order. */
  holds: Span[]
  /** Every room that was laid. */
  rooms: StoodIn[]
  clock: ReturnType<typeof steppedClock>
  /** The room says that it hears, and its hold stands together with the page's for so long: for nearly all of it unless the case says otherwise. */
  holdsTogether: (room: StoodIn, ms?: number) => Promise<void>
  /** The room says that it hears, and holds once the page's hold has ended, as a frame on the page's own thread does. */
  holdsOnThePage: (room: StoodIn) => Promise<void>
  /** The room answers its last ask, and the page takes its turn. */
  answers: (room: StoodIn, word: object) => Promise<void>
  /** The pause passes after which a page where a room has proved itself asks the next room. */
  thePausePasses: () => Promise<void>
  /** In such a page the rooms from this one on fail their proofs one after the other, each laid once the pause before it has passed. */
  laterRoomsFail: (first: number) => Promise<void>
  /** The room that is laid as the `count`th of the case proves itself apart; answers it. */
  standsApart: (count: number) => Promise<StoodIn>
  /** The frames of the page fail their proofs one after the other, as frames on the page's own thread do: the page then has no room apart. */
  noneStandsApart: () => Promise<void>
  /**
   * The room draws the picture that it was handed last: it says the size `natural`, then hands over bytes of the size
   * that the page asks of it. With `upTo`, a room that draws so many pixels a side in its time and no more: asked
   * for a longer side it hands over nothing, and the case passes the room's time.
   */
  draws: (room: StoodIn, natural?: { width: number; height: number }, upTo?: number) => Promise<void>
  /**
   * The room draws the picture that it was handed last and packs its pixels: it says the size `natural`, then hands
   * over, for the size that the page asks of it, colours of so many bytes and a mask of so many, or no mask as for
   * a drawing without a see-through pixel. The bytes are a case's own: nothing unpacks them.
   */
  drawsPacked: (room: StoodIn, natural?: { width: number; height: number }, parts?: { colours: number; mask: number | null }) => Promise<void>
  /** The page takes its turns until so many rooms were laid: a file is read before it is asked of a room. */
  laid: (rooms: number) => Promise<void>
  /** The page takes its turns until what a case waits for has ended; answers it. */
  ended: <Waited>(waited: Promise<Waited>) => Promise<Waited>
}

/** The most turns that a case waits for a thing that takes none of the case's time: a file's bytes, an answer that is on its way. */
const TURNS = 300

/** Stands in for the frames of a page and steps the case's clock (`steppedClock` says what takes it down). */
export function standInRooms(): StoodInRooms {
  const clock = steppedClock()
  const rooms: StoodIn[] = []
  const lay: LaysRoom = (hear) => {
    const room: StoodIn = {
      asks: [],
      takenOut: 0,
      says: hear,
      answers: (word) => hear({ ...word, n: room.asks[room.asks.length - 1].n }),
    }
    rooms.push(room)
    return {
      say: (ask) => room.asks.push(ask),
      takeOut: () => {
        room.takenOut += 1
      },
    }
  }
  const answers = async (room: StoodIn, word: object): Promise<void> => {
    room.answers(word)
    await clock.turn()
  }
  const holds: Span[] = []
  const hold: Holds = (ms) => {
    const from = Date.now()
    vi.setSystemTime(from + ms)
    const held = { from, to: from + ms }
    holds.push(held)
    return held
  }
  /** The room says that it hears; the page then holds, and the room answers with a hold that began so long after the page's. */
  const holdsAfter = async (room: StoodIn, ms: number): Promise<void> => {
    await clock.turn()
    await answers(room, { here: true })
    const { from } = holds[holds.length - 1]
    await answers(room, { from: from + ms, to: from + ms + HOLD_MS })
  }
  const thePausePasses = async (): Promise<void> => {
    clock.goesOn(PAUSE_MS)
    await clock.turn()
  }
  const laterRoomsFail = async (first: number): Promise<void> => {
    for (let room = first; room < first + ROOMS; room += 1) {
      await holdsAfter(rooms[room], HOLD_MS)
      await thePausePasses()
    }
  }
  /** The page takes a turn, a few hundred at the most, until `there` says that what is waited for is there. */
  const turnsUntil = async (there: () => boolean): Promise<void> => {
    for (let turn = 0; !there() && turn < TURNS; turn += 1) await clock.turn()
  }
  const laid = (count: number): Promise<void> => turnsUntil(() => rooms.length >= count)
  const ended = async <Waited>(waited: Promise<Waited>): Promise<Waited> => {
    let over = false
    const settle = (): void => {
      over = true
    }
    waited.then(settle, settle)
    await turnsUntil(() => over)
    return waited
  }
  const standsApart = async (count: number): Promise<StoodIn> => {
    await laid(count)
    await holdsAfter(rooms[count - 1], 1)
    return rooms[count - 1]
  }
  const noneStandsApart = async (): Promise<void> => {
    for (let count = 1; count <= ROOMS; count += 1) {
      await laid(count)
      await holdsAfter(rooms[count - 1], HOLD_MS)
    }
  }
  const draws = async (room: StoodIn, natural = { width: 48, height: 24 }, upTo = Infinity): Promise<void> => {
    await answers(room, natural)
    const { width, height } = room.asks[room.asks.length - 1] as Extract<Ask, { width: number }>
    if (Math.max(width, height) <= upTo) await answers(room, { width, height, pixels: new ArrayBuffer(width * height * 4) })
  }
  const drawsPacked = async (room: StoodIn, natural = { width: 48, height: 24 }, { colours, mask } = { colours: 12, mask: 8 as number | null }): Promise<void> => {
    await answers(room, natural)
    const { width, height } = room.asks[room.asks.length - 1] as Extract<Ask, { width: number }>
    await answers(room, { width, height, colours: new ArrayBuffer(colours), mask: mask === null ? null : new ArrayBuffer(mask) })
  }
  return { lay, hold, holds, rooms, clock, answers, thePausePasses, laterRoomsFail, laid, ended, standsApart, noneStandsApart, draws, drawsPacked, holdsTogether: (room, ms = HOLD_MS - 1) => holdsAfter(room, HOLD_MS - ms), holdsOnThePage: (room) => holdsAfter(room, HOLD_MS) }
}

/**
 * Makes the realm of a case a page in which a room gave these pictures up: the room is switched on with frames
 * that are stood in for, and each picture's room proves itself apart and never answers for it. From then on the
 * realm's place asks those frames, which no case answers. The clock is the case's own again when it has ended.
 */
export async function givenUpByARoom(...addresses: string[]): Promise<void> {
  const stoodIn = standInRooms()
  drawApart(stoodIn.lay, stoodIn.hold)
  for (const [at, address] of addresses.entries()) {
    const asked = rasterOf(address, () => ({ width: 1, height: 1 }))
    await stoodIn.laid(at + 1)
    await stoodIn.holdsTogether(stoodIn.rooms[at])
    stoodIn.clock.goesOn(ASK_MS)
    await asked
  }
  vi.useRealTimers()
}

/**
 * The case's own clock, stepped by the case: no case waits for a real second. `goesOn` passes time as a free page
 * sees it, with every timer that falls due; `atWork` passes it as a page sees it whose own thread is held for so
 * long: the wall's clock goes on, no timer of the page has its turn meanwhile, and when the work ends the one
 * that is due first has its turn, once (by this clock when what it had left has passed as well: a step of the
 * room's clock at the most). `turn` gives the page a turn, in which what waits for an answer goes on.
 * `vi.useRealTimers()` takes it down.
 */
function steppedClock(): { goesOn: (ms: number) => void; atWork: (ms: number) => void; turn: () => Promise<void> } {
  vi.useFakeTimers()
  return {
    goesOn: (ms) => {
      vi.advanceTimersByTime(ms)
    },
    atWork: (ms) => {
      vi.setSystemTime(Date.now() + ms)
      vi.advanceTimersToNextTimer()
    },
    turn: async () => {
      await vi.advanceTimersByTimeAsync(0)
    },
  }
}

/**
 * A task of the page, posted now as a page posts one to itself: it runs when the page next has a turn, whatever
 * the case's clock says. What a case posts while the place writes a picture shows whether the page had a turn
 * before the next writing.
 */
export function postedByThePage(runs: () => void): void {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => {
    port1.close()
    runs()
  }
  port2.postMessage(null)
}

/**
 * Stands in for the canvases of a page in which rooms draw. A canvas holds a room's pixels once it was handed a
 * room's bytes, or once such a canvas was drawn on it (the place draws a room's canvas down and writes that). It
 * says of its pixels what `draws` says: see-through unless the case makes them opaque. It writes itself out as
 * `ROOM_PNG`, as `ROOM_JPEG` where a JPEG is asked, or as `writes` answers for its size and the type asked: a
 * case's long writing. Any other canvas writes itself as the page's own drawing does (`DRAWN` of
 * ./browserImages.ts). Laid after `standInImages`, whose pen it replaces, and taken down as that is. Answers what
 * the case turns to say what the rooms draw from then on.
 */
export function standInRoomCanvases(writes?: (pixels: { width: number; height: number }, type: string) => string): RoomDraws {
  standInPen()
  const draws: RoomDraws = { opaque: false }
  const fromARoom = new WeakSet<object>()
  const penOf = function (this: HTMLCanvasElement): unknown {
    return {
      putImageData: () => fromARoom.add(this),
      drawImage: (source: object) => {
        if (fromARoom.has(source)) fromARoom.add(this)
      },
      fillRect: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, draws.opaque || !fromARoom.has(this) ? 255 : 0]) }),
    }
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(penOf as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement, type = 'image/png') {
    if (!fromARoom.has(this)) return DRAWN
    return writes?.({ width: this.width, height: this.height }, type) ?? (type === 'image/jpeg' ? ROOM_JPEG : ROOM_PNG)
  })
  return draws
}

/**
 * Stands in for the canvas of a page in a DOM that has none: answers the mock that every pen is asked to put
 * handed bytes with. `vi.unstubAllGlobals()` and `vi.restoreAllMocks()` take it down.
 */
export function standInPen(): ReturnType<typeof vi.fn> {
  class StandInImageData {
    data: Uint8ClampedArray
    width: number
    height: number
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data
      this.width = width
      this.height = height
    }
  }
  vi.stubGlobal('ImageData', StandInImageData)
  const putImageData = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData } as unknown as CanvasRenderingContext2D)
  return putImageData
}
