// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { textSum } from '../../api/scaffold/sum'
import { countedOf } from '../counted'
import type { SizeRule } from '../drawn'
import { drawnSize } from '../drawnSize'
import { HONEST, svgAddress } from '../testing/madePictures'
import { standInPen, standInRooms } from '../testing/standInRoom'
import type { StoodIn, StoodInRooms } from '../testing/standInRoom'
import { ASK_MS, HEARS_BY, hiddenFrame, KEPT_A_SUM, KEPT_CHARACTERS, PAUSE_MS, roomOf, ROOMS, STEPS, TOGETHER_MS, WALL_MS } from './client'
import type { AsksRoom, PageRoom } from './client'
import { HOLD_MS, ROOM_PAGE } from './page'

// The reckoning of what an address counts, as it is, with a watch on each time that it is asked.
vi.mock('../counted', async (original) => {
  const real = await original<typeof import('../counted')>()
  return { countedOf: vi.fn(real.countedOf) }
})

/**
 * The page's end of the room, with a stand-in for the frame: the case says every word of the room, and steps its
 * own clock. What is held is counted: the rooms that were laid and taken out, and the words that were posted.
 */

const PICTURE = svgAddress(HONEST)
const ANOTHER = svgAddress(`${HONEST}<!-- another -->`)
/** The picture's own text under another address: written out with its escapes, where the first is base64. */
const SAME_TEXT = `data:image/svg+xml,${encodeURIComponent(HONEST)}`
const ITS_OWN_SIZE: SizeRule = ({ width, height }) => drawnSize(width, height)
const NO_PIXEL: SizeRule = () => ({ width: 0, height: 0 })
const SAYS_24 = { width: 24, height: 24 }
const bytesOf = (width: number, height: number): ArrayBuffer => new ArrayBuffer(width * height * 4)
/** A stretch of the page's own work that is longer than a clock runs on a free page. */
const AT_WORK_MS = ASK_MS + 300
/**
 * Pairs of words: whichever word of each pair a picture's title takes, in their order, the picture's text has the
 * same sum and the same length. The tree's sum leaves one state behind either word of a pair, so the pairs chain,
 * and a search among words of eight letters finds each within a second.
 */
