/*
 * THE PAGE'S END OF THE ROOM: a hidden, sandboxed frame of the page's own text (./page.ts) in which an SVG picture
 * is drawn apart from the page. The page is handed the finished pixels, or a word that says why there are none.
 *
 * The rules of this file:
 * 1. ONE ROOM. A second sandboxed frame would share the room's process and keep its work going after the room was
 *    taken out. A room is laid when a picture is asked and none stands, and let go when nothing waits.
 * 2. THE ROOM PROVES ITSELF BEFORE IT IS HANDED A PICTURE. A page cannot ask a browser where a frame runs, so the
 *    two hold their threads at the same time. When the room has said that it hears, the page asks it to hold and
 *    at once holds its own thread; the room holds its own on hearing the ask, and says when its hold began and
 *    ended. Both read the system's clock, which is one for every process. Where the two holds stood together for
 *    half their time, the room stands apart. A frame on the page's own thread cannot pass: it hears nothing until
 *    the page's hold has ended, so its hold begins after it. A page that is at work cannot fail by its work: its
 *    own work is its hold, and the proof's bound of time is counted in the page's own turns (rule 5). A room that
 *    answers waits for no timer, which a browser slows in a page that is out of sight. A page out of sight was
 *    seen by nobody.
 * 3. A PROOF THAT FAILED IS NOT THE LAST WORD. The picture is asked of the next room by itself, of a few rooms at
 *    the most. Where none of them proved itself, a page in which no room ever did draws as it did without a room,
 *    behind the same count, and lays no frame again. A page in which one did waits a pause before each next room,
 *    since what kept a room from its turn may pass; where they all failed it leaves the picture not drawn, and
 *    the next picture is asked of new rooms.
 * 4. A PICTURE IS HANDED OVER AS IT WAS COUNTED: its address, to the character, over the port. No byte of it is
 *    written into the frame's text, and nothing but the port goes to the frame's window.
 * 5. A PICTURE HAS A BOUND OF TIME, AND SO HAS A PROOF, COUNTED IN THE PAGE'S OWN TURNS. The page hears a room
 *    only in a turn of its own thread. So a clock runs in steps, and a step is set when the thread came to the
 *    one before: a page at work stops its clocks, and hears what the room said meanwhile before the next step,
 *    since a browser serves an answer that waits before a timer that fell due after it. On a free page the
 *    steps are two seconds. A picture's clock also passes at a step that comes ten seconds after the picture
 *    was handed over, from the third step on, so that a page of long tasks does not keep a picture in its room
 *    for twenty of them. When a picture's clock passes, the room is taken out, which ends its work, and the
 *    picture is kept with the word, by its address and by the bytes that the count reads out of it: asked
 *    again, under that address or under another that holds the same bytes, it is answered at once and nothing
 *    is posted.
 * 6. ONE PICTURE AT A TIME, as the place asks them (../drawn.ts): the room holds one picture, and one answer is
 *    waited for.
 * 7. THE ROOM IS BELIEVED NOTHING once it holds a picture: an answer is held to its form (whole numbers, the size
 *    that was asked, as many bytes as that size has). One that is out of form ends the room, and its picture is
 *    kept as one that failed. An answer under another number than the one that is waited for is
 *    thrown away.
 * 8. PACKED PIXELS TAKE THE SAME ROAD. A drawer that hands a picture's pixels on packed (a PDF) asks the room to
 *    split and pack them (`askPacked`): the same proof, clock and memory of what was given up, and one more word
 *    in the second step. The parts are held to form by their size and their lengths alone: the page unpacks
 *    nothing of them and reads nothing of them as text.
 */

import { textSum } from '../../api/scaffold/sum'
import { countedOf } from '../counted'
import type { Drawn, DrawnPacked, NoDrawing, NotDrawn, Packed, SizeRule } from '../drawn'
import { bytesOfSvgAddress } from '../imageText'
import { HOLD_MS, ROOM_PAGE } from './page'
import type { Ask } from './page'

