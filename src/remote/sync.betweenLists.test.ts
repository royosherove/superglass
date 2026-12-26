// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { runCommand } from '../commands/registry'
import { REDO_DELAY, useRun } from '../factory'
import { MOST_RUNS_OF_A_LIST } from '../factory/begunByAList'
import { factoryDoc, HOUR } from '../factory/engine/testkit'
import { resetLucks } from '../factory/lucks/live'
import { pickScenario } from '../factory/runStore'
import type { ArchDocument, Scenario } from '../model/types'
import { useUI } from '../store/uiStore'
import { useStory } from '../ui/factory/story/store'
import { FRAME_BOUND_MS } from './betweenLists'
import { drained, frames, MadeChannel, madeTurnsAndFrames, pageSeen, toTheEnd, turn } from './betweenListsTestkit'
import { BEHIND_EARLIER_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { later, madeClock, personPresses } from './luckTestkit'
import { SEND_SAID } from './sendAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { currentViewState } from './uiActions'

/*
 * Behind a list of view actions during which a run was tried the page rests before it takes the next thing of
 * its stream. Each list is handed to the listener of the stream of a page, as the server sends it, over the
 * real registry of commands, the real stores and the real engine. Turns of the thread and frames are counted
 * and handed on by the row, the bound of a frame is held by the made clock: no row waits.
 *
 * In one piece: as a browser hands the events of one piece of its stream. One is handed, every promise that is
 * ready runs to its end, the next is handed, and no timer and no turn of the thread passes between.
 */

/** What a row reads of the page: the total of tries as it is (also where the row switched the rest off), and what happened in its order. */
const seen = vi.hoisted(() => ({ restOff: false, tried: (): number => 0, happened: [] as string[] }))
vi.mock('../factory/begunByAList', async (original) => {
  const real = await original<typeof import('../factory/begunByAList')>()
  seen.tried = real.runsTriedInAll
  // A page that reads no try owes no rest while its clock stands still (./testkit.ts): the page that a row holds a page with the rest against.
  return { ...real, runsTriedInAll: () => (seen.restOff ? 0 : real.runsTriedInAll()) }
})
vi.mock('../sim/liveFeed', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  receiveFeedMessage: () => void seen.happened.push('a live event is shown'),
  passOverFeedMessage: () => void seen.happened.push('a live event is passed over'),
}))
vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A turn of the thread of the row's own, by the runner's clock as it was before a made clock stood. */
const immediate = setImmediate
const aTurnOfTheRow = (): Promise<void> => new Promise((resolve) => immediate(resolve))
/** The channel of the page itself. */
const PageChannel = MessageChannel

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
const STEP = { type: 'playback', do: 'step' }
const SPEED = { type: 'playback', do: 'speed', speed: 'faster' }
const SEND = { type: 'playback', do: 'sendOne' }
const PAUSE = { type: 'playback', do: 'pause' }
const toast = (at: number): object => ({ type: 'toast', message: `Proof ${at}` })
/** `count` times a what-if, the two by turns, and a step behind it: each pair has the page try a run. */
const pairs = (count: number): object[] => Array.from({ length: count * 2 }, (_, at) => (at % 2 === 1 ? STEP : whatIf((at / 2) % 2 === 0 ? THIRD : SLOW)))
const staged = (): unknown => useRun.getState().whatIf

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

type State = 'at rest' | 'a what-if on the stage' | 'in Basic' | 'with no run on the stage'