const PAIRS = [['qqqq5tzx', 'qqqqk1cd'], ['qqqq3pwu', 'qqqqa5fa'], ['qqqq1wl8', 'qqqqyqd6'], ['qqqq93vu', 'qqqqgtea'], ['qqqq35zx', 'qqqqapcd'], ['qqqq3pwu', 'qqqqa5fa'], ['qqqq1wl8', 'qqqqyqd6'], ['qqqq93vu', 'qqqqgtea'], ['qqqq35zx', 'qqqqapcd'], ['qqqq3pwu', 'qqqqa5fa']]
/** One of 1,024 honest pictures of one length whose texts have one sum. */
const ofOneSum = (which: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><title>${PAIRS.map((pair, at) => pair[(which >> at) & 1]).join('')}</title><rect width="24" height="24" fill="#2f9e44"/></svg>`

let clock: StoodInRooms['clock']
let rooms: StoodIn[]
let holds: StoodInRooms['holds']
let holdsTogether: StoodInRooms['holdsTogether']
let holdsOnThePage: StoodInRooms['holdsOnThePage']
let answers: StoodInRooms['answers']
let thePausePasses: StoodInRooms['thePausePasses']
let laterRoomsFail: StoodInRooms['laterRoomsFail']
let put: ReturnType<typeof standInPen>
let ask: AsksRoom
let askPacked: PageRoom['askPacked']
let gaveUp: PageRoom['gaveUp']

beforeEach(() => {
  const stoodIn = standInRooms()
  ;({ clock, rooms, holds, holdsTogether, holdsOnThePage, answers, thePausePasses, laterRoomsFail } = stoodIn)
  put = standInPen()
  ;({ ask, askPacked, gaveUp } = roomOf(stoodIn.lay, stoodIn.hold))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The words that a room was handed after its proof. */
const afterTheProof = (room: StoodIn): object[] => room.asks.filter((word) => !('here' in word) && !('hold' in word))

/** The two words of a proof, as the first room of a page is handed them. */
const THE_PROOF = [{ n: 1, here: true }, { n: 2, hold: true }]

describe('a picture in a room that stands apart', () => {
  it('is asked in two steps: its address to the character, then one drawing at the size that the rule says', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    expect(afterTheProof(rooms[0])).toEqual([{ n: 3, picture: PICTURE }])
    await answers(rooms[0], SAYS_24)
    expect(afterTheProof(rooms[0])).toEqual([{ n: 3, picture: PICTURE }, { n: 4, width: 24, height: 24 }])
    const pixels = bytesOf(24, 24)
    await answers(rooms[0], { ...SAYS_24, pixels })

    expect(await asked).toEqual({ ok: true, raster: { picture: expect.any(HTMLCanvasElement), width: 24, height: 24, natural: SAYS_24 } })
    expect(put.mock.calls).toEqual([[expect.objectContaining({ width: 24, height: 24 }), 0, 0]])
    expect((put.mock.calls[0][0] as ImageData).data.buffer).toBe(pixels)
  })

  it('is drawn at the size that the rule says of the size the picture says of itself', async () => {
    const asked = ask(PICTURE, () => ({ width: 96, height: 48 }))
    await holdsTogether(rooms[0])
    await answers(rooms[0], { width: 300, height: 150 })
    expect(afterTheProof(rooms[0])[1]).toEqual({ n: 4, width: 96, height: 48 })
    await answers(rooms[0], { width: 96, height: 48, pixels: bytesOf(96, 48) })
    expect(await asked).toMatchObject({ ok: true, raster: { width: 96, height: 48, natural: { width: 300, height: 150 } } })
  })

  it('says its own size in one step where the rule asks for no pixel: nothing is drawn', async () => {
    const asked = ask(PICTURE, NO_PIXEL)
    await holdsTogether(rooms[0])
    await answers(rooms[0], { width: 300, height: 150 })
    expect(await asked).toMatchObject({ ok: true, raster: { width: 0, height: 0, natural: { width: 300, height: 150 } } })
    expect(afterTheProof(rooms[0])).toEqual([{ n: 3, picture: PICTURE }])
    expect(put).not.toHaveBeenCalled()
  })

  it.each([
    ['at its first step', [{ why: 'unreadable' }]],
    ['at its drawing', [SAYS_24, { why: 'unreadable' }]],
  ])('is unreadable where the room says so %s, and the room stays', async (_, words) => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    const next = asked.then(() => ask(ANOTHER, NO_PIXEL))
    await holdsTogether(rooms[0])
    for (const word of words) await answers(rooms[0], word)
    expect(await asked).toEqual({ ok: false, why: 'unreadable' })
    expect(rooms[0].takenOut).toBe(0)
    await answers(rooms[0], SAYS_24)
    expect(await next).toMatchObject({ ok: true })
    expect(rooms).toHaveLength(1)
  })
})

describe('one room', () => {
  it('draws a row of pictures, each asked as the one before it is answered, and is let go when nothing waits', async () => {
    const first = ask(PICTURE, NO_PIXEL)
    const second = first.then(() => ask(ANOTHER, NO_PIXEL))
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await first
    expect(rooms[0].takenOut).toBe(0)
    await answers(rooms[0], SAYS_24)
    await second
    await clock.turn()
    expect(rooms).toHaveLength(1)
    expect(rooms[0].takenOut).toBe(1)
  })

  it('is laid anew for a picture that is asked after the room was let go, and proves itself again', async () => {
    const first = ask(PICTURE, NO_PIXEL)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await first
    await clock.turn()

    const second = ask(ANOTHER, NO_PIXEL)
    await holdsTogether(rooms[1])
    expect(rooms[1].asks[0]).toMatchObject({ here: true })
    await answers(rooms[1], SAYS_24)
    expect(await second).toMatchObject({ ok: true })
  })
})

describe('the proof of standing apart', () => {
  it('asks the room to say that it hears, and holds the page’s own thread only once it has', async () => {
    void ask(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    expect(rooms[0].asks).toEqual([THE_PROOF[0]])
    expect(holds).toEqual([])

    await answers(rooms[0], { here: true })
    expect(rooms[0].asks).toEqual(THE_PROOF)
    expect(holds).toHaveLength(1)
    expect(holds[0].to - holds[0].from).toBe(HOLD_MS)
  })

  it('is passed where the room held its thread while the page held its own: the picture is handed over after it', async () => {
    void ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    expect(rooms[0].asks).toEqual([...THE_PROOF, { n: 3, picture: PICTURE }])
    expect(holds).toHaveLength(1)
  })

  it.each([
    [TOGETHER_MS, 'passed', 1],
    [TOGETHER_MS - 1, 'failed', 2],
    [0, 'failed', 2],
  ])('where the two holds stood together for %d ms it is %s', async (ms, _, laid) => {
    void ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0], ms)
    expect(rooms).toHaveLength(laid)
    expect(afterTheProof(rooms[0])).toHaveLength(laid === 1 ? 1 : 0)
  })

  it.each([
    ['its end before its beginning', { from: 2, to: 1 }],
    ['no time', { from: 'now', to: 'then' }],
    ['another word', { spun: true }],
  ])('is failed where the room says a hold with %s', async (_, word) => {
    void ask(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await answers(rooms[0], { here: true })
    await answers(rooms[0], word)
    expect(rooms[0].takenOut).toBe(1)
    expect(afterTheProof(rooms[0])).toEqual([])
  })

  it('a picture whose room failed its proof is asked of the next room by itself, and drawn by it', async () => {
    const asked = ask(PICTURE, NO_PIXEL)
    await holdsOnThePage(rooms[0])
    expect(rooms[0].takenOut).toBe(1)
    expect(afterTheProof(rooms[0])).toEqual([])

    await holdsTogether(rooms[1])
    await answers(rooms[1], SAYS_24)
    expect(await asked).toMatchObject({ ok: true })
    expect(rooms).toHaveLength(2)
  })

  it(`is failed for the page where ${ROOMS} rooms held only when the page’s hold had ended: each is taken out and none was handed the picture`, async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    for (let room = 0; room < ROOMS; room += 1) await holdsOnThePage(rooms[room])
    expect(await asked).toBe('not-apart')
    expect(rooms).toHaveLength(ROOMS)
    expect(rooms.map((room) => room.takenOut)).toEqual(Array.from({ length: ROOMS }, () => 1))
    expect(rooms.flatMap(afterTheProof)).toEqual([])
    expect(holds).toHaveLength(ROOMS)
  })

  it(`is failed where no room says that it hears within its clock: the page holds nothing, and waits ${ROOMS} clocks at the most`, async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    for (let room = 0; room < ROOMS; room += 1) {
      await clock.turn()
      clock.goesOn(ASK_MS)
    }
    expect(await asked).toBe('not-apart')
    expect(rooms.map((room) => room.takenOut)).toEqual(Array.from({ length: ROOMS }, () => 1))
    expect(holds).toEqual([])
  })

  it('is failed where the room does not answer its hold within the clock', async () => {
    void ask(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await answers(rooms[0], { here: true })
    clock.goesOn(ASK_MS)
    await clock.turn()
    expect(rooms[0].takenOut).toBe(1)
    expect(rooms).toHaveLength(2)
  })

  it('once failed, stands for the page: the next picture lays no frame', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    for (let room = 0; room < ROOMS; room += 1) await holdsOnThePage(rooms[room])
    await asked
    expect(await ask(ANOTHER, ITS_OWN_SIZE)).toBe('not-apart')
    expect(rooms).toHaveLength(ROOMS)
  })

  it('is passed on a page that is at work for longer than the clock after the room is laid: the clock counts the page’s own turns, and the room is heard', async () => {
    void ask(PICTURE, ITS_OWN_SIZE)
    clock.atWork(AT_WORK_MS)
    await holdsTogether(rooms[0])
    expect(rooms).toHaveLength(1)
    expect(afterTheProof(rooms[0])).toEqual([{ n: 3, picture: PICTURE }])
  })

  it(`keeps the room for a page that is at work after each of ${ROOMS} rooms in a row is laid: each passes and draws its picture`, async () => {
    for (let room = 0; room < ROOMS; room += 1) {
      const asked = ask(room === 0 ? PICTURE : ANOTHER, NO_PIXEL)
      clock.atWork(AT_WORK_MS)
      await holdsTogether(rooms[room])
      await answers(rooms[room], SAYS_24)
      expect(await asked).toMatchObject({ ok: true })
      // The room is let go when nothing waits, so the next picture lays the next.
      await clock.turn()
    }
    expect(rooms).toHaveLength(ROOMS)
  })

  it('is made out of sight as in sight: it waits for no clock of the page', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const asked = ask(PICTURE, NO_PIXEL)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    expect(await asked).toMatchObject({ ok: true })
  })
})

describe('a page in which a room has once proved itself', () => {
  /** A room proves itself and is taken out for a picture that is too slow. */
  async function provedAndTakenOut(): Promise<void> {
    const slow = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await slow
  }

  it('a picture whose later room fails its proof waits a pause before it is asked of the next: what kept that room from its turn may have passed', async () => {
    await provedAndTakenOut()
    void ask(ANOTHER, NO_PIXEL)
    await holdsOnThePage(rooms[1])
    clock.goesOn(PAUSE_MS - 1)
    await clock.turn()
    expect(rooms).toHaveLength(2)
    clock.goesOn(1)
    await clock.turn()
    expect(rooms).toHaveLength(3)
  })

  it('a picture whose later room fails its proof waits, and is drawn by the room after it: no word sends it to the page', async () => {
    await provedAndTakenOut()
    const next = ask(ANOTHER, NO_PIXEL)
    await holdsOnThePage(rooms[1])
    await thePausePasses()
    await holdsTogether(rooms[2])
    await answers(rooms[2], SAYS_24)
    expect(await next).toMatchObject({ ok: true })
    expect(afterTheProof(rooms[1])).toEqual([])
  })

  it(`has no other road: where ${ROOMS} later rooms fail their proofs, the picture stands as not drawn and no word sends it to the page`, async () => {
    await provedAndTakenOut()
    const next = ask(ANOTHER, ITS_OWN_SIZE)
    await laterRoomsFail(1)
    expect(await next).toEqual({ ok: false, why: 'no-room' })
    expect(rooms).toHaveLength(1 + ROOMS)
    expect(rooms.slice(1).map((room) => room.takenOut)).toEqual(Array.from({ length: ROOMS }, () => 1))
    expect(rooms.slice(1).flatMap(afterTheProof)).toEqual([])
  })

  it('the same where no later room says that it hears within its clock', async () => {
    await provedAndTakenOut()
    const next = ask(ANOTHER, ITS_OWN_SIZE)
    for (let room = 0; room < ROOMS; room += 1) {
      await clock.turn()
      clock.goesOn(ASK_MS)
      await clock.turn()
      await thePausePasses()
    }
    expect(await next).toEqual({ ok: false, why: 'no-room' })
  })

  it('lays a new room for the ask after that, and proves it', async () => {
    await provedAndTakenOut()
    const next = ask(ANOTHER, ITS_OWN_SIZE)
    await laterRoomsFail(1)
    await next

    const third = ask(ANOTHER, NO_PIXEL)
    await holdsTogether(rooms[ROOMS + 1])
    await answers(rooms[ROOMS + 1], SAYS_24)
    expect(await third).toMatchObject({ ok: true })
    expect(rooms).toHaveLength(ROOMS + 2)
  })
})

describe('a picture that the room does not draw within its clock', () => {
  it('is too slow: the room is taken out once, and the next picture is answered by a second room', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
    expect(rooms[0].takenOut).toBe(1)

    const next = ask(ANOTHER, NO_PIXEL)
    await holdsTogether(rooms[1])
    await answers(rooms[1], SAYS_24)
    expect(await next).toMatchObject({ ok: true })
    expect(rooms).toHaveLength(2)
    expect(rooms[0].takenOut).toBe(1)
  })

  it('has one clock for both of its steps', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS - 1)
    await answers(rooms[0], SAYS_24)
    clock.goesOn(1)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
  })

  it('is drawn on a page that is at work for longer than the clock after it is handed over: its answers are heard when the work ends', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.atWork(AT_WORK_MS)
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], { ...SAYS_24, pixels: bytesOf(24, 24) })
    expect(await asked).toMatchObject({ ok: true })
  })

  it(`has ${STEPS} turns of a page at work: it is given up at the last of them, and not at one before`, async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    // A turn comes a step after the work, so twenty of them stay inside the wall bound: the steps alone decide.
    const work = (WALL_MS - ASK_MS) / STEPS - 1
    for (let turn = 1; turn < STEPS; turn += 1) clock.atWork(work)
    await clock.turn()
    expect(rooms[0].takenOut).toBe(0)
    clock.atWork(work)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
  })

  it('on a page of long tasks is given up at the first turn that comes after the wall bound, before its steps are counted out', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    // Four tasks of a quarter of the wall bound: after three the picture is still with its room, and the turn after the fourth comes past the bound.
    const task = WALL_MS / 4
    for (let turn = 1; turn < 4; turn += 1) clock.atWork(task)
    await clock.turn()
    expect(rooms[0].takenOut).toBe(0)
    clock.atWork(task)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
  })

  it('is drawn where each of its answers waited through a task of the page that outlasts the wall bound: the wall is not read before the page has heard its room', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.atWork(WALL_MS * 2)
    await answers(rooms[0], SAYS_24)
    clock.atWork(WALL_MS * 2)
    await answers(rooms[0], { ...SAYS_24, pixels: bytesOf(24, 24) })
    expect(await asked).toMatchObject({ ok: true })
  })

  it(`is given up at turn ${HEARS_BY} of a page whose every task outlasts the wall bound, where its room says nothing`, async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    for (let turn = 1; turn < HEARS_BY; turn += 1) clock.atWork(WALL_MS * 2)
    await clock.turn()
    expect(rooms[0].takenOut).toBe(0)
    clock.atWork(WALL_MS * 2)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
  })

  it('is kept by its address: asked again, it is answered at once, and nothing is posted', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await asked
    const posted = rooms[0].asks.length

    expect(await ask(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    await clock.turn()
    expect(rooms).toHaveLength(1)
    expect(rooms[0].asks).toHaveLength(posted)
  })

  it('is kept by its bytes: the same picture under another address is answered at once, and no room is laid for it', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await asked

    expect(SAME_TEXT).not.toBe(PICTURE)
    expect(await ask(SAME_TEXT, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    await clock.turn()
    expect(rooms).toHaveLength(1)
  })

  /** A picture written out with its escapes: the count reads its bytes and no text. */
  const writtenOut = (text: string): string => `data:image/svg+xml,${encodeURIComponent(text)}`

  it('reads no text out of the bytes of an address whose picture is as many bytes long as no given-up picture; the same picture under another address is still found', async () => {
    await tooSlowForARoom(PICTURE)
    const read = vi.spyOn(TextDecoder.prototype, 'decode')
    expect(gaveUp(writtenOut(`${HONEST}<!-- some bytes more -->`))).toBeUndefined()
    expect(read).not.toHaveBeenCalled()
    expect(gaveUp(SAME_TEXT)).toBe('too-slow')
    expect(read).toHaveBeenCalled()
  })

  it('reads no text out of the bytes of a picture that it holds against a given-up one: the same bytes under another address are found, and no text is made of either', async () => {
    const slow = writtenOut(`${HONEST}<!-- written out, slow -->`)
    // The same bytes under another address: its first "<" stands as it is, where the other writes an escape.
    const sameBytes = slow.replace('%3C', '<')
    await tooSlowForARoom(slow)
    const read = vi.spyOn(TextDecoder.prototype, 'decode')

    expect(sameBytes).not.toBe(slow)
    expect(gaveUp(sameBytes)).toBe('too-slow')
    expect(read).not.toHaveBeenCalled()
  })

  it('counts an address that holds a letter past Latin-1 as twice its length: of two given-up pictures under such addresses, each a little more than a quarter of the bound long, the second lets the first go', async () => {
    /** A picture written as text, with an arrow in a comment of it, under an address of a quarter of the bound in blanks. */
    const withAnArrow = (mark: string): string => `data:image/svg+xml,${HONEST}<!-- ${mark} → -->${' '.repeat(KEPT_CHARACTERS / 4)}`
    const [first, second] = ['an arrow, one', 'an arrow, two'].map(withAnArrow)
    await tooSlowForARoom(first)
    await tooSlowForARoom(second)
    expect([gaveUp(first), gaveUp(second)]).toEqual([undefined, 'too-slow'])
  })

  it('is told from another picture whose bytes have the same sum and are as many: that one is asked of a room, and drawn', async () => {
    const [slow, honest] = [ofOneSum(0), ofOneSum(1)].map(svgAddress)
    expect(textSum(ofOneSum(1))).toBe(textSum(ofOneSum(0)))
    const asked = ask(slow, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await asked

    const next = ask(honest, NO_PIXEL)
    await clock.turn()
    expect(rooms).toHaveLength(2)
    await holdsTogether(rooms[1])
    await answers(rooms[1], SAYS_24)
    expect(await next).toMatchObject({ ok: true })
  })

  it('is kept as given up though a room drew another picture of the same sum and the same length: a give-up is spared only for the very bytes that a room drew', async () => {
    const [drawn, slow] = [ofOneSum(0), ofOneSum(1)].map(svgAddress)
    const first = ask(drawn, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], { ...SAYS_24, pixels: bytesOf(24, 24) })
    expect(await first).toMatchObject({ ok: true })

    const second = ask(slow, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[1])
    clock.goesOn(ASK_MS)
    expect(await second).toEqual({ ok: false, why: 'too-slow' })
    // Kept: the next ask of it is answered at once, and no room is laid for it.
    expect(await Promise.race([ask(slow, ITS_OWN_SIZE), clock.turn().then(() => 'a room is asked again')])).toEqual({ ok: false, why: 'too-slow' })
    expect(rooms).toHaveLength(2)
  })

  /** So many pictures of one sum, each given up by a room of its own; answers their addresses and those of `more` further pictures of that sum. */
  async function givenUpOfOneSum(given: number, more: number): Promise<{ slow: string[]; others: string[] }> {
    const pictures = Array.from({ length: given + more }, (_, at) => ofOneSum(at))
    expect(new Set(pictures.map(textSum)).size).toBe(1)
    const addresses = pictures.map(svgAddress)
    for (let at = 0; at < given; at += 1) {
      const asked = ask(addresses[at], ITS_OWN_SIZE)
      await holdsTogether(rooms[at])
      clock.goesOn(ASK_MS)
      await asked
      await clock.turn()
    }
    return { slow: addresses.slice(0, given), others: addresses.slice(given) }
  }

  it(`keeps ${KEPT_A_SUM} given-up pictures under one sum and no more: an honest picture of that sum is still asked of a room and drawn, and each such ask reads as few addresses as the first`, async () => {
    const { others } = await givenUpOfOneSum(KEPT_A_SUM + 1, 20)
    const decoded = vi.spyOn(TextDecoder.prototype, 'decode')
    const read: number[] = []
    for (const honest of others) {
      decoded.mockClear()
      const asked = ask(honest, NO_PIXEL)
      read.push(decoded.mock.calls.length)
      await clock.turn()
      const room = rooms[rooms.length - 1]
      await holdsTogether(room)
      await answers(room, SAYS_24)
      expect(await asked).toMatchObject({ ok: true })
      await clock.turn()
    }
    expect(rooms).toHaveLength(KEPT_A_SUM + 1 + others.length)
    expect(read).toEqual(others.map(() => KEPT_A_SUM + 1))
  })

  it('keeps a further slow picture of a full sum by its address alone: asked again under that address it is answered at once, and no room is laid', async () => {
    const { slow } = await givenUpOfOneSum(KEPT_A_SUM + 1, 0)
    expect(await ask(slow[KEPT_A_SUM], ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    await clock.turn()
    expect(rooms).toHaveLength(KEPT_A_SUM + 1)
  })

  it('holds the bytes of an address against the given-up pictures once: four times the pictures read four times the addresses, a second walk of them reads none, and a walk reads again only when a room has given up another picture', async () => {
    const { others } = await givenUpOfOneSum(1, 25)
    const decoded = vi.spyOn(TextDecoder.prototype, 'decode')
    const readsOfAWalk = (pictures: readonly string[]): number => {
      decoded.mockClear()
      for (const honest of pictures) expect(gaveUp(honest)).toBeUndefined()
      return decoded.mock.calls.length
    }
    const [few, many] = [others.slice(0, 5), others.slice(5)]
    const readsOfFew = readsOfAWalk(few)
    expect(readsOfFew).toBeGreaterThan(0)
    expect(readsOfAWalk(many)).toBe(readsOfFew * 4)
    expect(readsOfAWalk(others)).toBe(0)

    await tooSlowForARoom(ANOTHER)
    expect(readsOfAWalk(few)).toBeGreaterThan(0)
    expect(readsOfAWalk(few)).toBe(0)
  })

  /** A room draws the picture, 24 pixels a side. */
  async function drawnByARoom(address: string): Promise<void> {
    const asked = ask(address, ITS_OWN_SIZE)
    await clock.turn()
    const room = rooms[rooms.length - 1]
    await holdsTogether(room)
    await answers(room, SAYS_24)
    await answers(room, { ...SAYS_24, pixels: bytesOf(24, 24) })
    expect(await asked).toMatchObject({ ok: true })
    await clock.turn()
  }

  /** The picture's room proves itself apart and does not answer for the picture in its time. */
  async function tooSlowForARoom(address: string): Promise<void> {
    const asked = ask(address, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[rooms.length - 1])
    clock.goesOn(ASK_MS)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
    await clock.turn()
  }

  /** A picture whose address is a little more than a third of what the client keeps of addresses: three of them pass the bound. */
  const long = (mark: string): string => svgAddress(`${HONEST}<!-- ${mark} -->${' '.repeat(KEPT_CHARACTERS / 4)}`)

  it('keeps the drawn pictures within a bound of characters, the one that was used longest ago going first: a slow ask of a drawn picture is forgiven and renews it, and one that was let go is kept as given up after a slow ask, like a picture that no room drew', async () => {
    const [first, second, third] = ['drawn one', 'drawn two', 'drawn three'].map(long)
    await drawnByARoom(first)
    await drawnByARoom(second)
    // The first is used again: the second is now the one that was used longest ago, and the third lets it go.
    await tooSlowForARoom(first)
    await drawnByARoom(third)
    await tooSlowForARoom(first)
    expect(gaveUp(first)).toBeUndefined()
    await tooSlowForARoom(second)
    expect(gaveUp(second)).toBe('too-slow')
  })

  it('keeps the given-up pictures within the same bound: the one that was used longest ago is let go, and is asked of a room again', async () => {
    const [first, second, third] = ['slow one', 'slow two', 'slow three'].map(long)
    for (const slow of [first, second, third]) await tooSlowForARoom(slow)
    expect([gaveUp(first), gaveUp(second), gaveUp(third)]).toEqual([undefined, 'too-slow', 'too-slow'])
    await drawnByARoom(first)
  })

  /** A small picture under a long address: so many blanks stand behind its base64, which the count reads over. */
  const padded = (mark: string, blanks: number): string => `${svgAddress(`${HONEST}<!-- ${mark} -->`)}${' '.repeat(blanks)}`

  it('keeps the address that was laid last though it alone is past the bound: a given-up picture whose address is longer than all that the client keeps is still given up at the next ask, and the one before it is let go', async () => {
    const before = long('slow before the longest')
    const longest = padded('the longest', KEPT_CHARACTERS)
    await tooSlowForARoom(before)
    await tooSlowForARoom(longest)
    expect([gaveUp(before), gaveUp(longest)]).toEqual([undefined, 'too-slow'])
  })

  it('is told from another picture of as many bytes that reads as the same text: bytes that are no letter read as the sign of one that could not be read, and the picture that holds them is asked of a room, and drawn', async () => {
    const [before, after] = HONEST.split('<rect')
    /** A picture with these three bytes in a comment of it. */
    const withBytes = (...three: number[]): string =>
      `data:image/svg+xml;base64,${Buffer.concat([Buffer.from(`${before}<!-- twins `), Buffer.from(three), Buffer.from(` --><rect${after}`)]).toString('base64')}`
    // The sign of a letter that could not be read, as its three bytes; and three bytes that are no letter and are read as that one sign.
    const [slow, honest] = [withBytes(0xef, 0xbf, 0xbd), withBytes(0xf0, 0x90, 0x80)]
    await tooSlowForARoom(slow)
    expect(gaveUp(honest)).toBeUndefined()
    await drawnByARoom(honest)
  })

  it('reckons what an address counts once for a laying: a later ask of a given-up picture under an address longer than all that the client keeps reckons nothing of it again', async () => {
    const longest = padded('the longest, asked again', KEPT_CHARACTERS)
    await tooSlowForARoom(longest)
    const reckoned = (): number => vi.mocked(countedOf).mock.calls.filter(([address]) => address === longest).length
    const laid = reckoned()

    expect([gaveUp(longest), gaveUp(longest)]).toEqual(['too-slow', 'too-slow'])
    expect(laid).toBeGreaterThan(0)
    expect(reckoned()).toBe(laid)
  })

  it('holds an address against the given-up pictures again once a given-up picture was let go: the same picture under another address, answered as given up before, is given up no longer', async () => {
    const [first, second, third] = ['let go one', 'let go two', 'let go three'].map((mark) => padded(mark, KEPT_CHARACTERS / 3))
    const sameAsFirst = svgAddress(`${HONEST}<!-- let go one -->`)
    await tooSlowForARoom(first)
    expect(gaveUp(sameAsFirst)).toBe('too-slow')
    // The second and the third let the first go: what was answered for its text under the other address holds no longer.
    await tooSlowForARoom(second)
    await tooSlowForARoom(third)
    expect([gaveUp(first), gaveUp(sameAsFirst)]).toEqual([undefined, undefined])
  })

  it('is not heard when its answer comes after all: an answer under another number is thrown away', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await asked

    const next = ask(ANOTHER, ITS_OWN_SIZE)
    await holdsTogether(rooms[1])
    // The first room's late word, and a word under a number that nobody waits for: neither is the second picture's size.
    rooms[0].says({ n: 3, width: 999, height: 999 })
    rooms[1].says({ n: 99, width: 999, height: 999 })
    await clock.turn()
    expect(afterTheProof(rooms[1])).toHaveLength(1)
    await answers(rooms[1], SAYS_24)
    await answers(rooms[1], { ...SAYS_24, pixels: bytesOf(24, 24) })
    expect(await next).toMatchObject({ ok: true, raster: { natural: SAYS_24 } })
  })
})

describe('the room is believed nothing', () => {
  it.each([
    ['pixels of a wrong length', [SAYS_24, { ...SAYS_24, pixels: bytesOf(24, 23) }]],
    ['a side over the size that was asked', [SAYS_24, { width: 48, height: 24, pixels: bytesOf(48, 24) }]],
    ['pixels that are no bytes', [SAYS_24, { ...SAYS_24, pixels: 'bytes' }]],
    ['a size of the picture that is no whole number', [{ width: 24.5, height: 24 }]],
    ['a size of the picture below nothing', [{ width: -24, height: 24 }]],
    ['a word that it does not know', [{ why: 'failed' }]],
    ['no word of the form', [{}]],
  ])('an answer with %s has failed, and the room is ended once', async (_, words) => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    for (const word of words) await answers(rooms[0], word)
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    await clock.turn()
    expect(rooms[0].takenOut).toBe(1)
    expect(put).not.toHaveBeenCalled()
  })

  it('a picture whose answer was out of form is kept by its address: asked again, it has failed at once, and nothing is posted', async () => {
    const asked = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], {})
    await asked

    expect(await ask(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'failed' })
    await clock.turn()
    expect(rooms).toHaveLength(1)
  })
})

describe('a picture that no drawer waits for any more', () => {
  it('ends the room that draws it, has failed, and is not kept as too slow', async () => {
    const leaving = new AbortController()
    const asked = ask(PICTURE, ITS_OWN_SIZE, leaving.signal)
    await holdsTogether(rooms[0])
    leaving.abort()
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    expect(rooms[0].takenOut).toBe(1)

    void ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[1])
    expect(afterTheProof(rooms[1])).toHaveLength(1)
  })

  it('is not handed to the room where it was let go while the room proved itself', async () => {
    const leaving = new AbortController()
    const asked = ask(PICTURE, ITS_OWN_SIZE, leaving.signal)
    leaving.abort()
    await holdsTogether(rooms[0])
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    expect(afterTheProof(rooms[0])).toEqual([])
  })
})

describe('a picture whose pixels the room packs', () => {
  /** What a room answers for a packed drawing of 24 by 24: colours of so many bytes, and a mask of so many or none. */
  const parts = (colours: number, mask: number | null) => ({ ...SAYS_24, colours: new ArrayBuffer(colours), mask: mask === null ? null : new ArrayBuffer(mask) })

  it('is asked in two steps, the second for a drawing that is packed: the parts are handed on as the room handed them, and the page makes no canvas of them', async () => {
    const asked = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    expect(afterTheProof(rooms[0])).toEqual([{ n: 3, picture: PICTURE }, { n: 4, width: 24, height: 24, packed: true }])
    const word = parts(40, 12)
    await answers(rooms[0], word)

    const said = await asked
    expect(said).toEqual({ ok: true, packed: { width: 24, height: 24, natural: SAYS_24, colours: word.colours, mask: word.mask } })
    expect(said !== 'not-apart' && said.ok && said.packed.colours).toBe(word.colours)
    expect(put).not.toHaveBeenCalled()
  })

  it('has no mask where the room says that no pixel is see-through', async () => {
    const asked = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], parts(40, null))
    expect(await asked).toMatchObject({ ok: true, packed: { mask: null } })
  })

  it.each([
    ['colours that are no bytes', { colours: 'bytes', mask: null }],
    ['colours of no byte', { colours: new ArrayBuffer(0), mask: null }],
    ['colours longer than the stream of their pixels can be', { colours: new ArrayBuffer(24 * 24 * 3 + 100), mask: null }],
    ['a mask longer than the stream of its pixels can be', { colours: new ArrayBuffer(40), mask: new ArrayBuffer(24 * 24 + 100) }],
    ['a mask that is no bytes', { colours: new ArrayBuffer(40), mask: 'bytes' }],
    ['no word of a mask', { colours: new ArrayBuffer(40) }],
    ['a side over the size that was asked', { width: 48, colours: new ArrayBuffer(40), mask: null }],
    ['pixels in the place of the parts', { pixels: bytesOf(24, 24) }],
  ])('an answer with %s has failed, and the room is ended once', async (_, word) => {
    const asked = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], { ...SAYS_24, ...word })
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    await clock.turn()
    expect(rooms[0].takenOut).toBe(1)
  })

  it('takes the longest stream that so many bytes can pack to: a few bytes in every thousand more than they are', async () => {
    const asked = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], parts(24 * 24 * 3 + 1 + 64, 24 * 24 + 64))
    expect(await asked).toMatchObject({ ok: true })
  })

  it('that a room gave up is given up for a packed ask too: it is answered at once, and nothing is posted', async () => {
    const slow = ask(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    expect(await slow).toEqual({ ok: false, why: 'too-slow' })

    expect(await askPacked(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    await clock.turn()
    expect(rooms).toHaveLength(1)
  })

  it('that the room does not pack within its clock is too slow: the room is taken out, and the picture is kept as given up', async () => {
    const asked = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    clock.goesOn(ASK_MS)
    expect(await asked).toEqual({ ok: false, why: 'too-slow' })
    expect(rooms[0].takenOut).toBe(1)
    expect(gaveUp(PICTURE)).toBe('too-slow')
  })

  it('whose ask was let go while the room proved itself is not handed to the room', async () => {
    const leaving = new AbortController()
    const asked = askPacked(PICTURE, ITS_OWN_SIZE, leaving.signal)
    leaving.abort()
    await holdsTogether(rooms[0])
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    expect(afterTheProof(rooms[0])).toEqual([])
  })

  it('counts as drawn once its parts were handed over: a later ask of it that the room does not answer in time is not kept', async () => {
    const first = askPacked(PICTURE, ITS_OWN_SIZE)
    await holdsTogether(rooms[0])
    await answers(rooms[0], SAYS_24)
    await answers(rooms[0], parts(40, null))
    await first
    await clock.turn()

    const later = ask(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[1])
    clock.goesOn(ASK_MS)
    expect(await later).toEqual({ ok: false, why: 'too-slow' })
    expect(gaveUp(PICTURE)).toBeUndefined()
  })
})

describe('the frame of a real page', () => {
  /** The frame that was laid, loaded: what was posted to its window is kept. */
  function laid() {
    const posted = vi.fn()
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({ postMessage: posted } as unknown as Window)
    const room = hiddenFrame(() => undefined)
    const frame = document.querySelector('iframe')!
    // Once, whether this DOM has said so by itself or not: the frame hears its load a single time.
    frame.dispatchEvent(new Event('load'))
    return { room, frame, posted }
  }

  afterEach(() => {
    document.body.replaceChildren()
  })

  it('is hidden, may run scripts and nothing more, and holds the room’s page: the same text whatever is drawn', () => {
    const { room, frame } = laid()
    room.say({ n: 1, picture: PICTURE })
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame.getAttribute('aria-hidden')).toBe('true')
    expect(frame.style.visibility).toBe('hidden')
    expect([frame.style.width, frame.style.height]).toEqual(['0px', '0px'])
    expect(frame.srcdoc).toBe(ROOM_PAGE)
    expect(frame.hasAttribute('src')).toBe(false)
  })

  it('is handed one port under `*` at its load, and nothing else is ever posted to its window', () => {
    const { room, posted } = laid()
    room.say({ n: 1, picture: PICTURE })
    room.say({ n: 2, width: 24, height: 24 })
    expect(posted.mock.calls).toEqual([['port', '*', [expect.any(MessagePort)]]])
  })

  it('is gone from the document once the room is taken out', () => {
    const { room } = laid()
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    room.takeOut()
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})