/**
 * The time that one picture has in the room for both of its steps, and a room for its proof, in milliseconds. A
 * clock counts it in turns of the page's own thread, so it is this long by the wall on a page that is free.
 */
export const ASK_MS = 2000
/** The steps in which a clock counts its time: each is set when the page's own thread came to the one before. */
export const STEPS = 20
/**
 * The longest that a picture stays in its room by the wall, in milliseconds, where the page's own work keeps the
 * steps from their turns: five times its time on a free page. A page of long tasks would else keep a picture that
 * is made to be slow in its room for twenty of those tasks, at the cost of the room's process.
 */
export const WALL_MS = 10_000
/**
 * The step before which the wall is not read. A picture's two answers are each heard in a turn of the page, and a
 * step that fell due during the page's work may have its turn before either: the third step is the first that
 * comes after both. Read sooner, the wall would give up an honest picture whose answer waited through one long task.
 */
export const HEARS_BY = 3
/**
 * How many pictures that a room gave up are kept under one sum of their bytes. Two pictures of one sum are found
 * within a second, so their bytes are compared, and a sum keeps no more of them than these: an ask reads no more
 * kept pictures than these, however many pictures of one sum a drawing holds. A further picture of a full sum that
 * a room gives up is kept by its address alone: under another address it is asked of a room again. The sum alone
 * answers for nothing, so no honest picture is left out for the sum of another's bytes.
 */
export const KEPT_A_SUM = 4
/**
 * How many characters of addresses each memory of the client holds at the most: the pictures that a room drew,
 * those that a room gave up, and what was answered for the others. An address holds its picture's whole text, so
 * a page that opens drawing after drawing would otherwise keep every picture's text for its life. What was used
 * longest ago is let go first. An address that holds a letter past Latin-1 counts as twice its length (`countedOf`).
 */
export const KEPT_CHARACTERS = 64_000_000
/** How many rooms one picture is asked of, each after the one before it failed its proof. */
export const ROOMS = 3
/**
 * How long a picture waits before it is asked of the next room in a page where a room has proved itself, in
 * milliseconds: what kept a room's process from its turn, a machine at work, may have passed by then.
 */
export const PAUSE_MS = 1000
/**
 * How long the room's hold and the page's must have stood together, in milliseconds: half their time. A frame in a
 * process of its own hears the ask within a millisecond or two and shows nearly the whole hold; a frame on the
 * page's own thread shows none. Half leaves room for a room whose process comes to its turn late, and for two
 * processes that read the system's clock a little apart.
 */
export const TOGETHER_MS = HOLD_MS / 2

/** A stretch of time by the system's clock, in milliseconds: the one clock that a page and a frame in another process both read. */
export interface Span {
  from: number
  to: number
}

/** What holds the thread that it is called on for a time, and says when the hold began and ended. */
export type Holds = (ms: number) => Span

/**
 * Holds this thread: nothing else runs on it meanwhile, a frame that shares it least of all. The hold's length is
 * measured by the clock that only goes forward; its two ends are read from the system's clock.
 */
const holdsThisThread: Holds = (ms) => {
  const from = Date.now()
  let now = performance.now()
  const until = now + ms
  while (now < until) now = performance.now()
  return { from, to: Date.now() }
}

/** A room as this file holds one: a way to say a word to it, and a way to take it out, which ends its work. */
export interface Room {
  say: (ask: Ask) => void
  takeOut: () => void
}

/** What lays a room: it is handed where every word that the room says over its port is heard. */
export type LaysRoom = (hear: (word: unknown) => void) => Room

/** What the room answers for an address: as the place does, or `not-apart` where no frame of this page ever proved itself apart. No picture was handed over then. */
export type RoomSaid = Drawn | 'not-apart'
export type AsksRoom = (address: string, size: SizeRule, signal?: AbortSignal) => Promise<RoomSaid>
/** The same ask for a drawing whose pixels the room hands over packed (`Packed` of ../drawn.ts). */
export type AsksRoomPacked = (address: string, size: SizeRule, signal?: AbortSignal) => Promise<DrawnPacked | 'not-apart'>