/** A page that follows the print shop in Simulate with the load of its day worked out, and what it answered to each numbered request, in the order of the answers. `rest` false: the page of the base, which owes no rest. */
async function page(state: State = 'at rest', rest = true, drawing: ArchDocument = printShop()) {
  leave()
  seen.restOff = !rest
  personPresses()
  later(60_000)
  const server = workspace({ [PLACE]: drawing, [ELSEWHERE]: printShop(800) })
  const answers: Array<[number, string[]]> = []
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const said = path.endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[]; waiting?: unknown }) : {}
    if (said.request !== undefined && said.did !== undefined) {
      answers.push([said.request, said.did])
      seen.happened.push(`list ${said.request} is answered`)
    }
    if (said.request !== undefined && said.waiting !== undefined) seen.happened.push(`list ${said.request} waits for the hand`)
    if ((init?.method ?? 'GET') === 'GET' && path.endsWith(`/diagrams/${PLACE}`)) seen.happened.push('the drawing is fetched')
    return served(input, init)
  })
  expect(await openWorkspaceDiagram(PLACE)).toBe(true)
  await go(500)
  if (state !== 'with no run on the stage') {
    pickScenario(DAY)
    useRun.getState().setWhatIf(null)
    useRun.getState().wantPart('load')
    useRun.getState().ensure()
    await go(REDO_DELAY + 50)
  }
  if (state === 'a what-if on the stage') useRun.getState().setWhatIf(SLOW)
  if (state === 'in Basic') useUI.getState().setAppMode('basic')
  await go(REDO_DELAY + 50)
  // A page that remembers the day of an earlier page works its run out as it opens: this one is to have none.
  if (state === 'with no run on the stage') useRun.setState({ run: null, status: 'none' })
  useUI.setState({ toasts: [], dialog: null })
  seen.happened.length = 0
  madeTurnsAndFrames()
  const stream = (): Stream => Stream.open[Stream.open.length - 1]
  /** Hands the listener a list as the server sends it. */
  const hand = (request: number, ...actions: object[]): void => stream().emit('ui', { diagram: null, request, actions })
  return {
    server,
    answers,
    stream,
    hand,
    /** Hands the listener these lists in one piece. */
    async inOnePiece(...lists: Handed[]): Promise<void> {
      for (const [request, ...actions] of lists) {
        hand(request, ...actions)
        await drained()
      }
    },
    /** Every rest ends, what was laid aside is heard, and the made clock moves on until the page stands still. */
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
    /** A listener of a store that the row lays is taken away when the page is left. */
    until: (stop: () => void): void => void unheard.push(stop),
  }
}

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
  seen.restOff = false
  vi.useRealTimers()
  pageClock()
})

describe('two lists that each try a run, handed to the listener in one piece', () => {
  it('have a turn of the thread, a key of the person, one frame and a turn behind the frame between them: the second list writes behind all four', async () => {
    const p = await page()
    const order: string[] = []
    p.until(
      useRun.subscribe((now, was) => {
        if (now.whatIf === SLOW && was.whatIf !== SLOW) order.push('the second list writes')
      }),
    )
    const hears = (): void => void order.push('the key of the person is heard')
    window.addEventListener('keydown', hears)
    p.until(() => window.removeEventListener('keydown', hears))
    immediate(() => {
      order.push('a turn that the row queued')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))
    })
    await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW), STEP])
    await aTurnOfTheRow()
    await turn()
    requestAnimationFrame(() => void order.push('a frame is drawn'))
    frames.draw()
    await drained()
    await turn()
    order.push('a turn behind the frame')
    await toTheEnd()
    expect(order).toEqual(['a turn that the row queued', 'the key of the person is heard', 'a frame is drawn', 'a turn behind the frame', 'the second list writes'])
    expect(p.answers.map(([request]) => request)).toEqual([1, 2])
  })

  it('rest by the channel of the page itself: both lists are carried out and answered', async () => {
    const p = await page()
    vi.stubGlobal('MessageChannel', PageChannel)
    await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW), STEP])
    expect([p.answers.length, staged()]).toEqual([1, THIRD])
    for (let at = 0; at < 5000 && p.answers.length < 2; at++) {
      await aTurnOfTheRow()
      frames.draw()
    }
    expect([p.answers.map(([request]) => request), staged()]).toEqual([[1, 2], SLOW])
  })
})

describe('a list alone that tries a run', () => {
  it('is answered before the frame of its rest is asked, in the words of a page with no rest', async () => {
    const p = await page()
    await p.inOnePiece([1, whatIf(THIRD), STEP])
    expect([p.answers.length, frames.asked, MadeChannel.waiting.length]).toEqual([1, 0, 1])
    await turn()
    expect(frames.asked).toBe(1)
    const withRest = p.answers[0]
    const base = await page('at rest', false)
    await base.inOnePiece([1, whatIf(THIRD), STEP])
    expect([withRest, MadeChannel.made, frames.asked]).toEqual([base.answers[0], 0, 0])
  })
})

