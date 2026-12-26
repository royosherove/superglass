// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { REDO_DELAY, useRun } from '../factory'
import { runsTriedInAll } from '../factory/begunByAList'
import { factoryDoc, HOUR } from '../factory/engine/testkit'
import { resetLucks } from '../factory/lucks/live'
import { pickScenario } from '../factory/runStore'
import type { ArchDocument, Scenario } from '../model/types'
import { useUI } from '../store/uiStore'
import { useStory } from '../ui/factory/story/store'
import { BETWEEN_READS, HELD_BOUND_MS, MOST_LISTS_ASIDE } from './betweenLists'
import { drained, frames, MadeChannel, madeTurnsAndFrames, pageSeen, toTheEnd, turn } from './betweenListsTestkit'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { later, madeClock, personPresses } from './luckTestkit'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { currentViewState } from './uiActions'

/*
 * When the page rests between two lists of view actions by the time that the lists took, and how many lists it
 * keeps aside meanwhile. Each list is handed to the listener of the stream of a page, as the server sends it,
 * over the real registry of commands, the real stores and the real engine. The clock of the rest is a made one
 * that moves by a step at each read and by the hand of the row; turns of the thread and frames are counted and
 * handed on by the row. No row waits, and every row holds what it holds by counts.
 */

/** What happened on the page of a row, in its order. */
const seen = vi.hoisted(() => ({ happened: [] as string[] }))
vi.mock('../sim/liveFeed', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  receiveFeedMessage: () => void seen.happened.push(LIVE_SHOWN),
  passOverFeedMessage: () => void seen.happened.push(LIVE_PASSED),
}))
vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A turn of the thread of the row's own, by the runner's clock as it was before a made clock stood. */
const immediate = setImmediate
const aTurnOfTheRow = (): Promise<void> => new Promise((resolve) => immediate(resolve))

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

const PLACE = 'print-shop'
const ELSEWHERE = 'bindery'
const DAY = 's_day_of_print'
const THIRD = 'w_third_press'
const SLOW = 'w_slow_cutter'

