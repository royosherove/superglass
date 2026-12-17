import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Straight routes stand in for the router's; how often the flow graph is built from them is counted.
const routes = vi.hoisted(() => ({ read: 0 }))
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return {
    getRoutes: (doc: Parameters<typeof straightRoutes>[0]) => {
      routes.read++
      return straightRoutes(doc)
    },
  }
})

// What the feed asks of the AI factory stage is noted on its way out; the stage itself is the real one.
const stage = vi.hoisted(() => ({ stirred: [] as Array<{ node: string } | { edge: string }>, count: 0, keep: true }))
vi.mock('../factory/stage', async (original) => {
  const real = await original<typeof import('../factory/stage')>()
  return {
    ...real,
    liveStir: (at: { node: string } | { edge: string }) => {
      stage.count++
      if (stage.keep) stage.stirred.push(at)
      real.liveStir(at)
    },
  }
})

import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { itByTheClock } from '../testing/time'
import { connectLiveFeed, disconnectLiveFeed, emitFlowEvent, emitFlowEvents, normalizeFeedUrl, passOverFeedMessage, receiveFeedMessage, resetLiveFeed, stopLiveEvents, useLiveFeed } from './liveFeed'
import type { FeedSocket, FlowEvent } from './liveFeed'
import { flowIsAnimating } from './pulse'
import { advanceFlow, flowApi, flowEngine, useSim } from './simStore'
import { docOf } from './testkit'

const FRAME = 1 / 60