/** The one room of a page: what asks it for a picture, and what says, without asking, why a room of this page gave a picture up. */
export interface PageRoom {
  ask: AsksRoom
  askPacked: AsksRoomPacked
  /** Why a room gave this picture up, under this address or another; undefined where none did. */
  gaveUp: (address: string) => NotDrawn | undefined
}

/** An ask without its number. */
type Body = { here: true } | { hold: true } | { picture: string } | { width: number; height: number; packed?: true }

interface Size {
  width: number
  height: number
}

/** Why the page gives a picture up before the room has answered: its clock passed, or no drawer waits for it. */
type GaveUp = 'too-slow' | 'let-go'
const OUT_OF_FORM = 'out-of-form'

const notDrawn = (why: NotDrawn): NoDrawing => ({ ok: false, why })

/** The room of a real page: a hidden frame of the page's own text, handed its one port when it has loaded. */
export const hiddenFrame: LaysRoom = (hear) => {
  const frame = document.createElement('iframe')
  // Scripts and nothing more: an origin of its own, so no storage, no cookie and no reach to the page that holds it.
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  // Off the screen, not `display: none`: a frame that is not laid out may load no picture.
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = (event) => hear(event.data)
  // A sandboxed frame's origin has no name, so the port is handed over under `*`: the port, and never a picture.
  frame.addEventListener('load', () => frame.contentWindow?.postMessage('port', '*', [port2]), { once: true })
  frame.srcdoc = ROOM_PAGE
  document.body.appendChild(frame)
  return {
    say: (ask) => port1.postMessage(ask),
    takeOut: () => {
      port1.close()
      frame.remove()
    },
  }
}

const isRecord = (word: unknown): word is Record<string, unknown> => typeof word === 'object' && word !== null
const isWhole = (side: unknown): side is number => Number.isInteger(side) && (side as number) >= 0
const isUnreadable = (word: Record<string, unknown>): boolean => word.why === 'unreadable'

/** The size that the room says a picture says of itself; null where its word is out of form. */
function sizeSaid(word: Record<string, unknown>): Size | null {
  return isWhole(word.width) && isWhole(word.height) ? { width: word.width, height: word.height } : null
}

/** The bytes of a drawing of the size that was asked; null where the room's word is out of form. */
function pixelsSaid(word: Record<string, unknown>, { width, height }: Size): ArrayBuffer | null {
  const { pixels } = word
  const asAsked = word.width === width && word.height === height && pixels instanceof ArrayBuffer && pixels.byteLength === width * height * 4
  return asAsked ? pixels : null
}

/**
 * The most bytes that a room may hand over as the zlib stream of so many bytes: bytes that do not pack make a
 * stream a few bytes in every thousand longer than they are.
 */
const packedAtMost = (bytes: number): number => bytes + (bytes >> 10) + 64

/** True for what a room may have packed of so many bytes: bytes, some and no more than their stream can be. */
const isPackedOf = (part: unknown, bytes: number): part is ArrayBuffer => part instanceof ArrayBuffer && part.byteLength > 0 && part.byteLength <= packedAtMost(bytes)

/**
 * The packed parts of a drawing of the size that was asked; null where the room's word is out of form. The page
 * reads no byte of them: it holds them by their lengths.
 */
function partsSaid(word: Record<string, unknown>, { width, height }: Size): Pick<Packed, 'colours' | 'mask'> | null {
  const { colours, mask } = word
  if (word.width !== width || word.height !== height || !isPackedOf(colours, width * height * 3)) return null
  if (mask === null) return { colours, mask }
  return isPackedOf(mask, width * height) ? { colours, mask } : null
}

/** A canvas of the page, of a size; with the bytes that the room handed over, where it handed some. Null where the page has no pen for them. */
function canvasOf({ width, height }: Size, pixels?: ArrayBuffer): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  if (pixels === undefined) return canvas
  const pen = canvas.getContext('2d')
  pen?.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
  return pen === null ? null : canvas
}