/** A print shop: orders come to the presses, are cut and laid on the shelf. One day of it, with two what-ifs. `every`: the seconds between two orders. */
function printShop(cutterAt = 400, every = 900): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'orders', label: 'Orders', role: 'source', by: 'system', makes: 'task', every, varies: 1 },
      { id: 'press', label: 'Press', by: 'person', workers: 2, takes: 700, varies: 0.5 },
      { id: 'cutter', label: 'Cutter', by: 'system', workers: 1, takes: 120, x: cutterAt },
      { id: 'shelf', label: 'Shelf', by: 'system' },
    ],
    [
      { id: 'toPress', from: 'orders', to: 'press' },
      { id: 'toCutter', from: 'press', to: 'cutter' },
      { id: 'toShelf', from: 'cutter', to: 'shelf' },
    ],
  )
  const day: Scenario = {
    id: DAY,
    name: 'A day of print',
    about: '',
    load: 'stream',
    starts: [],
    steps: [],
    changes: [],
    expects: [],
    clock: { day: 0, hour: 8, lasts: 8 * HOUR, seed: 23 },
    whatIfs: [
      { id: THIRD, name: 'A third press', changes: [{ target: { node: 'press' }, set: { workers: 3 } }] },
      { id: SLOW, name: 'A slow cutter', changes: [{ target: { node: 'cutter' }, set: { takes: 400 } }] },
    ],
  }
  doc.factory = { scenarios: [day], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** One list as the row hands it: the number of its request, then its actions. */
type Handed = readonly [number, ...object[]]

const whatIf = (named: string | null): object => ({ type: 'factory', whatIf: named })
const present = (on: boolean): object => ({ type: 'factory', present: on })
const STEP = { type: 'playback', do: 'step' }
const SPEED = { type: 'playback', do: 'speed', speed: 'faster' }
const PAUSE = { type: 'playback', do: 'pause' }
const toast = (at: number): object => ({ type: 'toast', message: `Proof ${at}` })
/** 16 times a what-if, presenting on and presenting off. */
const talkOnAndOff = (): object[] => Array.from({ length: 16 }, (_, at) => [whatIf(at % 2 === 0 ? THIRD : SLOW), present(true), present(false)]).flat()
/** `count` times a what-if, the two by turns, and a step behind it: each pair has the page try a run. */
const pairs = (count: number): object[] => Array.from({ length: count * 2 }, (_, at) => (at % 2 === 1 ? STEP : whatIf((at / 2) % 2 === 0 ? THIRD : SLOW)))
/** A list of one toast that names the list. */
const proof = (list: number): Handed => [list, toast(list)]

const RESTS = 'the page rests'
const LIVE_SHOWN = 'a live event is shown'
const LIVE_PASSED = 'a live event is passed over'
const FETCHED = 'the drawing is fetched'
const answered = (list: number): string => `list ${list} is answered`
/** The lists that were answered and the rests of the page, in their order. */
const answeredAndRested = (): string[] => seen.happened.filter((one) => one === RESTS || one.endsWith('is answered'))

type State = 'at rest' | 'a what-if on the stage' | 'in Basic'

/** The made clock of the rest between two lists: it moves by `step` at each read and by the hand of the row, and counts its reads. */
const clock = { at: 0, step: 0, reads: 0 }

const startRun = useRun.getState()
let pageClock = (): void => {}
let unheard: Array<() => void> = []

/** The page of the row before lets go of its diagram, and the stores stand as a new page finds them. */
function leave(): void {
  for (const stop of unheard.splice(0)) stop()
  disconnectFromWorkspace()
  // What the page before left waiting on the made clock is not of the next page.
  vi.clearAllTimers()
  resetLucks()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useUI.getState().clearSelection()
  useUI.getState().setWaits(true)
  useRun.setState(startRun, true)
  useStory.setState({ route: false })
  vi.unstubAllGlobals()
}

/**
 * A page that follows the print shop in Simulate with the load of its day worked out, and what it answered to
 * each numbered request, in the order of the answers. `step`: how far its clock of the rest moves at each read;
 * nought for a clock that stands still. `state`: how the page stands when the first list arrives.
 */
async function page(step = 0, state: State = 'at rest') {
  leave()
  personPresses()
  later(60_000)
  const server = workspace({ [PLACE]: printShop(), [ELSEWHERE]: printShop(800) })
  Object.assign(clock, { at: 0, step, reads: 0 })
  BETWEEN_READS.now = () => {
    clock.reads++
    return (clock.at += clock.step)
  }
  const answers: Array<[number, string[]]> = []
  let sends = 0
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (path.endsWith('/ui') && init?.method === 'PUT') sends++
    const said = path.endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) {
      answers.push([said.request, said.did])
      seen.happened.push(answered(said.request))
    }
    if ((init?.method ?? 'GET') === 'GET' && path.endsWith(`/diagrams/${PLACE}`)) seen.happened.push(FETCHED)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram(PLACE)).toBe(true)
  await go(500)
  pickScenario(DAY)
  useRun.getState().setWhatIf(null)
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  await go(REDO_DELAY + 50)
  if (state === 'a what-if on the stage') useRun.getState().setWhatIf(SLOW)
  if (state === 'in Basic') useUI.getState().setAppMode('basic')
  await go(REDO_DELAY + 50)
  useUI.setState({ toasts: [], dialog: null })
  seen.happened.length = 0
  madeTurnsAndFrames()
  const asksFrame = requestAnimationFrame
  vi.stubGlobal('requestAnimationFrame', (comes: FrameRequestCallback): number => {
    seen.happened.push(RESTS)
    return asksFrame(comes)
  })
  const stream = (): Stream => Stream.open[Stream.open.length - 1]
  /** Hands the listener a list for the diagram inside the shape `inside` (null: the drawing itself), as the server sends it. */
  const handFor = (inside: string | null, request: number, ...actions: object[]): void => stream().emit('ui', { diagram: inside, request, actions })
  const hand = (request: number, ...actions: object[]): void => handFor(null, request, ...actions)
  return {
    server,
    answers,
    stream,
    hand,
    handFor,
    /** How many times the page told the server what it shows or what became of a list. */
    sends: (): number => sends,
    /** Hands the listener these lists in one piece. */
    async inOnePiece(...lists: Handed[]): Promise<void> {
      for (const [request, ...actions] of lists) {
        hand(request, ...actions)
        await drained()
      }
    },
    /** Every rest ends, what was laid aside is heard, and the made clock of the timers moves on until the page stands still. */
    async settled(): Promise<void> {
      for (let round = 0; round < 4; round++) {
        await toTheEnd()
        await go(50)
      }
      await toTheEnd()
      await go(40_000)
      await toTheEnd()
    },
    answerOf: (request: number): string[] | undefined => answers.find(([asked]) => asked === request)?.[1],
    /** A listener that the row lays is taken away when the page is left. */
    until: (stop: () => void): void => void unheard.push(stop),
  }
}
type Page = Awaited<ReturnType<typeof page>>