function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Web app', sim: { rate: 4 } },
      { id: 'b', x: 240, label: 'API', sim: { delay: 0 } },
      { id: 'c', x: 480, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

function frames(seconds: number): void {
  const n = Math.round(seconds / FRAME)
  for (let i = 0; i < n; i++) advanceFlow(FRAME)
}

/** A stand-in for the browser's WebSocket that the test drives by hand. */
class FakeSocket implements FeedSocket {
  static opened: FakeSocket[] = []
  binaryType = 'blob'
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  closed = false
  url: string

  constructor(url: string) {
    this.url = url
    FakeSocket.opened.push(this)
  }

  close(): void {
    this.closed = true
  }

  static last(): FakeSocket {
    return FakeSocket.opened[FakeSocket.opened.length - 1]
  }
}

const fake = { socket: (url: string) => new FakeSocket(url) }

/** Each test starts an hour after the last one, so one test's counter throttling never reaches into the next. */
let clock = Date.UTC(2030, 0, 1)

beforeEach(() => {
  clock += 3_600_000
  vi.useFakeTimers({ now: clock })
  // The live feed is a feature of the Basic interface (what it does while AI factory is up: interface.test.ts).
  useUI.setState({ appMode: 'basic' })
  FakeSocket.opened = []
  disconnectLiveFeed()
  useDoc.getState().setDocument(flowDoc())
  useSim.getState().stop()
  advanceFlow(FRAME)
  // The counts begin with the page: Connect wipes nothing.
  resetLiveFeed()
  FakeSocket.opened = []
  stage.stirred.length = 0
  stage.count = 0
  stage.keep = true
})

afterEach(() => {
  disconnectLiveFeed()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

/** In Basic an event is packets and nothing else: the stage of the other interface never hears of it. */
function basicStirsNothing(): void {
  expect(useUI.getState().appMode).toBe('basic')
  expect(stage.count).toBe(0)
}

describe('emitFlowEvent', () => {
  afterEach(basicStirsNothing)

  it('from / to sends packets along that connector and stops where it ends', () => {
    expect(emitFlowEvent({ from: 'web app', to: 'api', count: 2, color: '#ff0000' })).toBe(true)
    expect(flowEngine.packets).toHaveLength(1)
    expect(flowEngine.packets[0]).toMatchObject({ edgeId: 'ab', t: 0, color: '#ff0000', reverse: false })
    expect(useLiveFeed.getState()).toMatchObject({ shown: 1, ignored: 0 })
    frames(1.3)
    // Both arrived at API and neither was passed on to the database: an event is one real hop.
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.stats.delivered).toBe(2)
    expect(flowEngine.stats.perNode).toEqual({ a: 2, b: 2 })
  })

  it('rides a connector backwards for a reply', () => {
    expect(emitFlowEvent({ from: 'API', to: 'Web app' })).toBe(true)
    expect(flowEngine.packets[0]).toMatchObject({ edgeId: 'ab', t: 1, reverse: true })
    frames(1.1)
    expect(flowEngine.stats.perNode).toEqual({ b: 1, a: 1 })
  })

  it('node makes a shape emit and the packet follows the diagram from there', () => {
    expect(emitFlowEvent({ node: 'Web app', color: 'green' })).toBe(true)
    expect(flowEngine.packets[0]).toMatchObject({ edgeId: 'ab', color: '#1fa64a' })
    frames(1.5)
    expect(flowEngine.packets[0]).toMatchObject({ edgeId: 'bc', color: '#1fa64a' })
    frames(1)
    expect(flowEngine.stats.delivered).toBe(1)
  })

  it('animates while the simulation is not playing, and lets the scene rest afterwards', () => {
    expect(useSim.getState().playing).toBe(false)
    expect(flowIsAnimating()).toBe(false)
    emitFlowEvent({ from: 'Web app', to: 'API' })
    expect(flowIsAnimating()).toBe(true)
    frames(0.5)
    expect(flowEngine.packets[0].t).toBeCloseTo(0.5, 6)
    frames(1.2)
    expect(flowIsAnimating()).toBe(false)
    expect(useSim.getState().stats).toMatchObject({ delivered: 1, inFlight: 0 })
    // The sources stayed silent throughout.
    expect(flowEngine.stats.emitted).toBe(1)
  })

  it('keeps travelling through a pause, while the simulated traffic holds still', () => {
    useSim.getState().play()
    frames(0.8)
    emitFlowEvent({ from: 'API', to: 'Database', color: '#00ff00' })
    frames(0.2)
    useSim.getState().pause()
    const isLive = (p: { color: string }) => p.color === '#00ff00'
    const traffic = flowEngine.packets.filter((p) => !isLive(p)).map((p) => p.t)
    const live = flowEngine.packets.find(isLive)!.t
    expect(traffic.length).toBeGreaterThan(1)
    expect(useSim.getState().stats.moving).toBe(1)
    expect(flowIsAnimating()).toBe(true)
    frames(0.5)
    expect(flowEngine.packets.filter((p) => !isLive(p)).map((p) => p.t)).toEqual(traffic)
    expect(flowEngine.packets.find(isLive)!.t).toBeCloseTo(live + 0.5, 6)
    frames(1.2)
    expect(flowEngine.packets.some(isLive)).toBe(false)
    expect(flowIsAnimating()).toBe(false)
    expect(useSim.getState().stats.moving).toBe(0)
  })

  it('ignores, and counts, what it cannot show', () => {
    expect(emitFlowEvent({ from: 'Web app', to: 'Mars' })).toBe(false)
    expect(emitFlowEvent({ node: 'Nobody' })).toBe(false)
    expect(emitFlowEvent({} as never)).toBe(false)
    expect(emitFlowEvent(null as never)).toBe(false)
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowIsAnimating()).toBe(false)
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({
      shown: 0,
      ignored: 4,
      lastIgnored: 'An event must be an object such as { "from": "A", "to": "B" }.',
    })
  })

  it('sees the diagram as it is now', () => {
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(false)
    useDoc.getState().updateNode('b', { label: 'Cache' })
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(true)
    useDoc.getState().removeEdges(['ab'])
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(false)
  })

  it('emitFlowEvents shows a batch and reports how many it could show', () => {
    expect(emitFlowEvents([{ from: 'Web app', to: 'API' }, { node: 'Nobody' }, { from: 'API', to: 'Database' }])).toBe(2)
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab', 'bc'])
    expect(useLiveFeed.getState()).toMatchObject({ shown: 2, ignored: 1 })
  })

  it('does not count an event as shown when the diagram is at its packet limit, and says why', () => {
    const doc = flowDoc()
    doc.settings.sim.maxPackets = 10
    useDoc.getState().setDocument(doc)
    advanceFlow(FRAME)
    const events = Array.from({ length: 50 }, () => ({ from: 'Web app', to: 'API' }))
    expect(emitFlowEvents(events)).toBe(10)
    expect(flowEngine.packets).toHaveLength(10)
    expect(emitFlowEvent({ from: 'Web app', to: 'API' })).toBe(false)
    expect(emitFlowEvent({ node: 'Web app' })).toBe(false)
    // Straight away, as a script would ask: no waiting for the next refresh of the counters.
    const status = flowApi.status()
    expect(status.feed).toMatchObject({
      shown: 10,
      ignored: 42,
      lastIgnored: 'The diagram is at its packet limit (10). Raise it under Diagram, Packet limit.',
    })
    expect(status.stats.atLimit).toBe(true)
    expect(status.stats.refused).toBe(42)
    // Once there is room again, events are shown again.
    frames(1.2)
    expect(emitFlowEvent({ from: 'Web app', to: 'API' })).toBe(true)
  })

  it('publishes its counters a few times a second however many events arrive', () => {
    let updates = 0
    const unsubscribe = useLiveFeed.subscribe(() => updates++)
    for (let i = 0; i < 500; i++) emitFlowEvent({ node: 'Nobody' })
    expect(updates).toBe(1)
    vi.advanceTimersByTime(250)
    expect(updates).toBe(2)
    expect(useLiveFeed.getState().ignored).toBe(500)
    vi.advanceTimersByTime(1000)
    expect(updates).toBe(2)
    unsubscribe()
  })
})

describe('connectLiveFeed', () => {
  afterEach(basicStirsNothing)

  it('opens a socket and shows each message it sends', () => {
    connectLiveFeed('localhost:9000', fake)
    const socket = FakeSocket.last()
    expect(socket.url).toBe('ws://localhost:9000/')
    expect(socket.binaryType).toBe('arraybuffer')
    expect(useLiveFeed.getState()).toMatchObject({ state: 'connecting', url: 'ws://localhost:9000/', messages: 0, problem: null })
    socket.onopen!()
    expect(useLiveFeed.getState().state).toBe('open')

    socket.onmessage!({ data: '{"from":"Web app","to":"API"}' })
    socket.onmessage!({ data: '[{"node":"API"},{"node":"Ghost"}]' })
    socket.onmessage!({ data: new TextEncoder().encode('{"from":"API","to":"Database","count":2}').buffer })
    socket.onmessage!({ data: 'not json' })
    socket.onmessage!({ data: 12345 })
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 5, shown: 3, ignored: 3, lastIgnored: 'A message was not text.' })
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab', 'bc', 'bc'])
    expect(flowIsAnimating()).toBe(true)
  })

  it('retries with growing waits when the connection drops, until told to stop', () => {
    connectLiveFeed('ws://feed.test/events', fake)
    FakeSocket.last().onclose!()
    expect(useLiveFeed.getState()).toMatchObject({
      state: 'retrying',
      problem: 'Could not reach ws://feed.test/events. Trying again.',
    })
    expect(FakeSocket.opened).toHaveLength(1)
    vi.advanceTimersByTime(999)
    expect(FakeSocket.opened).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.opened).toHaveLength(2)
    FakeSocket.last().onclose!()
    vi.advanceTimersByTime(1999)
    expect(FakeSocket.opened).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.opened).toHaveLength(3)

    FakeSocket.last().onopen!()
    expect(useLiveFeed.getState()).toMatchObject({ state: 'open', problem: null })
    FakeSocket.last().onclose!()
    expect(useLiveFeed.getState().problem).toBe('The connection to ws://feed.test/events closed. Reconnecting.')
    // Having been open resets the wait to the shortest one.
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.opened).toHaveLength(4)

    disconnectLiveFeed()
    expect(FakeSocket.last().closed).toBe(true)
    expect(useLiveFeed.getState()).toMatchObject({ state: 'off', problem: null })
    vi.advanceTimersByTime(60000)
    expect(FakeSocket.opened).toHaveLength(4)
  })

  it('stops listening to a socket it has let go of', () => {
    connectLiveFeed('ws://one.test', fake)
    const first = FakeSocket.last()
    const onmessage = first.onmessage!
    first.onopen!()
    connectLiveFeed('ws://two.test', fake)
    expect(first.closed).toBe(true)
    expect(first.onmessage).toBeNull()
    onmessage({ data: '{"from":"Web app","to":"API"}' })
    expect(flowEngine.packets).toHaveLength(0)
    expect(useLiveFeed.getState()).toMatchObject({ url: 'ws://two.test/', state: 'connecting', messages: 0 })
  })

  it('refuses an address that is not a WebSocket address', () => {
    connectLiveFeed('   ', fake)
    expect(FakeSocket.opened).toHaveLength(0)
    expect(useLiveFeed.getState()).toMatchObject({
      state: 'off',
      problem: 'Enter a WebSocket address, such as ws://localhost:8787.',
    })
    connectLiveFeed('ftp://example.com', fake)
    expect(FakeSocket.opened).toHaveLength(0)
  })

  it('explains when the browser will not even try', () => {
    connectLiveFeed('ws://blocked.test', {
      socket: () => {
        throw new Error('SecurityError')
      },
    })
    expect(useLiveFeed.getState().state).toBe('off')
    expect(useLiveFeed.getState().problem).toMatch(/^The browser refused this address\./)
    vi.advanceTimersByTime(60000)
    expect(useLiveFeed.getState().state).toBe('off')
  })

  it('ignores oversized messages and caps the events of one message', () => {
    connectLiveFeed('ws://feed.test', fake)
    const socket = FakeSocket.last()
    socket.onopen!()
    socket.onmessage!({ data: `"${'x'.repeat(1_000_001)}"` })
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 1, ignored: 1, lastIgnored: 'A message was too large.' })
    const many = JSON.stringify(Array.from({ length: 600 }, () => ({ node: 'Nobody' })))
    socket.onmessage!({ data: many })
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState().ignored).toBe(1 + 500 + 1)
  })
})

