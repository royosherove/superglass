// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import * as recording from '../export/recording'
import { TAKE_FILM_FIRST } from '../export/recording'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { NOT_KEPT, SAVING_STOPPED } from '../ui/record/recordWords'
import { HEAD_MOST_BYTES, RECORDINGS_FOLDER } from './keptTakeBounds'
import { closeTake, discardTake, heldBy, pauseOrPlayTake, playTake, pullTake, pullTakeBegins, pullTakeEnds, saveTake, startTake, stopTake, takeFromList, takeIsShown, takePlays, takeTime, useTake } from './takeSession'
import { doorRefuses, doorSays, folderStandIn, keepingSettled, listsOneTake, NO_FOLDER } from './takesKeptTestkit'
import type { DoorAsked } from './takesKeptTestkit'
import { readTake } from './takeWritten'
import { filmOf, stillTake } from './takeWrittenTestkit'

const depot = (): ArchDocument => applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc
const move = (): void => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
const phase = () => useTake.getState().phase

let clock = 0
let frames: FrameRequestCallback[] = []
const frameAt = (ms: number): void => {
  clock = ms
  frames.shift()?.(0)
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, viewMode: '2d' })
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the take in hand', () => {
  it('goes from none to recording, to taken at Stop, to playing at Play and back to taken at the end of the take; the time is the take’s as it runs', () => {
    expect([phase(), useTake.getState().take, takeTime()]).toEqual(['idle', null, 0])
    startTake()
    startTake()
    frameAt(400)
    move()
    frameAt(900)
    expect([phase(), takeTime()]).toEqual(['recording', 900])
    stopTake()
    const { take } = useTake.getState()
    expect([phase(), take?.length, take?.states.length, takeTime(), takePlays()]).toEqual(['taken', 900, 1, 900, true])

    const mine = useDoc.getState().doc
    clock = 5_000
    playTake()
    expect([phase(), useDoc.getState().doc === mine, takeTime()]).toEqual(['playing', false, 0])
    frameAt(5_300)
    expect(takeTime()).toBe(300)
    frameAt(5_900)
    expect([phase(), useDoc.getState().doc, useTake.getState().take, takeTime()]).toEqual(['taken', mine, take, 900])
  })

  it('Stop ends a replay too, and Discard ends whatever runs: the take is gone and the drawing is the person’s', () => {
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    stopTake()
    expect([phase(), useDoc.getState().doc]).toEqual(['taken', mine])
    playTake()
    discardTake()
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['idle', null, mine, false])
    startTake()
    discardTake()
    expect([phase(), useTake.getState().take, frames.length]).toEqual(['idle', null, 0])
  })

  it('is gone when the tab is left, while it is recorded and while it plays', () => {
    startTake()
    useUI.setState({ record: false })
    expect([phase(), useTake.getState().take]).toEqual(['idle', null])
    useUI.setState({ record: true })
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    useUI.getState().setAppMode('factory')
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useUI.getState().exporting]).toEqual(['idle', null, mine, false])
  })

  it('stops at Stop when presenting starts, and is kept; on another drawing it does not play, and plays again on its own', () => {
    startTake()
    move()
    frameAt(500)
    useUI.setState({ presenting: true })
    expect(phase()).toBe('taken')
    useUI.setState({ presenting: false })
    const mine = useDoc.getState().doc
    const other = createDocument('Another drawing')
    useDoc.getState().setDocument(other)
    playTake()
    expect([takePlays(), phase(), useDoc.getState().doc.id]).toEqual([false, 'taken', other.id])
    useDoc.getState().setDocument(mine)
    playTake()
    expect([phase(), useDoc.getState().inGesture()]).toEqual(['playing', true])
  })

  it('a take of no length is over as it is played', () => {
    startTake()
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    expect([phase(), useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['taken', mine, false])
  })
})