/**
 * One way to have the picture that a room holds drawn: what the room is asked for a size, what the page makes of
 * its word, and whether an answer holds pixels of the picture.
 */
interface Way<Answer> {
  asks: (size: Size) => Body
  /** The room's word for a drawing of `size`, held to form: null where it is out of form. `word` is null where the rule asked for no pixel, and the room was asked nothing. */
  takes: (word: Record<string, unknown> | null, size: Size, natural: Size) => Answer | NoDrawing | null
  holdsPixels: (answer: Answer | NoDrawing) => boolean
}

/** A drawing as pixels on a canvas of the page. */
const onACanvas: Way<Drawn> = {
  asks: (size) => size,
  takes: (word, size, natural) => {
    const pixels = word === null ? undefined : pixelsSaid(word, size)
    if (pixels === null) return null
    const picture = canvasOf(size, pixels)
    return picture === null ? notDrawn('failed') : { ok: true, raster: { picture, ...size, natural } }
  },
  holdsPixels: (answer) => answer.ok && answer.raster.width > 0 && answer.raster.height > 0,
}

/** A drawing whose pixels the room hands over packed: nothing is packed of no pixel. */
const packedByTheRoom: Way<DrawnPacked> = {
  asks: (size) => ({ ...size, packed: true }),
  takes: (word, size, natural) => {
    if (word === null) return notDrawn('failed')
    const parts = partsSaid(word, size)
    return parts === null ? null : { ok: true, packed: { ...size, natural, ...parts } }
  },
  holdsPixels: (answer) => answer.ok,
}

/** The hold that the room says it made; null where its word is out of form. */
function spanSaid(word: Record<string, unknown>): Span | null {
  const { from, to } = word
  return typeof from === 'number' && typeof to === 'number' && from <= to ? { from, to } : null
}

/** How long two holds stood at the same time; nothing or less where one began when the other had ended. */
const together = (one: Span, other: Span): number => Math.min(one.to, other.to) - Math.max(one.from, other.from)

/**
 * The picture that an address holds, whatever address holds it: the bytes that the count reads out of the
 * address. An address that the count reads none out of stands for itself, as long as it is.
 */
type Held = Uint8Array | string

const heldBy = (address: string): Held => bytesOfSvgAddress(address) ?? address

/**
 * The sum of what an address holds: FNV-1a read over the bytes (as `textSum` reads it over a text), so that no
 * text is made of a picture's megabytes; the sum of its own text for an address that stands for itself.
 */
function sumOf(held: Held): string {
  if (typeof held === 'string') return textSum(held)
  let sum = 2166136261
  for (let at = 0; at < held.length; at += 1) sum = Math.imul(sum ^ held[at], 16777619)
  return (sum >>> 0).toString(16)
}

/** True where two addresses hold the same picture: byte for byte. An address that stands for itself holds what no other does. */
function holdTheSame(one: Held, other: Held): boolean {
  if (typeof one === 'string' || typeof other === 'string') return one === other
  if (one.length !== other.length) return false
  for (let at = 0; at < one.length; at += 1) if (one[at] !== other[at]) return false
  return true
}

/**
 * A clock that counts the turns of the page's own thread: it runs in steps, and a step is set only when the thread
 * came to the one before. `passed` settles with the word at the last step; with `wall`, also at a step that comes
 * so many milliseconds after the clock began by the system's clock, once the page has heard its room. `stop` lets
 * it go.
 */
function clockOf<Word>(word: Word, wall = Infinity): { passed: Promise<Word>; stop: () => void } {
  const began = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const passed = new Promise<Word>((pass) => {
    const step = (counted: number): void => {
      const pastTheWall = counted >= HEARS_BY && Date.now() - began >= wall
      if (counted === STEPS || pastTheWall) pass(word)
      else timer = setTimeout(() => step(counted + 1), ASK_MS / STEPS)
    }
    step(0)
  })
  return { passed, stop: () => clearTimeout(timer) }
}

/** A wait of so many milliseconds. */
const pause = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms))