/** What a page holds at its end: its report, the what-if, the speed, the status and the playhead, and what was said to the person. */
const pageNow = (): unknown => {
  const { whatIf: onStage, speed, status, beat, time } = useRun.getState()
  return [currentViewState(), onStage, speed, status, beat, time, useUI.getState().toasts.map((one) => one.message)]
}

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  pageClock = madeClock()
})
afterEach(() => {
  leave()
  pageSeen(true)
  vi.useRealTimers()
  pageClock()
})

/** Longer than the bound: a list that takes this long owes a rest by itself. */
const PAST = HELD_BOUND_MS + 1

describe('eight lists of 16 times a what-if, presenting on and presenting off, that each take longer than the bound', () => {
  it('have one rest behind each list, and are answered and end to the letter as on a page whose clock stands still', async () => {
    const flood = async (step: number) => {
      const p = await page(step)
      const before = runsTriedInAll()
      for (let list = 1; list <= 8; list++) await p.inOnePiece([list, ...talkOnAndOff()])
      const inOnePiece = p.answers.length
      await toTheEnd()
      const tried = runsTriedInAll() - before
      const order = answeredAndRested()
      await p.settled()
      return { inOnePiece, tried, order, said: JSON.stringify([p.answers, pageNow()]) }
    }
    const past = await flood(PAST)
    const still = await flood(0)
    const lists = Array.from({ length: 8 }, (_, at) => answered(at + 1))
    expect([past.tried, past.inOnePiece, past.order]).toEqual([0, 1, lists.flatMap((one) => [one, RESTS])])
    expect([still.tried, still.inOnePiece, still.order]).toEqual([0, 8, lists])
    expect(past.said).toBe(still.said)
  })

  it('take a key of the person between two of them: the next list writes behind the key, the frame and a turn behind the frame', async () => {
    const p = await page(PAST)
    const order: string[] = []
    const WRITES = 'the second list writes'
    p.until(
      useRun.subscribe((now, was) => {
        if (p.answers.length === 1 && now.whatIf !== was.whatIf && !order.includes(WRITES)) order.push(WRITES)
      }),
    )
    const hears = (): void => void order.push('the key of the person is heard')
    window.addEventListener('keydown', hears)
    p.until(() => window.removeEventListener('keydown', hears))
    immediate(() => {
      order.push('a turn that the row queued')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))
    })
    await p.inOnePiece([1, ...talkOnAndOff()], [2, ...talkOnAndOff().reverse()])
    await aTurnOfTheRow()
    await turn()
    frames.draw()
    await drained()
    await turn()
    order.push('a turn behind the frame')
    await toTheEnd()
    expect(order).toEqual(['a turn that the row queued', 'the key of the person is heard', 'a turn behind the frame', WRITES])
    expect(p.answers.map(([request]) => request)).toEqual([1, 2])
  })
})

describe('30 lists that each take two fifths of the bound, handed in one piece', () => {
  it('have a rest behind every third list, the one with which the sum passes the bound: ten rests', async () => {
    const p = await page(HELD_BOUND_MS * 0.4)
    for (let list = 1; list <= 30; list++) await p.inOnePiece(proof(list))
    await toTheEnd()
    expect(answeredAndRested()).toEqual(Array.from({ length: 30 }, (_, at) => (at % 3 === 2 ? [answered(at + 1), RESTS] : [answered(at + 1)])).flat())
    expect(frames.asked).toBe(10)
  })
})