describe('the take in hand, saved as a film', () => {
  /** A take of 900 ms in hand, and a film maker that waits until it is told how it ends. */
  function taken() {
    const asked: Array<{ name: string; hears: string[]; signal?: AbortSignal; progress?: (fraction: number) => void }> = []
    let ends: { made: () => void; fails: (error: unknown) => void } = { made: () => undefined, fails: () => undefined }
    vi.spyOn(recording, 'saveTakeFilm').mockImplementation((_take, name, hears) => {
      asked.push({ name, hears: Object.keys(hears ?? {}).sort(), signal: hears?.signal, progress: hears?.progress })
      return new Promise<void>((made, fails) => {
        ends = { made, fails }
        hears?.signal?.addEventListener('abort', () => fails(new DOMException('ended', 'AbortError')))
      })
    })
    startTake()
    frameAt(900)
    stopTake()
    useUI.setState({ toasts: [] })
    return { asked, ends: () => ends, says: () => useUI.getState().toasts.map((toast) => [toast.message, toast.tone]) }
  }

  it('goes to saving under the name of the drawing, in the kind and size chosen, tells how far the film is, and is taken again when the film is handed over', async () => {
    const { asked, ends, says } = taken()
    const heard: number[] = []
    const saving = saveTake({ kind: 'gif', size: 'fullHd' }, (fraction) => void heard.push(fraction))
    expect([phase(), takeIsShown(), asked.map((one) => one.name)]).toEqual(['saving', true, ['Depot']])
    asked[0].progress?.(0.5)
    expect(heard).toEqual([0.5])
    // No button is named to the film maker as its own: what ends a replay ends the film, on Cancel too.
    expect(asked[0].hears).toEqual(['kind', 'progress', 'signal', 'size'])
    expect(vi.mocked(recording.saveTakeFilm).mock.calls[0][2]).toMatchObject({ kind: 'gif', size: 'fullHd' })
    // A second press does nothing while one film is made.
    expect(await saveTake(TAKE_FILM_FIRST)).toBe('not begun')
    expect(asked.length).toBe(1)
    ends().made()
    expect(await saving).toBe('saved')
    expect([phase(), takeIsShown(), useTake.getState().take?.length, says()]).toEqual(['taken', false, 900, []])
  })

  it('says that nothing was saved where a saving is ended and the take is in hand, by Stop or by the page; answers why, where it failed, and says nothing itself; and nothing at Discard', async () => {
    const { asked, ends, says } = taken()
    let saving = saveTake(TAKE_FILM_FIRST)
    stopTake()
    expect(await saving).toBe('stopped')
    expect([asked[0].signal?.aborted, phase(), says()]).toEqual([true, 'taken', [[SAVING_STOPPED, 'info']]])

    useUI.setState({ toasts: [] })

    saving = saveTake(TAKE_FILM_FIRST)
    ends().fails(new DOMException('ended', 'AbortError'))
    await saving
    expect([asked[1].signal?.aborted, phase(), says()]).toEqual([false, 'taken', [[SAVING_STOPPED, 'info']]])

    useUI.setState({ toasts: [] })
    saving = saveTake(TAKE_FILM_FIRST)
    ends().fails(new Error('The encoder gave up'))
    expect(await saving).toEqual({ failed: 'The encoder gave up' })
    expect([phase(), says()]).toEqual(['taken', []])

    useUI.setState({ toasts: [] })
    saving = saveTake(TAKE_FILM_FIRST)
    discardTake()
    await saving
    expect([asked[3].signal?.aborted, phase(), useTake.getState().take, says()]).toEqual([true, 'idle', null, []])
  })

  it('does not save on another drawing, and the stage shows the take while it plays or is saved and at no other time', async () => {
    const { asked } = taken()
    const mine = useDoc.getState().doc
    useDoc.getState().setDocument(createDocument('Another drawing'))
    expect(await saveTake(TAKE_FILM_FIRST)).toBe('not begun')
    expect([asked.length, phase(), takeIsShown()]).toEqual([0, 'taken', false])
    useDoc.getState().setDocument(mine)
    playTake()
    expect([phase(), takeIsShown()]).toEqual(['playing', true])
    stopTake()
    discardTake()
    startTake()
    expect([phase(), takeIsShown()]).toEqual(['recording', false])
  })
})

/** A take of 900 ms with one move in it, held after Stop. */
function taken(): void {
  const press = clock
  startTake()
  frameAt(press + 400)
  move()
  frameAt(press + 900)
  stopTake()
}

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