/** A memory by address that holds `KEPT_CHARACTERS` of addresses at the most. */
interface Kept<Value> {
  get: (address: string) => Value | undefined
  /** Lays an address in as the one that was used last. */
  lay: (address: string, value: Value) => void
}

/**
 * A memory by address within the bound: while its addresses count more than `KEPT_CHARACTERS` together
 * (`countedOf`), the one that was used longest ago is let go, and `gone` hears of it. The address that was laid in
 * last stays.
 */
function keptWithin<Value>(gone: (address: string, value: Value) => void = () => {}): Kept<Value> {
  const byAddress = new Map<string, { value: Value; counted: number }>()
  let held = 0
  return {
    get: (address) => byAddress.get(address)?.value,
    lay: (address, value) => {
      // Reckoned when the address is first laid in: one that is laid in again is not read again.
      const counted = byAddress.get(address)?.counted ?? countedOf(address)
      if (!byAddress.delete(address)) held += counted
      byAddress.set(address, { value, counted })
      for (const [longestAgo, was] of byAddress) {
        if (held <= KEPT_CHARACTERS || longestAgo === address) return
        byAddress.delete(longestAgo)
        held -= was.counted
        gone(longestAgo, was.value)
      }
    },
  }
}

/**
 * Pictures of one kind (those that a room drew, those that a room gave up), each kept under its address with a
 * word, within the bound, and found again by its bytes under another address. A picture is told by what is cheap
 * first: the number of its bytes, then their sum, and only where both agree the bytes themselves, since a sum is
 * 32 bits and two pictures of as many bytes can share it. No text is read out of the bytes: two pictures of other
 * bytes are two, though a reader of text may read them alike.
 * `KEPT_A_SUM` addresses a sum are held against a picture and no more: a
 * further picture of that sum is kept by its address alone. A picture that is found is thereby the one that was
 * used last.
 */
function picturesKept<Word>() {
  /** The addresses that a picture is held against, by the number of their bytes and then by the sum of them. */
  const byBytes = new Map<number, Map<string, string[]>>()
  let changes = 0
  const byAddress = keptWithin<{ word: Word; length: number; sum: string }>((address, { length, sum }) => {
    changes += 1
    const sums = byBytes.get(length)
    const rest = sums?.get(sum)?.filter((one) => one !== address) ?? []
    if (rest.length > 0) sums?.set(sum, rest)
    else sums?.delete(sum)
    if (sums?.size === 0) byBytes.delete(length)
  })
  /** The word that is kept under this very address. */
  function under(address: string): Word | undefined {
    const kept = byAddress.get(address)
    if (kept === undefined) return undefined
    byAddress.lay(address, kept)
    return kept.word
  }
  return {
    under,
    /** How often what is kept has changed: by a picture that was kept, and by one that was let go for the bound. */
    changes: (): number => changes,
    /** Keeps a picture under its address, and under the sum of its bytes where that sum is not full. */
    keep(address: string, word: Word): void {
      const held = heldBy(address)
      const { length } = held
      const sum = sumOf(held)
      changes += 1
      byAddress.lay(address, { word, length, sum })
      const sums = byBytes.get(length) ?? new Map<string, string[]>()
      const same = sums.get(sum) ?? []
      if (same.length >= KEPT_A_SUM || same.includes(address)) return
      sums.set(sum, [...same, address])
      byBytes.set(length, sums)
    },
    /** The word of the kept picture whose bytes this address holds, under whatever address that one is kept. */
    ofTheBytes(address: string): Word | undefined {
      if (byBytes.size === 0) return undefined
      const asked = heldBy(address)
      const sums = byBytes.get(asked.length)
      // No kept picture is as many bytes long: no sum is reckoned.
      if (sums === undefined) return undefined
      const same = sums.get(sumOf(asked))?.find((one) => holdTheSame(heldBy(one), asked))
      return same === undefined ? undefined : under(same)
    },
  }
}