describe('three lists that each send one piece of work, handed in one piece', () => {
  it('are answered as a page with no rest answers them: none is dropped behind an earlier request', async () => {
    // Each page has a print shop of its own: a run that an earlier page worked out for the same shop would stand ready, and no run would be tried.
    const sent = async (rest: boolean) => {
      const p = await page('with no run on the stage', rest, printShop(400, rest ? 910 : 920))
      const before = seen.tried()
      await p.inOnePiece([1, SEND])
      const triedByFirst = seen.tried() - before
      await p.inOnePiece([2, SEND], [3, SEND])
      await p.settled()
      return { answers: p.answers, triedByFirst, rests: frames.asked }
    }
    const withRest = await sent(true)
    const base = await sent(false)
    expect(withRest.answers).toEqual(base.answers)
    expect(withRest.answers.map(([request]) => request)).toEqual([1, 2, 3])
    expect(withRest.answers.flatMap(([, did]) => did)).not.toContain(BEHIND_EARLIER_SAID)
    expect(withRest.answers.map(([, did]) => did)).toEqual([[SEND_SAID.sentIntoNewRun], [SEND_SAID.sent], [SEND_SAID.sent]])
    expect([withRest.triedByFirst, withRest.rests, base.rests]).toEqual([1, 1, 0])
  })
})

describe('what the stream brings during a rest', () => {
  it('is heard behind the rest in the order of the stream: a list that sets the speed is done, a live event is shown, and a change of another is fetched behind them', async () => {
    const p = await page()
    await p.inOnePiece([1, whatIf(THIRD), STEP])
    p.hand(2, SPEED)
    await drained()
    p.stream().emit('live', { events: [{ shape: 'press' }], by: 'a script' })
    await drained()
    p.server.change(PLACE, printShop(600))
    await drained()
    expect(seen.happened).toEqual(['list 1 is answered'])
    await p.settled()
    expect(seen.happened).toEqual(['list 1 is answered', 'list 2 is answered', 'a live event is shown', 'the drawing is fetched'])
    expect(p.answerOf(2)).not.toEqual([BEHIND_EARLIER_SAID])
    expect(p.answerOf(2)?.[0].startsWith(DID.done)).toBe(true)
  })

  it('is not laid aside where it is of the person: the command of the next step is carried out at once during a rest', async () => {
    const p = await page()
    await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW)])
    const before = useRun.getState().beat
    runCommand('run.stepForward')
    expect([useRun.getState().beat !== before, staged(), p.answers.length]).toEqual([true, THIRD, 1])
    await p.settled()
    expect([staged(), p.answers.length]).toEqual([SLOW, 2])
  })

  it('is judged as it is heard: while a name is typed a list that sets the speed is dropped with the word of the busy hand and a pause waits for the hand, as on a page with no rest where they arrive then', async () => {
    const typed = async (rest: boolean) => {
      const p = await page('at rest', rest)
      await p.inOnePiece([1, whatIf(THIRD), STEP])
      if (!rest) useUI.setState({ editing: { type: 'node', id: 'press' } })
      await p.inOnePiece([2, SPEED], [3, PAUSE])
      useUI.setState({ editing: { type: 'node', id: 'press' } })
      await toTheEnd()
      const whileTyped = [p.answerOf(2), p.answerOf(3), seen.happened.includes('list 3 waits for the hand')]
      useUI.setState({ editing: null })
      await go(5000)
      await toTheEnd()
      return { whileTyped, later: p.answerOf(3) }
    }
    const withRest = await typed(true)
    expect(withRest.whileTyped).toEqual([[`${DID.busy}. ${handBusySaid('typing')}`], undefined, true])
    expect(withRest.later?.[0].startsWith(DID.waited)).toBe(true)
    expect(withRest).toEqual(await typed(false))
  })
})