const doors = (asked: DoorAsked[]): string[] => asked.map((one) => one.door)
/** The name of the take of a folder that keeps what it is sent and whose answer does not reach the page. */
const UNHEARD = 'e'.repeat(32)
const keepsUnheard = () => {
  let lose = (): void => {}
  const folder = folderStandIn({
    keep: () => {
      const head = JSON.parse(folder.at('keep').at(-1)?.head ?? '{}') as { name: string; made: string; ms: number }
      folder.kept.set(UNHEARD, { ...head, bytes: 9 })
      return new Promise((_, reject) => void (lose = () => reject(new TypeError('Failed to fetch'))))
    },
  })
  return { folder, lose: (): void => lose() }
}

describe('a take is kept when its recording ends', () => {
  beforeEach(async () => {
    // What a row before this one began has ended before the stand-in of this row stands.
    await keepingSettled()
    useUI.setState({ toasts: [] })
  })

  it('Stop asks the list and sends one keep: its bytes read back show the same film, and its head holds the name of the drawing, the time and the length; the session remembers the name that the server gave, and nothing is said', async () => {
    const folder = folderStandIn()
    taken()
    expect([phase(), useTake.getState().kept]).toEqual(['taken', null])
    await keepingSettled()
    const [keep] = folder.at('keep')
    const read = readTake(new TextDecoder().decode(keep.bytes ?? undefined))
    expect([doors(folder.asked), read.ok && filmOf(read.take)]).toEqual([['list', 'keep'], filmOf(useTake.getState().take!)])
    expect(JSON.parse(keep.head ?? '')).toEqual({ name: 'Depot', made: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/), ms: 900 })
    expect([useTake.getState().kept, toasts()]).toEqual([[...folder.kept.keys()][0], []])
  })

  it('a drawing with a name of 200 letters beyond the first plane: one keep, whose head weighs no more than the server takes', async () => {
    const folder = folderStandIn()
    useDoc.getState().setDocument({ ...depot(), name: String.fromCodePoint(0x1f6a7).repeat(200) })
    taken()
    await keepingSettled()
    expect([folder.at('keep').length, new TextEncoder().encode(folder.at('keep')[0].head ?? '').length <= HEAD_MOST_BYTES, folder.kept.size]).toEqual([1, true, 1])
  })

  it('a take of no length is not kept', async () => {
    const folder = folderStandIn()
    startTake()
    stopTake()
    await keepingSettled()
    expect([phase(), useTake.getState().take?.length, folder.asked.length]).toEqual(['taken', 0, 0])
  })

  it.each(NO_FOLDER)('a host whose list answers as no folder does (%s): Stop sends no take, at the first Stop and at the second, and nothing is said', async (_kind, answer) => {
    const folder = folderStandIn({ list: answer, keep: answer, forget: answer })
    taken()
    await keepingSettled()
    closeTake()
    taken()
    await keepingSettled()
    expect([folder.at('keep').length, phase(), useTake.getState().kept, takePlays(), toasts()]).toEqual([0, 'taken', null, true, []])
  })

  it('a folder of the app: two Stops are one asking of the list and two keeps', async () => {
    const folder = folderStandIn()
    taken()
    await keepingSettled()
    closeTake()
    taken()
    await keepingSettled()
    expect([doors(folder.asked), folder.kept.size]).toEqual([['list', 'keep', 'keep'], 2])
  })

  it.each(NO_FOLDER.filter(([kind]) => kind !== 'no answer at all'))('a keep that is answered as no folder answers (%s): nothing is said, and the take is in hand as it was', async (_kind, answer) => {
    folderStandIn({ keep: answer })
    taken()
    await keepingSettled()
    expect([phase(), useTake.getState().kept, takePlays(), toasts()]).toEqual(['taken', null, true, []])
  })

  it('a keep that no answer comes to, of a take that the folder does not list: the list is read once and one sentence says that the take was not kept', async () => {
    const folder = folderStandIn({ keep: () => Promise.reject(new TypeError('Failed to fetch')) })
    taken()
    await keepingSettled()
    expect([doors(folder.asked), phase(), useTake.getState().kept, takePlays(), toasts()]).toEqual([['list', 'keep', 'list'], 'taken', null, true, [NOT_KEPT.other]])
  })

  it('a keep whose answer is lost, of a take that the folder kept: the list names it by its time, nothing is said, and Discard forgets it', async () => {
    const { folder, lose } = keepsUnheard()
    taken()
    await keepingSettled()
    lose()
    await keepingSettled()
    expect([doors(folder.asked), useTake.getState().kept, toasts()]).toEqual([['list', 'keep', 'list'], UNHEARD, []])
    discardTake()
    await keepingSettled()
    expect([folder.at('forget').map((one) => one.take), folder.kept.size]).toEqual([[UNHEARD], 0])
  })

  it('Discard before the answer of a keep is lost: the take that the folder kept is forgotten once the list has named it, and nothing is said', async () => {
    const { folder, lose } = keepsUnheard()
    taken()
    await keepingSettled()
    discardTake()
    lose()
    await keepingSettled()
    expect([folder.at('forget').map((one) => one.take), folder.kept.size, phase(), toasts()]).toEqual([[UNHEARD], 0, 'idle', []])
  })

  it('Discard while the take is being written: the take is not sent', async () => {
    let written = (): void => {}
    vi.stubGlobal(
      'Worker',
      class {
        addEventListener(kind: string, hears: (event: unknown) => void): void {
          if (kind === 'message') written = () => hears({ data: new Uint8Array([123, 125]) })
        }
        postMessage(): void {}
        terminate(): void {}
      },
    )
    const folder = folderStandIn()
    taken()
    await keepingSettled()
    discardTake()
    written()
    await keepingSettled()
    expect(doors(folder.asked)).toEqual(['list'])
  })

  it.each([
    ['full', NOT_KEPT.full],
    ['take-too-large', NOT_KEPT.tooLarge],
    ['cannot-keep', NOT_KEPT.cannotWrite(RECORDINGS_FOLDER)],
    ['busy', NOT_KEPT.other],
    ['bad-head', NOT_KEPT.other],
  ])('a folder that answers %s: one sentence of the page, the take still in hand and not kept', async (code, said) => {
    folderStandIn({ keep: () => doorRefuses(507, code), list: listsOneTake })
    taken()
    await keepingSettled()
    expect([phase(), useTake.getState().kept, takePlays(), toasts()]).toEqual(['taken', null, true, [said]])
  })

  it.each([
    ['says that it holds more than was looked at, beside 14 recordings', 14, { passedOver: 86, more: true }, NOT_KEPT.fullOfOthers(RECORDINGS_FOLDER)],
    ['lists its hundred beside 3 other files', 100, { passedOver: 3, more: false }, NOT_KEPT.full],
    ['lists its hundred and holds more', 100, { passedOver: 0, more: true }, NOT_KEPT.full],
    ['lists 20 recordings beside one other file', 20, { passedOver: 1, more: false }, NOT_KEPT.full],
  ])('a full folder that %s: the sentence names what makes room', async (_kind, count, rest, said) => {
    const takes = Array.from({ length: count }, (_, n) => ({ take: n.toString(16).padStart(32, '0'), name: 'Kiln', made: '2031-05-17T09:30:00.000Z', ms: 900, bytes: 9 }))
    folderStandIn({ keep: () => doorRefuses(507, 'full'), list: () => doorSays(200, { takes, ...rest }) })
    taken()
    await keepingSettled()
    expect(toasts()).toEqual([said])
  })

  it('a full folder that lists no recording: the sentence says that its files are removed by hand', async () => {
    folderStandIn({ keep: () => doorRefuses(507, 'full') })
    taken()
    await keepingSettled()
    expect(toasts()).toEqual([NOT_KEPT.fullOfOthers(RECORDINGS_FOLDER)])
  })

  it('Discard after a keep sends one forget of that name, and the folder keeps nothing', async () => {
    const folder = folderStandIn()
    taken()
    await keepingSettled()
    const [name] = folder.kept.keys()
    discardTake()
    await keepingSettled()
    expect([folder.at('forget').map((one) => one.take), folder.kept.size, phase(), useTake.getState().kept]).toEqual([[name], 0, 'idle', null])
  })

  it('Discard while the keep is on its way: a take that was not sent yet is not sent, and one that was is forgotten the moment the server has named it; nothing is said', async () => {
    let answer = (): void => {}
    const named = 'c'.repeat(32)
    const folder = folderStandIn({ keep: () => new Promise((resolve) => void (answer = () => resolve(doorSays(201, { take: { take: named } })))) })
    taken()
    discardTake()
    await keepingSettled()
    expect(folder.asked.length).toBe(0)
    taken()
    await keepingSettled()
    expect([folder.at('keep').length, useTake.getState().kept]).toEqual([1, null])
    discardTake()
    answer()
    await keepingSettled()
    expect([folder.at('forget').map((one) => one.take), phase(), toasts()]).toEqual([[named], 'idle', []])
  })

  it('Close and leaving the tab send no forget: the take leaves the hand and stays kept', async () => {
    const folder = folderStandIn()
    taken()
    await keepingSettled()
    closeTake()
    taken()
    await keepingSettled()
    useUI.setState({ record: false })
    await keepingSettled()
    expect([folder.at('forget').length, folder.kept.size, phase(), useTake.getState().kept]).toEqual([0, 2, 'idle', null])
  })

  it('a recording that ends because the tab is left sends one keep, and the take stays kept', async () => {
    const folder = folderStandIn()
    startTake()
    frameAt(clock + 400)
    move()
    frameAt(clock + 500)
    useUI.setState({ record: false })
    await keepingSettled()
    expect([phase(), folder.at('keep').length, folder.at('forget').length, folder.kept.size]).toEqual(['idle', 1, 0, 1])
  })

  it('the keeping holds nothing back: the take plays before the server has answered', async () => {
    folderStandIn()
    taken()
    clock += 5_000
    playTake()
    expect(phase()).toBe('playing')
    await keepingSettled()
    expect([phase(), useTake.getState().kept === null]).toEqual(['playing', false])
  })
})