/** The one room of a page, laid by `lay` when a picture needs it; `hold` holds the page's own thread for the proof. */
export function roomOf(lay: LaysRoom, hold: Holds = holdsThisThread): PageRoom {
  /** The room that stands, and whether it proved itself apart. */
  let standing: { room: Room; apart: Promise<boolean> } | null = null
  /** False once the rooms of a picture have failed their proofs in a page where none ever passed: the page then has none. */
  let apartHere = true
  /** True once a room of this page has proved itself apart. */
  let provedOnce = false
  /**
   * The pictures that a room gave up, each with why: too slow, or an answer out of form. Each is kept by its
   * address, which answers the same shape at once, and is found by its bytes under another address
   * (`picturesKept`). One that was let go for the bound is asked of a room again.
   */
  const givenUp = picturesKept<NotDrawn>()
  /**
   * What `gaveUp` answered for an address that is not kept as given up itself, and how often what is given up had
   * changed by then: the bytes of an address are held against the given-up pictures once, and again only after a change.
   */
  const answered = keptWithin<{ at: number; why: NotDrawn | undefined }>()
  /**
   * The pictures of which a room of this page handed pixels. A later ask of such a picture that is given up (a
   * busier machine, a larger size) is not kept: the page is not turned against a picture that a room drew. A sum
   * is shared by pictures that a stranger makes, so the bytes themselves are held against each other, as for a
   * given-up picture: one that only shares the sum of a drawn one is kept as given up like any other. So is one
   * that a room drew and that was let go for the bound since: a use (a drawing, a slow ask that was forgiven)
   * keeps a picture from that.
   */
  const drewOnce = picturesKept<true>()
  /** The answer that is waited for, by the number of its ask. */
  let waiting: { n: number; take: (word: Record<string, unknown>) => void } | null = null
  let last = 0
  /** How many pictures are with the room, or wait for it to stand. */
  let inHand = 0

  function hear(word: unknown): void {
    if (waiting === null || !isRecord(word) || word.n !== waiting.n) return
    const { take } = waiting
    waiting = null
    take(word)
  }

  /** The room's word under the number of an ask. It never comes where the room is taken out first. */
  function wordFor(room: Room, body: Body): Promise<Record<string, unknown>> {
    const n = (last += 1)
    const word = new Promise<Record<string, unknown>>((take) => {
      waiting = { n, take }
    })
    room.say({ n, ...body })
    return word
  }

  /** Takes a room out, once: its work ends there, and nothing that it still says is waited for. */
  function end(room: Room): void {
    if (standing?.room !== room) return
    standing = null
    waiting = null
    room.takeOut()
  }

  /**
   * Why a room gave this picture up in this page; undefined where none did. What is cheap is asked first: the
   * address itself; then what was answered for it since what is given up last changed; and only then its bytes,
   * which are read only in a page where a room gave a picture up.
   */
  function gaveUp(address: string): NotDrawn | undefined {
    const sameAddress = givenUp.under(address)
    if (sameAddress !== undefined || givenUp.changes() === 0) return sameAddress
    const before = answered.get(address)
    if (before?.at === givenUp.changes()) return before.why
    const why = givenUp.ofTheBytes(address)
    answered.lay(address, { at: givenUp.changes(), why })
    return why
  }

  /** Keeps a picture that a room gave up, with why. */
  function keep(address: string, why: NotDrawn): void {
    givenUp.keep(address, why)
  }

  /** Remembers that a room of this page handed pixels of this picture. */
  function drew(address: string): void {
    drewOnce.keep(address, true)
  }

  /** True where a room of this page handed pixels of these very bytes before, under this address or another. */
  function drewBefore(address: string): boolean {
    return (drewOnce.under(address) ?? drewOnce.ofTheBytes(address)) === true
  }

  /** True where the room held its own thread while the page held its own. */
  async function provesApart(room: Room): Promise<boolean> {
    const clock = clockOf(null)
    try {
      // The page's hold begins when the room can hear, or it would pass while the frame still loads.
      const first = await Promise.race([wordFor(room, { here: true }), clock.passed])
      if (first?.here !== true) return false
      const answer = wordFor(room, { hold: true })
      const mine = hold(HOLD_MS)
      const said = await Promise.race([answer, clock.passed])
      const theirs = said === null ? null : spanSaid(said)
      return theirs !== null && together(mine, theirs) >= TOGETHER_MS
    } finally {
      clock.stop()
    }
  }

  /**
   * A room that stands and has proved itself apart: one is laid where none stands, and the next where that one
   * failed its proof. `not-apart` where this page has none; `no-room` where the rooms of a page that had one
   * failed their proofs: the next ask lays others.
   */
  async function theRoom(): Promise<Room | 'not-apart' | 'no-room'> {
    for (let tried = 0; apartHere && tried < ROOMS; tried += 1) {
      if (tried > 0 && provedOnce) await pause(PAUSE_MS)
      if (standing === null) {
        const room = lay(hear)
        standing = { room, apart: provesApart(room) }
      }
      const { room, apart } = standing
      if (await apart) {
        provedOnce = true
        return room
      }
      end(room)
    }
    if (provedOnce) return 'no-room'
    apartHere = false
    return 'not-apart'
  }

  /** The two steps of one picture: the size that it says of itself, then one drawing at the size that the rule asks, as `way` has it drawn. */
  async function drawnBy<Answer>(room: Room, address: string, size: SizeRule, way: Way<Answer>): Promise<Answer | NoDrawing | typeof OUT_OF_FORM> {
    const first = await wordFor(room, { picture: address })
    if (isUnreadable(first)) return notDrawn('unreadable')
    const natural = sizeSaid(first)
    if (natural === null) return OUT_OF_FORM
    const { width, height } = size(natural)
    // A rule that asks for no pixel asks for the picture's own size alone: nothing is drawn then.
    const second = width > 0 && height > 0 ? await wordFor(room, way.asks({ width, height })) : null
    if (second !== null && isUnreadable(second)) return notDrawn('unreadable')
    return way.takes(second, { width, height }, natural) ?? OUT_OF_FORM
  }

  /** One picture in the room, within its clock and for as long as a drawer waits for it. */
  async function within<Answer>(room: Room, address: string, size: SizeRule, signal: AbortSignal | undefined, way: Way<Answer>): Promise<Answer | NoDrawing> {
    const clock = clockOf<GaveUp>('too-slow', WALL_MS)
    const letGo = new Promise<GaveUp>((leave) => signal?.addEventListener('abort', () => leave('let-go'), { once: true }))
    const said = await Promise.race([drawnBy(room, address, size, way), clock.passed, letGo]).finally(clock.stop)
    if (typeof said !== 'string') {
      if (way.holdsPixels(said)) drew(address)
      return said
    }
    // Whatever the room still does for this picture ends with it. A picture that the room gave up is never handed
    // over again, unless a room of this page drew it before; one that its drawer let go may be asked anew.
    end(room)
    const why = said === 'too-slow' ? 'too-slow' : 'failed'
    if (said !== 'let-go' && !drewBefore(address)) keep(address, why)
    return notDrawn(why)
  }

  /** The ask of a picture as `way` has it drawn. */
  function asking<Answer>(way: Way<Answer>) {
    return async (address: string, size: SizeRule, signal?: AbortSignal): Promise<Answer | NoDrawing | 'not-apart'> => {
      const why = gaveUp(address)
      if (why !== undefined) return notDrawn(why)
      inHand += 1
      try {
        const room = await theRoom()
        if (room === 'not-apart') return room
        if (room === 'no-room') return notDrawn(room)
        return signal?.aborted ? notDrawn('failed') : await within(room, address, size, signal, way)
      } finally {
        inHand -= 1
        // The next picture of a row is asked within this turn of the page: the room is let go where none was.
        setTimeout(() => {
          if (inHand === 0 && standing !== null) end(standing.room)
        })
      }
    }
  }

  return { ask: asking(onACanvas), askPacked: asking(packedByTheRoom), gaveUp }
}