describe('in AI factory', () => {
  /** The engine as far as anything can tell it apart: its packets, every count, its graph and its revision. */
  const engine = () => ({
    packets: flowEngine.packets.length,
    stats: flowEngine.stats,
    dwelling: [...flowEngine.dwelling()],
    topology: flowEngine.topology,
    revision: flowEngine.revision,
  })

  const feed = () => flowApi.status().feed

  function enter(): void {
    useUI.getState().setAppMode('factory')
  }

  it('lights the connector and the two shapes it joins, each once: no packet, no counter of the engine moved', () => {
    enter()
    const before = engine()
    expect(emitFlowEvent({ from: 'web app', to: 'api', count: 200, color: '#ff0000' })).toBe(true)
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'a' }, { node: 'b' }])
    expect(engine()).toEqual(before)
    expect(flowEngine.pristine).toBe(true)
    expect(feed()).toMatchObject({ shown: 1, ignored: 0, lastIgnored: null })
    // Nothing of the data flow moves, so nothing of it asks to be drawn.
    expect(useSim.getState().stats).toMatchObject({ emitted: 0, inFlight: 0, moving: 0 })
  })

  it('lights the same connector, once, for a reply that rides it backwards in Basic', () => {
    enter()
    expect(emitFlowEvent({ from: 'API', to: 'Web app' })).toBe(true)
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'b' }, { node: 'a' }])
    expect(flowEngine.pristine).toBe(true)
  })

  it('lights the shape a node event names, also one that only receives', () => {
    enter()
    expect(emitFlowEvent({ node: 'Web app', color: 'green', count: 5 })).toBe(true)
    expect(emitFlowEvent({ node: 'Database' })).toBe(true)
    expect(stage.stirred).toEqual([{ node: 'a' }, { node: 'c' }])
    expect(flowEngine.pristine).toBe(true)
    expect(feed()).toMatchObject({ shown: 2, ignored: 0 })
  })

  /** Three shapes called Agent, of which one has the connector to Tool and another one from it; a shape alone; a connector with its data flow off. */
  function sharedLabels() {
    return docOf(
      [
        { id: 'a1', x: 0, label: 'Agent' },
        { id: 'a2', x: 0, label: 'Agent' },
        { id: 'a3', x: 480, label: 'Agent' },
        { id: 't', x: 240, label: 'Tool' },
        { id: 'alone', x: 720, label: 'Lonely' },
        { id: 'box', x: 960, label: 'Computer' },
      ],
      [
        { id: 'a2t', source: 'a2', target: 't' },
        { id: 'ta3', source: 't', target: 'a3' },
        { id: 'uses', source: 't', target: 'box', flow: { enabled: false } },
      ],
    )
  }

  /** What an event came to in the interface in use: lit or sent (and what the stage was asked), or why not. */
  function outcome(event: unknown): { shown: boolean; why: string | null; asked: unknown[] } {
    const ignored = feed().ignored
    stage.stirred.length = 0
    const shown = emitFlowEvent(event as FlowEvent)
    return { shown, why: feed().ignored > ignored ? feed().lastIgnored : null, asked: [...stage.stirred] }
  }

  it('reads an event as Basic does: by id, by label in any capitalisation, by the pair that has a connector', () => {
    const events: Array<[event: FlowEvent, basicPacketOn: string, lit: Array<{ node: string } | { edge: string }>]> = [
      [{ from: 'agent', to: 'TOOL' }, 'a2t', [{ edge: 'a2t' }, { node: 'a2' }, { node: 't' }]],
      [{ from: 'a2', to: 't' }, 'a2t', [{ edge: 'a2t' }, { node: 'a2' }, { node: 't' }]],
      [{ from: '  Tool ', to: 'Agent' }, 'ta3', [{ edge: 'ta3' }, { node: 't' }, { node: 'a3' }]],
      // Its reply: the same connector, the other way round.
      [{ from: 'a3', to: 'Tool' }, 'ta3', [{ edge: 'ta3' }, { node: 'a3' }, { node: 't' }]],
      // The Agent that has somewhere to send to, not the first of that name.
      [{ node: 'Agent' }, 'a2t', [{ node: 'a2' }]],
      [{ node: 'a3' }, '', [{ node: 'a3' }]],
    ]
    for (const [event, basicPacketOn, lit] of events) {
      useUI.getState().setAppMode('basic')
      useDoc.getState().setDocument(sharedLabels())
      useSim.getState().stop()
      expect(outcome(event)).toEqual({ shown: true, why: null, asked: [] })
      expect(flowEngine.packets.map((packet) => packet.edgeId).join()).toBe(basicPacketOn)

      enter()
      useSim.getState().stop()
      expect(outcome(event)).toEqual({ shown: true, why: null, asked: lit })
      expect(flowEngine.packets).toHaveLength(0)
    }
  })

  it('refuses what Basic refuses, in the same words, and lights nothing', () => {
    useDoc.getState().setDocument(sharedLabels())
    useSim.getState().stop()
    const refused: unknown[] = [
      { from: 'Agent', to: 'Mars' },
      { from: 'Mars', to: 'Agent' },
      { from: 'Agent', to: 'Lonely' },
      { from: 'Tool', to: 'Computer' },
      { node: 'Nobody' },
      { node: 'Lonely' },
      { node: 'Computer' },
      { from: 'Agent' },
      { from: 'Agent', to: '' },
      {},
      null,
      'Agent',
      42,
      [{ from: 'Agent', to: 'Tool' }],
    ]
    const inBasic = refused.map(outcome)
    expect(inBasic.every((result) => !result.shown && result.why !== null && result.asked.length === 0)).toBe(true)
    expect(inBasic.map((result) => result.why)).toEqual([
      'No shape is called "Mars".',
      'No shape is called "Mars".',
      'No visible connector carries data between "Agent" and "Lonely".',
      'No visible connector carries data between "Tool" and "Computer".',
      'No shape is called "Nobody".',
      '"Lonely" has no visible connector that carries data.',
      '"Computer" has no visible connector that carries data.',
      'An event needs "from" and "to", or "node".',
      'An event needs "from" and "to", or "node".',
      'An event needs "from" and "to", or "node".',
      'An event must be an object such as { "from": "A", "to": "B" }.',
      'An event must be an object such as { "from": "A", "to": "B" }.',
      'An event must be an object such as { "from": "A", "to": "B" }.',
      'An event must be an object such as { "from": "A", "to": "B" }.',
    ])
    expect(flowEngine.pristine).toBe(true)

    enter()
    expect(refused.map(outcome)).toEqual(inBasic)
    expect(flowEngine.pristine).toBe(true)
    expect(stage.count).toBe(0)
  })

  it('sees the diagram as it is now', () => {
    enter()
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(false)
    useDoc.getState().updateNode('b', { label: 'Cache' })
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(true)
    useDoc.getState().removeEdges(['ab'])
    expect(emitFlowEvent({ from: 'Web app', to: 'Cache' })).toBe(false)
    expect(emitFlowEvent({ node: 'Web app' })).toBe(false)
    // A connector that is off the stage ("show only") carries nothing, there as in Basic.
    useUI.getState().showOnly(['a', 'c'])
    expect(emitFlowEvent({ from: 'Cache', to: 'Database' })).toBe(false)
    expect(feed().lastIgnored).toBe('No visible connector carries data between "Cache" and "Database".')
    useUI.getState().showOnly(null)
    expect(emitFlowEvent({ from: 'Cache', to: 'Database' })).toBe(true)
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'a' }, { node: 'b' }, { edge: 'bc' }, { node: 'b' }, { node: 'c' }])
    expect(flowEngine.stats).toMatchObject({ emitted: 0, inFlight: 0, delivered: 0, dropped: 0, refused: 0 })
  })

  it('lights a batch event by event, with the cap of one message that Basic has', () => {
    enter()
    const three = [{ from: 'Web app', to: 'API' }, { node: 'Nobody' }, { from: 'Database', to: 'API' }]
    expect(emitFlowEvents(three)).toBe(2)
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'a' }, { node: 'b' }, { edge: 'bc' }, { node: 'c' }, { node: 'b' }])
    expect(flowApi.emit(Array.from({ length: 300 }, () => ({ node: 'API' })))).toBe(300)
    expect(feed()).toMatchObject({ shown: 302, ignored: 1 })

    connectLiveFeed('ws://feed.test', fake)
    FakeSocket.last().onopen!()
    FakeSocket.last().onmessage!({ data: JSON.stringify(Array.from({ length: 600 }, () => ({ from: 'API', to: 'Database' }))) })
    // One count for every way in: Connect wipes nothing of what the page's own hand showed before it.
    expect(feed()).toMatchObject({
      messages: 1,
      shown: 802,
      ignored: 2,
      lastIgnored: 'Only the first 500 events of a message are shown.',
    })
    expect(stage.count).toBe(2 * 3 + 300 + 500 * 3)
    expect(flowEngine.pristine).toBe(true)
  })

  it('is not held back by a diagram at its packet limit: nothing is put on it', () => {
    const doc = flowDoc()
    doc.settings.sim.maxPackets = 10
    useDoc.getState().setDocument(doc)
    advanceFlow(FRAME)
    expect(emitFlowEvents(Array.from({ length: 50 }, () => ({ from: 'Web app', to: 'API' })))).toBe(10)
    expect(emitFlowEvent({ from: 'Web app', to: 'API' })).toBe(false)

    enter()
    const before = engine()
    expect(emitFlowEvents(Array.from({ length: 50 }, () => ({ from: 'Web app', to: 'API' })))).toBe(50)
    expect(engine()).toEqual(before)
    expect(feed()).toMatchObject({ shown: 60, ignored: 41 })
  })

  /** Ten thousand events inside one second of the clock, as a busy feed sends them: one message each. */
  function tenThousandInASecond(event: FlowEvent): void {
    for (let i = 0; i < 10_000; i++) {
      emitFlowEvent(event)
      if (i % 10 === 9 && i < 9_999) vi.advanceTimersByTime(1)
    }
  }

  it('takes ten thousand events in a second at no more cost than Basic: one graph, counters five times a second', () => {
    const event = { from: 'Web app', to: 'API' }
    stage.keep = false
    const told = { basic: 0, factory: 0 }
    let mode: 'basic' | 'factory' = 'basic'
    const unsubscribe = useLiveFeed.subscribe(() => told[mode]++)

    // Basic first, for what it costs there: no graph is built for an event, and the interface hears of the
    // counters at once and then every fifth of a second.
    routes.read = 0
    tenThousandInASecond(event)
    const built = routes.read
    vi.advanceTimersByTime(250)
    expect(told.basic).toBeGreaterThanOrEqual(5)
    expect(told.basic).toBeLessThanOrEqual(6)

    mode = 'factory'
    enter()
    vi.advanceTimersByTime(3_600_000)
    const before = engine()
    const shown = feed().shown
    told.factory = 0
    routes.read = 0
    tenThousandInASecond(event)
    vi.advanceTimersByTime(250)
    unsubscribe()

    expect(stage.count).toBe(10_000 * 3)
    expect(feed().shown).toBe(shown + 10_000)
    // No more work for an event than Basic does: the graph is the one already built, the engine is not touched,
    // and the counters reach the interface as often as there.
    expect(routes.read).toBe(built)
    expect(routes.read).toBe(0)
    expect(engine()).toEqual(before)
    expect(told.factory).toBe(told.basic)
  })

  itByTheClock('spends no more time on an event than Basic does', () => {
    // Timed by the wall clock, so with the real one. Each interface gets several goes, and its best is what
    // counts: the machine may be busy with something else during any one of them.
    vi.useRealTimers()
    stage.keep = false
    const event = { from: 'Web app', to: 'API' }
    const best = { basic: Infinity, factory: Infinity }
    for (let round = 0; round < 5; round++) {
      for (const mode of ['basic', 'factory'] as const) {
        useUI.getState().setAppMode(mode)
        useSim.getState().stop()
        const started = performance.now()
        for (let i = 0; i < 10_000; i++) emitFlowEvent(event)
        best[mode] = Math.min(best[mode], performance.now() - started)
      }
    }
    flowApi.status()
    vi.useFakeTimers({ now: clock })
    expect(stage.count).toBe(5 * 10_000 * 3)
    // Ten thousand events are a matter of milliseconds in both. The allowance is for the clock's grain and for
    // what the stage does with a stir, which is not the feed's to time.
    expect(best.factory).toBeLessThan(best.basic * 2 + 10)
  })
})