describe('a take from the list of the kept ones', () => {
  const NAME = 'e'.repeat(32)
  const held = () => heldBy(useTake.getState())
  const inHand = () => [phase(), useTake.getState().kept, useTake.getState().listed]
  afterEach(() => closeTake())

  it('comes into an empty hand as after Stop, kept and from the list, and plays on its drawing; Close lets it go and it stays kept', () => {
    const folder = folderStandIn()
    const take = stillTake(useDoc.getState().doc)
    expect([held(), takeFromList(take, NAME), inHand(), useTake.getState().take === take, takePlays()]).toEqual([null, true, ['taken', NAME, true], true, true])
    closeTake()
    expect([inHand(), folder.asked.length]).toEqual([['idle', null, false], 0])
  })

  it('takes the place of a kept take that is at rest, which stays kept; a take that is recorded after it is not from the list', async () => {
    const folder = folderStandIn()
    startTake()
    frameAt(600)
    stopTake()
    await keepingSettled()
    const take = stillTake(useDoc.getState().doc)
    expect([held(), takeFromList(take, NAME), inHand(), folder.at('forget').length, folder.kept.size]).toEqual([null, true, ['taken', NAME, true], 0, 1])
    closeTake()
    startTake()
    expect(inHand()).toEqual(['recording', null, false])
    stopTake()
  })

  it('does not come where the hand holds a take that is not kept, or one that is recorded, played or saved: the hand keeps what it holds', () => {
    folderStandIn({ list: () => doorRefuses(403, 'recordings-needs-this-computer') })
    const take = stillTake(useDoc.getState().doc)
    startTake()
    expect([held(), takeFromList(take, NAME), phase()]).toEqual(['recording', false, 'recording'])
    frameAt(600)
    stopTake()
    const mine = useTake.getState().take
    expect([held(), takeFromList(take, NAME), useTake.getState().take === mine, inHand()]).toEqual(['not-kept', false, true, ['taken', null, false]])
    useTake.setState({ kept: NAME })
    clock = 2_000
    playTake()
    expect([held(), takeFromList(take, NAME), phase()]).toEqual(['playing', false, 'playing'])
    stopTake()
    useTake.setState({ phase: 'saving' })
    expect([held(), takeFromList(take, NAME)]).toEqual(['saving', false])
    useTake.setState({ phase: 'taken', kept: null })
  })

  it('leaves the hand when the tab Record goes off', () => {
    folderStandIn()
    takeFromList(stillTake(useDoc.getState().doc), NAME)
    useUI.setState({ record: false })
    expect(inHand()).toEqual(['idle', null, false])
  })
})