describe('a list during which no run was tried', () => {
  const FLOODS: Array<[string, (at: number) => object]> = [
    ['speeds, two by turns', (at) => ({ type: 'playback', do: 'speed', speed: at % 2 === 0 ? 'faster' : 'slower' })],
    ['what-ifs, two and none by turns', (at) => whatIf([THIRD, SLOW, null][at % 3])],
    ['a what-if and a toast by turns', (at) => (at % 2 === 0 ? whatIf(at % 4 === 0 ? THIRD : SLOW) : toast(at))],
  ]
  it.each(FLOODS)(
    'owes no rest while the clock of the row stands still: 200 lists of %s ask for no turn, no frame and no timer of the rest, and the stores are written as on a page with no rest',
    async (_, action) => {
      const flood = async (rest: boolean) => {
        const p = await page('at rest', rest)
        let writes = 0
        p.until(useRun.subscribe(() => void writes++))
        p.until(useUI.subscribe(() => void writes++))
        const before = seen.tried()
        const timers = vi.getTimerCount()
        for (let list = 1; list <= 200; list++) await p.inOnePiece([list, ...Array.from({ length: 50 }, (_, at) => action(at))])
        return { writes, tried: seen.tried() - before, turns: MadeChannel.made, frames: frames.asked, timers: vi.getTimerCount() - timers, answered: p.answers.length }
      }
      const withRest = await flood(true)
      expect(withRest).toEqual(await flood(false))
      expect([withRest.tried, withRest.turns, withRest.frames, withRest.answered]).toEqual([0, 0, 0, 200])
    },
    300_000,
  )
})

describe('a page in the background', () => {
  it('rests by one turn of the thread: no frame and no timer is asked, and two lists are both carried out and answered', async () => {
    const hidden = async (rest: boolean) => {
      const p = await page('at rest', rest)
      pageSeen(false)
      const before = vi.getTimerCount()
      await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW), STEP])
      const timers = vi.getTimerCount() - before
      await toTheEnd()
      return { timers, answered: p.answers, staged: staged(), frames: frames.asked }
    }
    const withRest = await hidden(true)
    const turns = MadeChannel.made
    expect(withRest).toEqual(await hidden(false))
    expect([withRest.answered.map(([request]) => request), withRest.staged, withRest.frames, turns]).toEqual([[1, 2], SLOW, 0, 3])
  })
})

describe('a frame that does not come on a page that is seen', () => {
  it('ends the rest by its bound: the next list is taken when the made clock has passed the bound, and not before', async () => {
    const p = await page()
    await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW), STEP])
    await turn()
    await go(FRAME_BOUND_MS - 1)
    expect([staged(), MadeChannel.waiting.length, frames.waiting.size]).toEqual([THIRD, 0, 1])
    await go(1)
    expect([staged(), MadeChannel.waiting.length, frames.waiting.size]).toEqual([THIRD, 1, 0])
    await toTheEnd()
    expect([staged(), p.answers.map(([request]) => request)]).toEqual([SLOW, [1, 2]])
  })
})

describe('the end of the session during a rest', () => {
  it.each(['the tab lets go of its diagram', 'another diagram takes the stage'])('drops what was laid aside where %s: nothing of it is done then or later, and no frame, channel or timer of the rest is left', async (how) => {
    const p = await page()
    await p.inOnePiece([1, whatIf(THIRD), STEP], [2, whatIf(SLOW), STEP], [3, toast(3)])
    await turn()
    expect([frames.waiting.size, staged()]).toEqual([1, THIRD])
    if (how === 'the tab lets go of its diagram') {
      disconnectFromWorkspace()
      expect(vi.getTimerCount()).toBe(0)
    } else expect(await openWorkspaceDiagram(ELSEWHERE)).toBe(true)
    expect([frames.waiting.size, MadeChannel.open]).toEqual([0, 0])
    await toTheEnd()
    await go(40_000)
    await toTheEnd()
    expect([staged() === SLOW, useUI.getState().toasts.map((one) => one.message).includes('Proof 3'), p.answers.map(([request]) => request)]).toEqual([false, false, [1]])
  })
})