describe('receiveFeedMessage, the one door for what comes from outside the page', () => {
  afterEach(basicStirsNothing)

  it('takes a list the server passed on, with who sent it: one message, one count, the latest sender', () => {
    receiveFeedMessage([{ from: 'Web app', to: 'API' }, { node: 'Ghost' }], 'cli')
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 1, shown: 1, ignored: 1, lastIgnored: 'No shape is called "Ghost".', from: 'cli', at: Date.now() - 300 })
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab'])
  })

  it('reads a text or bytes as the socket hands them over, with the same limits and sentences', () => {
    receiveFeedMessage('{"from":"Web app","to":"API"}', 'ws://feed.test/')
    receiveFeedMessage(new TextEncoder().encode('[{"node":"API"}]').buffer as ArrayBuffer, 'ws://feed.test/')
    receiveFeedMessage('not json', 'ws://feed.test/')
    receiveFeedMessage(`"${'x'.repeat(1_000_001)}"`, 'ws://feed.test/')
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 4, shown: 2, ignored: 2, lastIgnored: 'A message was too large.', from: 'ws://feed.test/' })
  })

  it('names the latest sender when messages come two ways', () => {
    connectLiveFeed('ws://feed.test', fake)
    FakeSocket.last().onopen!()
    receiveFeedMessage([{ from: 'Web app', to: 'API' }], 'mcp')
    FakeSocket.last().onmessage!({ data: '{"from":"API","to":"Database"}' })
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 2, shown: 2, from: 'ws://feed.test/' })
  })

  it('keeps what the server sent when a WebSocket is connected afterwards: Connect wipes nothing', () => {
    receiveFeedMessage([{ from: 'Web app', to: 'API' }, { node: 'Ghost' }], 'cli')
    connectLiveFeed('ws://feed.test', fake)
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ state: 'connecting', messages: 1, shown: 1, ignored: 1, from: 'cli' })
  })

  it('passOverFeedMessage counts a message that is not shown at all, and one ignore with why', () => {
    passOverFeedMessage('The diagram was busy.', 'cli')
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ messages: 1, shown: 0, ignored: 1, lastIgnored: 'The diagram was busy.', from: 'cli' })
    expect(flowEngine.packets).toHaveLength(0)
  })

  it('while a person has stopped live events, counts what comes from outside and shows none of it', () => {
    connectLiveFeed('ws://feed.test', fake)
    FakeSocket.last().onopen!()
    stopLiveEvents(true)
    receiveFeedMessage([{ from: 'Web app', to: 'API' }, { from: 'API', to: 'Database' }], 'cli')
    FakeSocket.last().onmessage!({ data: '{"from":"Web app","to":"API"}' })
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ stopped: true, messages: 2, shown: 0, ignored: 2, lastIgnored: 'Live events are stopped.' })
    expect(flowEngine.packets).toHaveLength(0)

    // The page's own hand ("Send it now", the console) is no message from outside: it is never stopped.
    expect(emitFlowEvent({ from: 'Web app', to: 'API' })).toBe(true)

    stopLiveEvents(false)
    receiveFeedMessage([{ from: 'API', to: 'Database' }], 'cli')
    vi.advanceTimersByTime(300)
    expect(useLiveFeed.getState()).toMatchObject({ stopped: false, messages: 3, shown: 2, ignored: 2 })
  })

  it('keeps for the tab that its WebSocket is on, so that the page loaded again can say that it was', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
    try {
      connectLiveFeed('ws://feed.test', fake)
      expect(kept.get('superglass.liveFeedOn')).toBe('on')
      disconnectLiveFeed()
      expect(kept.has('superglass.liveFeedOn')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('normalizeFeedUrl', () => {
  it('adds the scheme people leave out and converts http addresses', () => {
    expect(normalizeFeedUrl('localhost:8787')).toBe('ws://localhost:8787/')
    expect(normalizeFeedUrl(' ws://localhost:8787/feed ')).toBe('ws://localhost:8787/feed')
    expect(normalizeFeedUrl('wss://example.com/live?x=1')).toBe('wss://example.com/live?x=1')
    expect(normalizeFeedUrl('http://example.com/live')).toBe('ws://example.com/live')
    expect(normalizeFeedUrl('HTTPS://example.com')).toBe('wss://example.com/')
  })

  it('rejects everything else', () => {
    expect(normalizeFeedUrl('')).toBeNull()
    expect(normalizeFeedUrl('ftp://example.com')).toBeNull()
    expect(normalizeFeedUrl('javascript://alert(1)')).toBeNull()
    expect(normalizeFeedUrl('ws://')).toBeNull()
  })
})