describe('a rest that a list owes because it tried a run', () => {
  it('starts the sum anew: the next rest by the clock falls behind the third list behind it', async () => {
    const p = await page(HELD_BOUND_MS * 0.4)
    await p.inOnePiece(proof(1), [2, whatIf(THIRD), STEP], proof(3), proof(4), proof(5))
    await toTheEnd()
    expect(answeredAndRested()).toEqual([answered(1), answered(2), RESTS, answered(3), answered(4), answered(5), RESTS])
  })
})

describe('a tour of 36 lists of one action, each handed when the one before is answered and the clock has moved on past the bound', () => {
  it('asks for no turn, no frame and no timer of the rest: the lists are not summed', async () => {
    const tour = async (step: number) => {
      const p = await page(step)
      const timers = vi.getTimerCount()
      for (let list = 1; list <= 36; list++) {
        p.hand(list, whatIf(list % 2 === 0 ? THIRD : SLOW))
        await drained()
        clock.at += PAST
      }
      return { answered: p.answers.length, turns: MadeChannel.made, frames: frames.asked, timers: vi.getTimerCount() - timers }
    }
    const moved = await tour(HELD_BOUND_MS * 0.4)
    expect(moved).toEqual(await tour(0))
    expect([moved.answered, moved.turns, moved.frames]).toEqual([36, 0, 0])
  })
})

describe('a list that is not carried out', () => {
  const typing = { editing: { type: 'node', id: 'press' } } as const
  const INSIDE = 'a-diagram-inside-no-shape'
  const NOT_CARRIED: Array<[string, (p: Page) => Promise<void>]> = [
    [
      'is dropped as it arrives',
      async (p) => {
        useUI.setState(typing)
        p.hand(2, SPEED)
        await drained()
      },
    ],
    [
      'is dropped by the hand that stayed busy',
      async (p) => {
        useUI.setState(typing)
        p.hand(2, PAUSE)
        await go(5000)
      },
    ],
    [
      'is held for a talk',
      async (p) => {
        useUI.setState({ presenting: true })
        p.handFor(INSIDE, 2, toast(2))
        await drained()
      },
    ],
    [
      'names a diagram that cannot be shown',
      async (p) => {
        p.handFor(INSIDE, 2, toast(2))
        await drained()
      },
    ],
  ]
  it.each(NOT_CARRIED)('where it %s, adds nothing and owes nothing: the clock is not read for it, and the rest falls behind the list with which the two others pass the bound', async (_, notCarried) => {
    const p = await page(HELD_BOUND_MS * 0.6)
    await p.inOnePiece(proof(1))
    await notCarried(p)
    useUI.setState({ editing: null, presenting: false })
    await p.inOnePiece(proof(3))
    await toTheEnd()
    expect([clock.reads, answeredAndRested()]).toEqual([4, [answered(1), answered(2), answered(3), RESTS]])
    expect(p.answerOf(2)?.some((did) => did.startsWith(DID.done))).toBe(false)
  })
})

describe('a page in the background whose lists each take longer than the bound', () => {
  it('rests by one turn of the thread behind each list: no frame and no timer of the rest is asked', async () => {
    const hidden = async (step: number) => {
      const p = await page(step)
      pageSeen(false)
      const before = vi.getTimerCount()
      await p.inOnePiece(proof(1), proof(2))
      await toTheEnd()
      return { timers: vi.getTimerCount() - before, answered: p.answers.map(([request]) => request), frames: frames.asked, turns: MadeChannel.made }
    }
    const past = await hidden(PAST)
    expect(past).toEqual({ ...(await hidden(0)), turns: 3 })
    expect([past.answered, past.frames]).toEqual([[1, 2], 0])
  })
})

/** A list that tries a run: the page owes a rest behind it, and what arrives meanwhile stands aside. */
const RUNS: Handed = [1, whatIf(THIRD), STEP]
/** The numbers `from` to `to`, and the lists of one toast that bear them. */
const numbers = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, at) => from + at)
const proofs = (from: number, to: number): Handed[] => numbers(from, to).map(proof)
const requests = (p: Page): number[] => p.answers.map(([request]) => request)
/** The last list that finds room aside behind the list that rests, and the first that finds none. */
const LAST_ASIDE = MOST_LISTS_ASIDE + 1
const NO_ROOM = MOST_LISTS_ASIDE + 2
/** The words of every toast that the page of a row shows from here on. */
function shownOn(p: Page): Set<string> {
  const shown = new Set<string>()
  p.until(
    useUI.subscribe((now) => {
      for (const one of now.toasts) shown.add(one.message)
    }),
  )
  return shown
}