describe('20 lists of 50, a what-if and a step by turns, handed in one piece', () => {
  it(
    'begin as many runs as on a page with no rest, the most of a list each, with one rest behind each list and never more than the most of a list between two frames',
    async () => {
      const flood = async (rest: boolean) => {
        const p = await page('at rest', rest)
        const before = seen.tried()
        const atFrame = [0]
        for (let list = 1; list <= 20; list++) await p.inOnePiece([list, ...pairs(25)])
        const inOnePiece = seen.tried() - before
        for (;;) {
          if (await turn()) continue
          if (frames.waiting.size === 0) break
          atFrame.push(seen.tried() - before)
          frames.draw()
          await drained()
        }
        const tried = seen.tried() - before
        atFrame.push(tried)
        await go(REDO_DELAY + 50)
        return { inOnePiece, tried, rests: frames.asked, most: Math.max(...atFrame.slice(1).map((at, frame) => at - atFrame[frame])), later: seen.tried() - before - tried, answered: p.answers.length }
      }
      const MOST = MOST_RUNS_OF_A_LIST
      expect(await flood(true)).toEqual({ inOnePiece: MOST, tried: 20 * MOST, rests: 20, most: MOST, later: 1, answered: 20 })
      expect(await flood(false)).toEqual({ inOnePiece: 20 * MOST, tried: 20 * MOST, rests: 0, most: 20 * MOST, later: 1, answered: 20 })
    },
    300_000,
  )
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

describe('seeded rows of two to four lists, handed in one piece', () => {
  const ROWS = 200
  const AT_ONCE: object[][] = [[SPEED], [SEND], [{ type: 'playback', do: 'route' }], [{ type: 'playback', do: 'luck', luck: 'own' }], [{ type: 'raiseLayer', do: 'putAllBack' }], [{ type: 'view', waits: false }], [{ type: 'flow', do: 'burst' }]]
  const OTHER: object[][] = [[toast(1)], [PAUSE], [whatIf(THIRD)], [whatIf(null), toast(2)], [STEP], [{ type: 'select', shapes: ['press'] }], [{ type: 'factory', view: 'observe' }], [{ type: 'factory', view: 'simulate' }]]
  const STATES: State[] = ['at rest', 'a what-if on the stage', 'in Basic']
  /** What the stream brings beside a list: a live event, or a change of the drawing by another program. */
  type Brought = object[] | 'a live event' | 'a change'

  it(
    'answer and end to the letter as on a page with no rest: every answer in its order, the report, the what-if, the speed, the status, the playhead, the toasts and the live events',
    async () => {
      const next = seeded(5290)
      const draw = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]
      const odd: string[] = []
      const held = { rested: 0, atOnce: 0, live: 0, change: 0 }
      for (let row = 0; row < ROWS; row++) {
        const brought: Brought[] = []
        const lists = 2 + Math.floor(next() * 3)
        let atOnce = false
        for (let at = 0; at < lists; at++) {
          const lot = next()
          if (lot >= 0.45 && lot < 0.75) atOnce = true
          brought.push(lot < 0.45 ? pairs(1 + Math.floor(next() * 3)) : lot < 0.75 ? draw(AT_ONCE) : draw(OTHER))
          const beside = next()
          if (at < lists - 1 && beside < 0.25) brought.push(beside < 0.15 ? 'a live event' : 'a change')
        }
        const ends = async (rest: boolean) => {
          const p = await page(STATES[row % STATES.length], rest)
          let request = 0
          for (const thing of brought) {
            if (thing === 'a live event') p.stream().emit('live', { events: [{ shape: 'press' }], by: 'a script' })
            else if (thing === 'a change') p.server.change(PLACE, printShop(600 + request))
            else p.hand(++request, ...thing)
            await drained()
          }
          await p.settled()
          return { said: JSON.stringify([p.answers, pageNow(), seen.happened.filter((one) => one.startsWith('a live event'))]), rests: frames.asked }
        }
        const withRest = await ends(true)
        const base = await ends(false)
        if (withRest.rests > 0) held.rested++
        if (atOnce) held.atOnce++
        if (brought.includes('a live event')) held.live++
        if (brought.includes('a change')) held.change++
        const from = [...withRest.said].findIndex((letter, at) => letter !== base.said[at])
        if (withRest.said !== base.said) odd.push(`row ${row} ${JSON.stringify(brought).slice(0, 300)}: ${withRest.said.slice(Math.max(0, from - 80), from + 80)} | ${base.said.slice(Math.max(0, from - 80), from + 80)}`)
      }
      expect(odd.slice(0, 3)).toEqual([])
      expect(odd).toHaveLength(0)
      expect(held).toEqual({ rested: 117, atOnce: 131, live: 59, change: 39 })
    },
    900_000,
  )
})

describe('changes of the drawing by another with a list between them, laid aside during one rest', () => {
  type Brought = object[] | 'a change'
  type Then = 'nothing' | 'clock 30' | 'clock 300 then all' | 'two turns'
  /** A stream: what it brings with what the row lets pass behind each, the thing behind which the page rests first, the made clock that passes behind the last, and how often the file is written. */
  interface Streamed {
    name: string
    state: State
    brought: ReadonlyArray<readonly [Brought, Then?]>
    restsBehind: number
    clockBehind: number
    changes: number
  }
  const WAITS_OFF = [{ type: 'view', waits: false }]
  const PLAY = [{ type: 'playback', do: 'play' }]
  const STREAMS: Streamed[] = [
    {
      name: 'with the made clock between its things and a what-if set between two changes',
      state: 'a what-if on the stage',
      brought: [[pairs(3), 'clock 30'], ['a change', 'clock 30'], [WAITS_OFF, 'clock 30'], [pairs(1)], ['a change', 'clock 300 then all'], [pairs(8), 'two turns']],
      restsBehind: 0,
      clockBehind: 0,
      changes: 2,
    },
    { name: 'in one piece with three changes', state: 'at rest', brought: [[pairs(7)], [WAITS_OFF], ['a change'], [pairs(3)], ['a change'], ['a change']], restsBehind: 0, clockBehind: 300, changes: 3 },
    { name: 'in one piece with a list between two changes that sets the run playing', state: 'at rest', brought: [[[SEND]], [[STEP, STEP, STEP]], [pairs(3)], ['a change'], [PLAY], ['a change']], restsBehind: 1, clockBehind: 300, changes: 2 },
  ]

  /** Another program writes the file at this moment. The word of it reaches the page when the answer is called. */
  const writtenByAnother = (p: Awaited<ReturnType<typeof page>>, cutterAt: number): (() => void) => {
    const stream = p.stream()
    let arrives = (): void => {}
    const onItsWay = vi.spyOn(stream, 'emit').mockImplementationOnce((type, data) => {
      arrives = () => stream.emit(type, data)
    })
    p.server.change(PLACE, printShop(cutterAt))
    onItsWay.mockRestore()
    return () => arrives()
  }

  /**
   * How a page ends that the stream is handed to. `heardLate`: the page owes no rest and its link holds back what
   * the stream brings behind the list of the first rest. Each file is written at its moment all the same, and the
   * page is handed what was held back, in its order, when a page with the rest hears what it laid aside.
   */
  const ends = async ({ state, brought, restsBehind, clockBehind }: Streamed, rest: boolean, heardLate = false) => {
    const p = await page(state, rest)
    let heldBack: Array<() => void> | null = heardLate ? [] : null
    const handLate = async (): Promise<void> => {
      for (const arrives of heldBack ?? []) {
        arrives()
        await drained()
      }
      heldBack = null
    }
    let request = 0
    for (const [at, [thing, then = 'nothing']] of brought.entries()) {
      const asked = thing === 'a change' ? request : ++request
      const arrives = thing === 'a change' ? writtenByAnother(p, 600 + asked) : () => p.hand(asked, ...thing)
      if (heldBack !== null && at > restsBehind) heldBack.push(arrives)
      else {
        arrives()
        await drained()
      }
      if (then === 'clock 30') await go(30)
      if (then === 'two turns') for (let turns = 0; turns < 2; turns++) await turn()
      if (then === 'clock 300 then all') {
        await go(300)
        await handLate()
        await toTheEnd()
      }
    }
    await go(clockBehind)
    await handLate()
    await p.settled()
    return {
      said: JSON.stringify([p.answers, pageNow(), seen.happened.filter((one) => one.startsWith('a live event'))]),
      fetched: seen.happened.filter((one) => one === 'the drawing is fetched').length,
    }
  }

  it.each(STREAMS)(
    '$name: the file is fetched once, as it stands when the first change is heard, and the page answers and ends to the letter as a page with no rest that hears the stream as late',
    async (stream) => {
      const withRest = await ends(stream, true)
      const heardLate = await ends(stream, false, true)
      const inOnePiece = await ends(stream, false)
      expect(withRest.said).toBe(heardLate.said)
      expect([withRest.fetched, heardLate.fetched, inOnePiece.fetched]).toEqual([1, 1, stream.changes])
    },
  )
})