describe('a take that is looked at stands and is pulled', () => {
  const stands = () => useTake.getState().stands
  const esc = (): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

  /** A take of 800 ms in hand, and Play pressed on it with the clock at 3,000. */
  function looked(): void {
    startTake()
    move()
    frameAt(800)
    stopTake()
    clock = 3_000
    playTake()
  }

  it('the word is off at Play, on and off by the door, and the phase is playing all the while', () => {
    expect(stands()).toBe(false)
    looked()
    expect([phase(), stands()]).toEqual(['playing', false])
    frameAt(3_200)
    pauseOrPlayTake()
    frameAt(4_700)
    expect([phase(), stands(), takeTime(), takeIsShown()]).toEqual(['playing', true, 200, true])
    pauseOrPlayTake()
    frameAt(4_800)
    expect([phase(), stands(), takeTime()]).toEqual(['playing', false, 300])
  })

  it.each([
    ['Stop', stopTake],
    ['Escape', esc],
    ['the end of the take, once it runs on', () => (pauseOrPlayTake(), frameAt(90_000))],
  ])('the word is off again when the look ends by %s, and the take is at rest', (_, ends) => {
    looked()
    const { take } = useTake.getState()
    pauseOrPlayTake()
    expect(stands()).toBe(true)
    ends()
    expect([phase(), stands(), useTake.getState().take, takeTime()]).toEqual(['taken', false, take, 800])
  })

  it.each([
    ['Discard', discardTake],
    ['Close', closeTake],
    ['the tab left', () => useUI.setState({ record: false })],
  ])('%s ends a look that stands: no take is in hand, and the drawing is the person’s', (_, ends) => {
    startTake()
    move()
    frameAt(800)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    pauseOrPlayTake()
    ends()
    expect([phase(), stands(), useTake.getState().take, useDoc.getState().doc]).toEqual(['idle', false, null, mine])
  })

  it('a pull while it stands moves the time and not the phase, and the look still stands', () => {
    looked()
    pauseOrPlayTake()
    pullTake(650)
    frameAt(3_100)
    expect([phase(), stands(), takeTime()]).toEqual(['playing', true, 650])
    pullTake(-40)
    frameAt(3_200)
    expect([phase(), stands(), takeTime()]).toEqual(['playing', true, 0])
  })

  it('under a hand that pulls a look that ran, the word stays off; let go at the end, the look ends', () => {
    looked()
    frameAt(3_100)
    pullTakeBegins()
    pullTake(800)
    for (const ms of [3_200, 3_900, 9_000]) frameAt(ms)
    expect([phase(), stands(), takeTime()]).toEqual(['playing', false, 800])
    pullTakeEnds()
    frameAt(9_100)
    expect([phase(), stands()]).toEqual(['taken', false])
  })

  it('a take from the list of the kept ones stands, is pulled and ends as one that was just taken', () => {
    looked()
    stopTake()
    const { take } = useTake.getState()
    closeTake()
    if (!take || !takeFromList(take, 'kept-as-any-name')) throw new Error('the take did not come from the list')
    clock = 20_000
    playTake()
    pauseOrPlayTake()
    pullTake(500)
    frameAt(20_100)
    expect([phase(), stands(), takeTime(), useTake.getState().listed]).toEqual(['playing', true, 500, true])
    esc()
    expect([phase(), stands(), useTake.getState().kept]).toEqual(['taken', false, 'kept-as-any-name'])
  })

  it('the doors do nothing where no take is looked at', () => {
    for (const door of [pauseOrPlayTake, () => pullTake(100), pullTakeBegins, pullTakeEnds]) door()
    startTake()
    for (const door of [pauseOrPlayTake, () => pullTake(100), pullTakeBegins, pullTakeEnds]) door()
    expect([phase(), stands()]).toEqual(['recording', false])
  })
})