describe('a list that owes a rest and the most lists that stand aside behind it, handed in one piece', () => {
  it('are all carried out and answered in their order, and none is told that it was dropped', async () => {
    const p = await page()
    await p.inOnePiece(RUNS, ...proofs(2, LAST_ASIDE))
    await p.settled()
    expect(requests(p)).toEqual(numbers(1, LAST_ASIDE))
    expect(p.answers.flatMap(([, did]) => did)).not.toContain(BEHIND_EARLIER_SAID)
  })
})

describe('a list that arrives while the most lists stand aside', () => {
  it('is dropped whole: every action of it says at once that an earlier request was in work, before the rest ends and before a list that stands aside is carried out; nothing of it is done then or later, and the others are carried out in their order', async () => {
    const p = await page()
    const shown = shownOn(p)
    await p.inOnePiece(RUNS, ...proofs(2, LAST_ASIDE))
    expect(requests(p)).toEqual([1])
    await p.inOnePiece([NO_ROOM, toast(NO_ROOM), toast(NO_ROOM)])
    expect([requests(p), p.answerOf(NO_ROOM), MadeChannel.waiting.length, frames.asked]).toEqual([[1, NO_ROOM], [BEHIND_EARLIER_SAID, BEHIND_EARLIER_SAID], 1, 0])
    await p.settled()
    expect(requests(p)).toEqual([1, NO_ROOM, ...numbers(2, LAST_ASIDE)])
    expect([shown.has(`Proof ${NO_ROOM}`), shown.has('Proof 2'), shown.has(`Proof ${LAST_ASIDE}`)]).toEqual([false, true, true])
  })

  it('finds room again once those that stood aside are heard: a list handed then is carried out, and none is carried out twice', async () => {
    const p = await page()
    await p.inOnePiece(RUNS, ...proofs(2, NO_ROOM))
    await p.settled()
    await p.inOnePiece(proof(NO_ROOM + 1))
    await p.settled()
    expect(requests(p)).toEqual([1, NO_ROOM, ...numbers(2, LAST_ASIDE), NO_ROOM + 1])
    expect(p.answerOf(NO_ROOM + 1)?.[0].startsWith(DID.done)).toBe(true)
  })
})

describe('1,000 lists of one action behind a list that owes a rest, handed in one piece', () => {
  it('are carried out in their order as far as they find room aside, and every later one is told that it was dropped: one answer for each, and no channel, frame or timer of it is left', async () => {
    const p = await page()
    await p.inOnePiece(RUNS, ...proofs(2, LAST_ASIDE))
    const timers = vi.getTimerCount()
    const sends = p.sends()
    await p.inOnePiece(...proofs(NO_ROOM, 1001))
    const gone = 1000 - MOST_LISTS_ASIDE
    expect([p.answers.length - 1, p.sends() - sends, vi.getTimerCount() - timers]).toEqual([gone, gone, 0])
    expect(p.answers.slice(1).every(([request, did], at) => request === NO_ROOM + at && did.length === 1 && did[0] === BEHIND_EARLIER_SAID)).toBe(true)
    await p.settled()
    expect(requests(p).slice(gone + 1)).toEqual(numbers(2, LAST_ASIDE))
    expect([p.answers.length, MadeChannel.open, frames.waiting.size]).toEqual([1001, 0, 0])
  }, 120_000)
})

describe('a list with no number of a request and an event that cannot be read, where they arrive while the most lists stand aside', () => {
  it('are dropped unsaid: nothing is sent, nothing of them is done and nothing is thrown', async () => {
    const p = await page()
    const shown = shownOn(p)
    await p.inOnePiece(RUNS, ...proofs(2, LAST_ASIDE))
    const sends = p.sends()
    p.stream().emit('ui', { diagram: null, actions: [toast(NO_ROOM)] })
    // An event with no letters to read.
    p.stream().emit('ui', undefined)
    await drained()
    expect([p.sends() - sends, requests(p)]).toEqual([0, [1]])
    await p.settled()
    expect([requests(p), shown.has(`Proof ${NO_ROOM}`), shown.has(`Proof ${LAST_ASIDE}`)]).toEqual([numbers(1, LAST_ASIDE), false, true])
  })
})

describe('a live event and a change of the drawing by another that arrive while the most lists stand aside', () => {
  it('are laid aside and heard in their place, where a list that arrives then is dropped', async () => {
    const p = await page()
    await p.inOnePiece(RUNS, ...proofs(2, LAST_ASIDE))
    p.stream().emit('live', { events: [{ shape: 'press' }], by: 'a script' })
    await p.inOnePiece(proof(NO_ROOM))
    p.server.change(PLACE, printShop(600))
    await drained()
    expect([p.answerOf(NO_ROOM), seen.happened.includes(LIVE_SHOWN), seen.happened.includes(FETCHED)]).toEqual([[BEHIND_EARLIER_SAID], false, false])
    await p.settled()
    const order = seen.happened.filter((one) => one === LIVE_SHOWN || one === FETCHED || one.endsWith('is answered'))
    expect(order).toEqual([answered(1), answered(NO_ROOM), ...numbers(2, LAST_ASIDE).map(answered), LIVE_SHOWN, FETCHED])
  })
})

/** A generator of numbers from 0 up to 1 that gives the same row at every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

describe('200 seeded rows of two to four lists, handed in one piece, where every list that is carried out takes longer than the bound', () => {
  const AT_ONCE: object[][] = [[SPEED], [{ type: 'playback', do: 'sendOne' }], [{ type: 'playback', do: 'route' }], [{ type: 'playback', do: 'luck', luck: 'own' }], [{ type: 'raiseLayer', do: 'putAllBack' }], [{ type: 'view', waits: false }], [{ type: 'flow', do: 'burst' }]]
  const OTHER: object[][] = [[toast(1)], [PAUSE], [whatIf(THIRD)], [whatIf(null), toast(2)], [STEP], [{ type: 'select', shapes: ['press'] }], [{ type: 'factory', view: 'observe' }], [{ type: 'factory', view: 'simulate' }]]
  const STATES: State[] = ['at rest', 'a what-if on the stage', 'in Basic']
  /** What the stream brings beside a list: a live event, or a change of the drawing by another program. */
  type Brought = object[] | 'a live event' | 'a change'

  it(
    'answer and end to the letter as on a page whose clock stands still: every answer in its order, the report, the what-if, the speed, the status, the playhead, the toasts and the live events',
    async () => {
      const next = seeded(5290)
      const draw = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]
      /** The rows that differ, by their numbers. */
      const differ: number[] = []
      const rests = { past: 0, still: 0 }
      for (let row = 0; row < 200; row++) {
        const brought: Brought[] = []
        const lists = 2 + Math.floor(next() * 3)
        for (let at = 0; at < lists; at++) {
          const lot = next()
          brought.push(lot < 0.45 ? pairs(1 + Math.floor(next() * 3)) : lot < 0.75 ? draw(AT_ONCE) : draw(OTHER))
          const beside = next()
          if (at < lists - 1 && beside < 0.25) brought.push(beside < 0.15 ? 'a live event' : 'a change')
        }
        const ends = async (step: number) => {
          const p = await page(step, STATES[row % STATES.length])
          let request = 0
          for (const thing of brought) {
            if (thing === 'a live event') p.stream().emit('live', { events: [{ shape: 'press' }], by: 'a script' })
            else if (thing === 'a change') p.server.change(PLACE, printShop(600 + request))
            else p.hand(++request, ...thing)
            await drained()
          }
          await p.settled()
          return { said: JSON.stringify([p.answers, pageNow(), seen.happened.filter((one) => one === LIVE_SHOWN || one === LIVE_PASSED)]), rests: frames.asked }
        }
        const past = await ends(PAST)
        const still = await ends(0)
        rests.past += past.rests
        rests.still += still.rests
        if (past.said !== still.said) differ.push(row)
      }
      expect(differ).toEqual([])
      expect(rests).toEqual({ past: 611, still: 182 })
    },
    900_000,
  )
})
