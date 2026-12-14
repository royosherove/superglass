import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The store reads routes through the real router; the tests stand in straight ones so they only test the flow.
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

// The scene draws on demand, and there is none here. What the flow asks of it is counted on its way out.
const scene = vi.hoisted(() => ({ woken: 0 }))
vi.mock('./runtime', async (original) => {
  const runtime = await original<typeof import('./runtime')>()
  return {
    ...runtime,
    wakeScene: () => {
      scene.woken++
      runtime.wakeScene()
    },
  }
})

// What the live feed asks of the AI factory stage is noted on its way out too; the stage itself is the real one.
const stage = vi.hoisted(() => ({ stirred: [] as Array<{ node: string } | { edge: string }> }))
vi.mock('../factory/stage', async (original) => {
  const real = await original<typeof import('../factory/stage')>()
  return {
    ...real,
    liveStir: (at: { node: string } | { edge: string }) => {
      stage.stirred.push(at)
      real.liveStir(at)
    },
  }
})

import { formatChord, registerCommands, unregisterCommands } from '../commands/registry'
import { contentOf } from '../model/diagrams'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { AppMode } from '../store/uiStore'
import { flowReadout } from './bar/readout'
import { connectLiveFeed, DEFAULT_FEED_URL, disconnectLiveFeed, emitFlowEvent, resetLiveFeed, useLiveFeed } from './liveFeed'
import type { FeedSocket } from './liveFeed'
import { flowIsAnimating, nodePulse } from './pulse'
import { flowStandsDown } from './runtime'
import { useShownAlone } from './shownAlone'
import { advanceFlow, BASIC_ONLY, flowApi, flowEngine, LIVE_FEED_OFF, linesWhileFlowing, liveFeedOnWords, PLAY_FIRST, useSim } from './simStore'
import { docOf, snapshot } from './testkit'

/**
 * The data flow and the two interfaces (docs/design/ai-factory-core.md, 1.5): it belongs to Basic; in AI factory
 * it stands down, and its run is kept as it was paused. What the scene mounts is in scene/flow/packetsView.test.tsx;
 * how the flow behaves in Basic is what every other test of this folder is about.
 */

const FRAME = 1 / 60

/** Client → Route → Database, 240 units (one second at the default speed) per connector. */
function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
      { id: 'b', x: 240, label: 'Route', sim: { delay: 0.1 } },
      { id: 'c', x: 480, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

/** What the scene's driver does for as long as it is mounted, which is in Basic only: one call a frame. */
function frames(seconds: number, exact = false): void {
  const n = Math.round(seconds / FRAME)
  for (let i = 0; i < n; i++) advanceFlow(FRAME, exact)
}

function record(seconds: number): unknown[] {
  const seen: unknown[] = []
  const n = Math.round(seconds / FRAME)
  for (let i = 0; i < n; i++) {
    advanceFlow(FRAME, true)
    seen.push(snapshot(flowEngine.packets))
  }
  return seen
}

/** The interface switch, as the top bar and the `factory.interface.*` commands make it. */
function use(mode: AppMode): void {
  useUI.getState().setAppMode(mode)
}

function toasts(): string[] {
  return useUI.getState().toasts.map((t) => t.message)
}

/** The whole run as it stands: the packets and where they are, and every count. */
function run() {
  return { packets: snapshot(flowEngine.packets), stats: flowEngine.stats, dwelling: [...flowEngine.dwelling()] }
}

/** A stand-in for the browser's WebSocket that the test drives by hand. */
class FakeSocket implements FeedSocket {
  static last: FakeSocket | null = null
  static opened: FakeSocket[] = []
  binaryType = 'blob'
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  closed = false
  url: string

  constructor(url = '') {
    this.url = url
    FakeSocket.last = this
    FakeSocket.opened.push(this)
  }

  close(): void {
    this.closed = true
  }
}

const fake = { socket: (url: string) => new FakeSocket(url) }

/** The live feed as a script reads it: its counters brought up to date first. */
const feed = () => flowApi.status().feed

/** Each test starts an hour after the last one, so one test's counter throttling never reaches into the next. */
let clock = Date.UTC(2030, 0, 1)

beforeEach(() => {
  clock += 3_600_000
  vi.useFakeTimers({ now: clock })
  use('basic')
  // The feed's counts begin with the page: Connect wipes nothing.
  resetLiveFeed()
  useDoc.getState().setDocument(flowDoc())
  useSim.getState().stop()
  useSim.getState().setLiveFeedOpen(false)
  useUI.setState({ toasts: [] })
  // Leave the frame driver in its idle state, as after a frame in which nothing moved.
  advanceFlow(FRAME)
  stage.stirred.length = 0
  FakeSocket.opened = []
  FakeSocket.last = null
})

afterEach(() => {
  disconnectLiveFeed()
  use('basic')
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('leaving Basic', () => {
  it('pauses a playing flow and keeps the run whole', () => {
    useSim.getState().play()
    frames(2.3)
    const left = run()
    expect(left.packets.length).toBeGreaterThan(3)
    expect(left.stats.delivered).toBeGreaterThan(0)

    use('factory')
    expect(flowStandsDown()).toBe(true)
    expect(useSim.getState().playing).toBe(false)
    expect(run()).toEqual(left)
    // No clock of its own moves it either: only the scene's driver ever did, and that is not mounted now.
    vi.advanceTimersByTime(60_000)
    expect(run()).toEqual(left)
    expect(flowIsAnimating()).toBe(false)
  })

  it('brings the readout up to the instant the flow stopped at', () => {
    useSim.getState().play()
    // The readout is refreshed four times a second: stop between two refreshes.
    frames(2.1)
    expect(useSim.getState().stats.time).not.toBe(flowEngine.stats.time)

    use('factory')
    const { stats } = useSim.getState()
    expect(stats).toMatchObject(flowEngine.stats)
    expect(stats.moving).toBe(0)
    expect(flowReadout(false, stats)).toBe(
      `Paused with ${stats.inFlight} on the way, ${stats.delivered} delivered`,
    )
  })

  it('brings it up to date for a flow that was paused with packets travelling on their own, too', () => {
    // A burst sent while paused travels through the pause; the readout follows it four times a second.
    useSim.getState().burst()
    const counts = () => JSON.stringify([flowEngine.stats.perNode, flowEngine.stats.delivered])
    const shown = () => JSON.stringify([useSim.getState().stats.perNode, useSim.getState().stats.delivered])
    let behind = false
    for (let i = 0; i < 240 && !behind; i++) {
      advanceFlow(FRAME)
      behind = shown() !== counts()
    }
    expect(behind).toBe(true)

    use('factory')
    expect(shown()).toBe(counts())
    expect(useSim.getState().stats).toMatchObject(flowEngine.stats)
  })

  it('leaves a flow that was paused already as it is', () => {
    useSim.getState().play()
    frames(1.5)
    useSim.getState().pause()
    frames(0.6)
    const left = run()
    use('factory')
    expect(useSim.getState().playing).toBe(false)
    expect(run()).toEqual(left)
  })

  it('holds packets that travel on their own too, and asks the scene for no frame for them', () => {
    // A burst sent while paused and a live event travel through a pause: in Basic the scene keeps drawing for them.
    useSim.getState().burst()
    expect(emitFlowEvent({ from: 'Route', to: 'Database' })).toBe(true)
    frames(0.4)
    expect(flowEngine.stats.free).toBe(2)
    expect(flowIsAnimating()).toBe(true)
    const left = run()

    use('factory')
    // They are still on their way as far as the engine goes, and nothing will move them: nothing to draw for.
    expect(flowEngine.active).toBe(true)
    expect(flowIsAnimating()).toBe(false)
    expect(run()).toEqual(left)
  })

  it('keeps a pulse that was fading, and does not show it', () => {
    useSim.getState().play()
    frames(1.05)
    const pulse = nodePulse('b')
    expect(pulse).toBeGreaterThan(0)

    use('factory')
    // The shapes show the run's pulses now, and no run is on the stage.
    expect(nodePulse('b')).toBe(0)
    expect(flowEngine.pulse('b')).toBe(pulse)

    use('basic')
    expect(nodePulse('b')).toBe(pulse)
    frames(0.6)
    expect(nodePulse('b')).toBe(0)
  })

  it('asks the scene for a frame when the flow was paused already, too: a shape in mid-pulse is redrawn at rest', () => {
    useSim.getState().play()
    frames(1.05)
    useSim.getState().pause()
    // Paused in the middle of a pulse: Route is drawn a little larger, and the scene goes on drawing while it fades.
    expect(nodePulse('b')).toBeGreaterThan(0)
    expect(flowIsAnimating()).toBe(true)
    scene.woken = 0

    use('factory')
    // The pulse the shapes read is the run's from here on, and nothing keeps the scene drawing for the flow's.
    expect(nodePulse('b')).toBe(0)
    expect(flowIsAnimating()).toBe(false)
    // So the flow asks for the one frame that redraws them, and does not leave it to whatever else the change
    // of interface mounts or takes away.
    expect(scene.woken).toBeGreaterThan(0)
  })

  it('closes the live feed popover with the bar it hangs from', () => {
    useSim.getState().setLiveFeedOpen(true)
    use('factory')
    expect(useSim.getState().liveFeedOpen).toBe(false)
    use('basic')
    expect(useSim.getState().liveFeedOpen).toBe(false)
  })
})

describe('coming back to Basic', () => {
  it('shows the flow paused where it was', () => {
    useSim.getState().play()
    frames(2.3)
    const left = run()
    use('factory')
    use('basic')
    expect(flowStandsDown()).toBe(false)
    expect(useSim.getState().playing).toBe(false)
    expect(run()).toEqual(left)
    expect(useSim.getState().stats).toMatchObject(left.stats)
    // The pulses that were fading when Basic was left fade out; nothing else moves until the flow is played.
    frames(0.6)
    expect(run()).toEqual(left)
    expect(flowIsAnimating()).toBe(false)
  })

  it('asks the scene for a frame: the shapes read the pulses the flow kept again', () => {
    useSim.getState().play()
    frames(1.05)
    const pulse = nodePulse('b')
    expect(pulse).toBeGreaterThan(0)
    use('factory')
    scene.woken = 0

    use('basic')
    expect(nodePulse('b')).toBe(pulse)
    expect(scene.woken).toBeGreaterThan(0)
  })

  it('carries on, when played, exactly as it would have without the visit to AI factory', () => {
    useSim.getState().play()
    frames(1.7, true)
    const uninterrupted = record(2)

    useDoc.getState().setDocument(flowDoc())
    advanceFlow(FRAME)
    useSim.getState().play()
    frames(1.7, true)
    use('factory')
    use('basic')
    useSim.getState().play()
    expect(record(2)).toEqual(uninterrupted)
  })

  it('lets a live packet finish its trip, starting with one ordinary frame however long the visit was', () => {
    expect(emitFlowEvent({ from: 'Client', to: 'Route' })).toBe(true)
    frames(0.3)
    const at = flowEngine.packets[0].t
    expect(at).toBeCloseTo(0.3, 2)

    use('factory')
    use('basic')
    expect(flowEngine.packets[0].t).toBe(at)
    expect(flowIsAnimating()).toBe(true)
    // The first frame after a rest reports all the time nothing was drawn: it counts as one frame, not as that.
    advanceFlow(0.1)
    expect(flowEngine.packets[0].t).toBeCloseTo(at + FRAME, 4)
    frames(1)
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.stats.delivered).toBe(1)
    // And the scene goes back to sleep once the shape it reached has stopped flashing.
    frames(0.6)
    expect(flowIsAnimating()).toBe(false)
  })

  it('does not play by itself, even when something started the flow while it stood down', () => {
    use('factory')
    // The store itself is not locked (an exporter plays a run on for a clip and puts it back): the scene is what
    // stands down. Whatever was started there shows nothing, asks for no frame, and is paused on the way back.
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(true)
    expect(flowIsAnimating()).toBe(false)
    use('basic')
    expect(useSim.getState().playing).toBe(false)
    expect(flowIsAnimating()).toBe(false)
    expect(flowEngine.stats.time).toBe(0)
  })
})

describe('while AI factory is up', () => {
  it('lights the drawing for a live event: no packet, nothing of the engine moved, each thing it names stirred once', () => {
    use('factory')
    const engine = () => ({ ...run(), revision: flowEngine.revision, topology: flowEngine.topology })
    const before = engine()
    scene.woken = 0

    // A hop: the connector between the two shapes, and the two shapes. What the event says of packets (how
    // many, which colour) is not read: nothing is sent, and each of the three is stirred once.
    const clientToRoute = [{ edge: 'ab' }, { node: 'a' }, { node: 'b' }]
    expect(emitFlowEvent({ from: 'Client', to: 'Route', count: 3, color: 'red' })).toBe(true)
    expect(stage.stirred).toEqual(clientToRoute)
    // A shape by itself.
    expect(flowApi.emit({ node: 'Client' })).toBe(1)
    expect(stage.stirred).toEqual([...clientToRoute, { node: 'a' }])
    expect(flowApi.emit([{ from: 'Client', to: 'Route' }, { from: 'Route', to: 'Database' }])).toBe(2)
    expect(stage.stirred.slice(4)).toEqual([...clientToRoute, { edge: 'bc' }, { node: 'b' }, { node: 'c' }])

    expect(engine()).toEqual(before)
    expect(flowEngine.pristine).toBe(true)
    expect(flowEngine.active).toBe(false)
    expect(flowEngine.packets).toHaveLength(0)
    expect(feed()).toMatchObject({ shown: 4, ignored: 0, lastIgnored: null })
    expect(flowApi.status().stats).toMatchObject({ emitted: 0, inFlight: 0, delivered: 0, moving: 0 })
    // The scene draws on demand: each call that lit something asked it for a frame.
    expect(scene.woken).toBe(3)
    // Nothing is said in a toast: events can pour in.
    expect(toasts()).toEqual([])
  })

  it('lights the connector that was drawn for the request when the event is its reply, once', () => {
    use('factory')
    expect(emitFlowEvent({ from: 'Route', to: 'Client' })).toBe(true)
    // The shape the event leaves, then the one it reaches: the other way round from the way the connector runs.
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'b' }, { node: 'a' }])
    expect(feed()).toMatchObject({ shown: 1, ignored: 0 })
    expect(flowEngine.pristine).toBe(true)
  })

  it('ignores what names nothing with the sentence Basic has for it, and asks the scene for no frame', () => {
    const said = (event: unknown): string | null => {
      expect(flowApi.emit(event as never)).toBe(0)
      return feed().lastIgnored
    }
    const nothing = [{ from: 'Client', to: 'Mars' }, { from: 'Client', to: 'Database' }, { node: 'Nobody' }, {}]
    const inBasic = nothing.map(said)
    expect(inBasic).toEqual([
      'No shape is called "Mars".',
      'No visible connector carries data between "Client" and "Database".',
      'No shape is called "Nobody".',
      'An event needs "from" and "to", or "node".',
    ])
    expect(flowEngine.pristine).toBe(true)

    use('factory')
    scene.woken = 0
    expect(nothing.map(said)).toEqual(inBasic)
    expect(stage.stirred).toEqual([])
    expect(scene.woken).toBe(0)
    expect(feed()).toMatchObject({ shown: 0, ignored: 8 })
  })

  it('keeps the feed connected: what arrives there lights the drawing, and none of it sets off when Basic is back', () => {
    connectLiveFeed('ws://feed', fake)
    const socket = FakeSocket.last!
    socket.onopen?.()
    socket.onmessage?.({ data: '{ "from": "Client", "to": "Route" }' })
    expect(feed()).toMatchObject({ state: 'open', messages: 1, shown: 1, ignored: 0 })
    expect(stage.stirred).toEqual([])
    frames(1.2)
    expect(flowEngine.stats.delivered).toBe(1)
    const left = run()

    use('factory')
    for (let i = 0; i < 40; i++) socket.onmessage?.({ data: '[{ "from": "Client", "to": "Route" }, { "node": "Client" }]' })
    expect(socket.closed).toBe(false)
    expect(feed()).toMatchObject({ state: 'open', messages: 41, shown: 81, ignored: 0, lastIgnored: null })
    // Forty hops (a connector and its two shapes each) and forty shapes by themselves.
    expect(stage.stirred).toHaveLength(40 * 3 + 40)
    expect(stage.stirred.slice(0, 4)).toEqual([{ edge: 'ab' }, { node: 'a' }, { node: 'b' }, { node: 'a' }])
    // None of them waits on the diagram to set off when Basic returns.
    expect(run()).toEqual(left)

    use('basic')
    expect(run()).toEqual(left)
    frames(0.5)
    expect(run()).toEqual(left)
    socket.onmessage?.({ data: '{ "from": "Route", "to": "Database" }' })
    expect(feed()).toMatchObject({ state: 'open', messages: 42, shown: 82, ignored: 0 })
    expect(snapshot(flowEngine.packets)).toMatchObject([{ edgeId: 'bc', t: 0 }])
    // In Basic an event is packets, as it always was: the stage of the other interface hears nothing of it.
    expect(stage.stirred).toHaveLength(40 * 3 + 40)
  })

  it('does not disturb a run Basic left paused, however many events arrive in the middle of it', () => {
    useSim.getState().play()
    frames(2.3)
    // Events were arriving when the interface was left: three packets of theirs are on their way.
    expect(flowApi.emit([{ from: 'Client', to: 'Route' }, { from: 'Route', to: 'Database' }, { node: 'Client' }])).toBe(3)
    frames(0.2)
    use('factory')
    const left = run()
    expect(left.stats.free).toBe(3)

    for (let i = 0; i < 100; i++) expect(flowApi.emit([{ from: 'Client', to: 'Route' }, { node: 'Route' }])).toBe(2)
    expect(stage.stirred).toHaveLength(100 * 3 + 100)
    expect(run()).toEqual(left)

    use('basic')
    expect(run()).toEqual(left)
    expect(useSim.getState().playing).toBe(false)
    expect(useSim.getState().stats).toMatchObject(left.stats)
  })

  it('does not play or send a burst for a script, and says why once', () => {
    use('factory')
    flowApi.play()
    flowApi.burst()
    flowApi.burst(['Client'])
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.pristine).toBe(true)
    expect(toasts()).toEqual([BASIC_ONLY])

    use('basic')
    useUI.setState({ toasts: [] })
    flowApi.burst(['Client'])
    expect(flowEngine.packets).toHaveLength(1)
    flowApi.play()
    expect(useSim.getState().playing).toBe(true)
    expect(toasts()).toEqual([])
  })

  it('still pauses and stops for a script', () => {
    useSim.getState().play()
    frames(1.5)
    use('factory')
    flowApi.pause()
    expect(flowEngine.stats.emitted).toBeGreaterThan(0)
    flowApi.stop()
    expect(flowEngine.pristine).toBe(true)
    expect(useSim.getState().stats).toMatchObject({ emitted: 0, inFlight: 0, delivered: 0 })
    expect(flowApi.status()).toMatchObject({ playing: false })
    expect(toasts()).toEqual([])
  })

  it('takes the packets of a connector that is deleted there out of the run it kept', () => {
    useSim.getState().play()
    frames(2.5)
    const onBc = flowEngine.packets.filter((p) => p.edgeId === 'bc').length
    const onAb = flowEngine.packets.filter((p) => p.edgeId === 'ab').length
    expect(onBc).toBeGreaterThan(0)
    expect(onAb).toBeGreaterThan(0)

    use('factory')
    const before = useSim.getState().stats.inFlight
    useDoc.getState().removeEdges(['bc'])
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
    expect(flowEngine.packets).toHaveLength(onAb)
    // The readout Basic will show says so too.
    expect(useSim.getState().stats.inFlight).toBeLessThan(before)
    expect(useSim.getState().stats.inFlight).toBe(flowEngine.inFlight)

    use('basic')
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.packets).toHaveLength(onAb)
  })

  it('sets the run aside with its diagram when a shape is opened there, and puts it back on the way out', () => {
    const doc = flowDoc()
    const inside = docOf(
      [
        { id: 'a', x: 0, label: 'Parse', sim: { rate: 6 } },
        { id: 'r', x: 240, label: 'Reply' },
      ],
      [{ id: 'ar', source: 'a', target: 'r' }],
    )
    doc.diagrams = { inside: { ...contentOf(inside), id: 'inside', name: 'Inside Route' } }
    doc.nodes.b.explodesTo = 'inside'
    useDoc.getState().setDocument(doc)
    advanceFlow(FRAME)
    useSim.getState().play()
    frames(2.3)
    const left = run()
    expect(left.packets.length).toBeGreaterThan(3)

    use('factory')
    expect(useDoc.getState().enterDiagram('b')).toBe(true)
    // The inner diagram has had no data flow yet: nothing of the outer one is on it.
    expect(flowEngine.pristine).toBe(true)
    expect(useSim.getState().stats).toMatchObject({ emitted: 0, inFlight: 0, perNode: {} })
    expect(useDoc.getState().exitDiagram()).toBe('b')
    expect(run()).toEqual(left)

    use('basic')
    expect(useSim.getState().playing).toBe(false)
    expect(run()).toEqual(left)
    expect(useSim.getState().stats).toMatchObject(left.stats)
  })

  it('drops the run when another document comes onto the stage, as in Basic', () => {
    useSim.getState().play()
    frames(1.5)
    use('factory')
    useDoc.getState().setDocument(flowDoc())
    expect(flowEngine.pristine).toBe(true)
    use('basic')
    expect(useSim.getState().playing).toBe(false)
    expect(useSim.getState().stats).toMatchObject({ emitted: 0, inFlight: 0, delivered: 0 })
  })
})

describe('the live feed command', () => {
  /** The browser's WebSocket, stood in for: the command opens the connection the way the popover's button does. */
  function stubBrowserSocket(): void {
    vi.stubGlobal('WebSocket', FakeSocket)
  }

  /** The address this browser used last. */
  function remember(url: string): void {
    connectLiveFeed(url, fake)
    disconnectLiveFeed()
    FakeSocket.opened = []
  }

  const toggle = () => useSim.getState().toggleLiveFeed()

  /** Every toast that is raised from now on, in the order it was raised: what was said, standing or gone. */
  function hear(): string[] {
    const known = new Set(useUI.getState().toasts.map((t) => t.id))
    const said: string[] = []
    listening.push(
      useUI.subscribe((state) => {
        for (const toast of state.toasts) {
          if (known.has(toast.id)) continue
          known.add(toast.id)
          said.push(toast.message)
        }
      }),
    )
    return said
  }
  const listening: Array<() => void> = []
  afterEach(() => {
    for (const stop of listening.splice(0)) stop()
  })

  const ON_AT_THE_USUAL = 'Live feed on, at ws://localhost:8787. Choose another address in Basic.'

  it('opens and closes the popover in Basic, and connects nothing', () => {
    stubBrowserSocket()
    toggle()
    expect(useSim.getState().liveFeedOpen).toBe(true)
    toggle()
    expect(useSim.getState().liveFeedOpen).toBe(false)
    expect(FakeSocket.opened).toHaveLength(0)
    expect(useLiveFeed.getState().state).toBe('off')
    expect(toasts()).toEqual([])
  })

  it('turns the feed on in AI factory, at the address this browser used last, and says where', () => {
    stubBrowserSocket()
    remember('feed.example:9000')
    use('factory')
    toggle()
    // No flow bar there, so no popover.
    expect(useSim.getState().liveFeedOpen).toBe(false)
    expect(FakeSocket.opened.map((socket) => socket.url)).toEqual(['ws://feed.example:9000/'])
    expect(useLiveFeed.getState()).toMatchObject({ state: 'connecting', url: 'ws://feed.example:9000/', problem: null })
    expect(toasts()).toEqual(['Live feed on, at ws://feed.example:9000. Choose another address in Basic.'])

    // What arrives lights the drawing.
    FakeSocket.last!.onopen?.()
    FakeSocket.last!.onmessage?.({ data: '{ "from": "Client", "to": "Route" }' })
    expect(feed()).toMatchObject({ state: 'open', messages: 1, shown: 1, ignored: 0 })
    expect(stage.stirred).toEqual([{ edge: 'ab' }, { node: 'a' }, { node: 'b' }])
    expect(flowEngine.pristine).toBe(true)
  })

  it('names the key that goes to Basic, as the app prints it', () => {
    registerCommands([{ id: 'factory.interface.basic', title: 'Basic', group: 'Factory', keys: ['Shift+0'], run: () => {} }])
    try {
      expect(liveFeedOnWords('ws://localhost:8787/')).toBe(
        `Live feed on, at ws://localhost:8787. Choose another address in Basic (${formatChord('Shift+0')}).`,
      )
      // An address with a path is said whole.
      expect(liveFeedOnWords('wss://example.com/live/')).toContain('at wss://example.com/live/. Choose')
    } finally {
      unregisterCommands(['factory.interface.basic'])
    }
  })

  it('falls back on the usual address when what was remembered is no address', () => {
    stubBrowserSocket()
    useLiveFeed.setState({ url: 'no address at all' })
    use('factory')
    toggle()
    expect(FakeSocket.opened.map((socket) => socket.url)).toEqual([normalized(DEFAULT_FEED_URL)])
    expect(toasts()).toEqual(['Live feed on, at ws://localhost:8787. Choose another address in Basic.'])
  })

  it('turns it off again, whether it is connecting, open or trying again', () => {
    stubBrowserSocket()
    use('factory')
    for (const reach of ['connecting', 'open', 'retrying'] as const) {
      useUI.setState({ toasts: [] })
      toggle()
      const socket = FakeSocket.last!
      if (reach === 'open') socket.onopen?.()
      if (reach === 'retrying') socket.onclose?.()
      expect(useLiveFeed.getState().state).toBe(reach)

      toggle()
      expect(useLiveFeed.getState()).toMatchObject({ state: 'off', problem: null })
      expect(toasts().at(-1)).toBe(LIVE_FEED_OFF)
      if (reach !== 'retrying') expect(socket.closed).toBe(true)
    }
  })

  it('says its sentence at every run, however quickly it is run again: what stands is the state the feed is in', () => {
    stubBrowserSocket()
    remember(DEFAULT_FEED_URL)
    use('factory')
    const said = hear()

    // On, off, on with no time passing: the toast of the first run would still be up at the third.
    toggle()
    expect(toasts()).toEqual([ON_AT_THE_USUAL])
    toggle()
    expect(toasts()).toEqual([LIVE_FEED_OFF])
    toggle()
    expect(useLiveFeed.getState().state).toBe('connecting')
    expect(toasts()).toEqual([ON_AT_THE_USUAL])
    expect(FakeSocket.opened).toHaveLength(2)

    // And the other way round, off, on, off, with a feed that has opened meanwhile.
    FakeSocket.last!.onopen?.()
    toggle()
    toggle()
    toggle()
    expect(useLiveFeed.getState().state).toBe('off')
    expect(toasts()).toEqual([LIVE_FEED_OFF])

    // Six runs, six sentences, each a toast of its own.
    expect(said).toEqual([ON_AT_THE_USUAL, LIVE_FEED_OFF, ON_AT_THE_USUAL, LIVE_FEED_OFF, ON_AT_THE_USUAL, LIVE_FEED_OFF])
  })

  it('takes down only what the feed itself said, and only while it is still up', () => {
    stubBrowserSocket()
    remember(DEFAULT_FEED_URL)
    use('factory')
    useUI.getState().toast('Saved.')
    toggle()
    expect(toasts()).toEqual(['Saved.', ON_AT_THE_USUAL])
    toggle()
    expect(toasts()).toEqual(['Saved.', LIVE_FEED_OFF])

    // A sentence whose time is up has gone by itself: the next run finds nothing to take down, and says its own.
    vi.advanceTimersByTime(4000)
    expect(toasts()).toEqual([])
    toggle()
    expect(toasts()).toEqual([ON_AT_THE_USUAL])
  })

  it('says what is wrong when nothing is listening, once, and stops trying when it is turned off', () => {
    stubBrowserSocket()
    remember(DEFAULT_FEED_URL)
    use('factory')
    toggle()
    FakeSocket.last!.onclose?.()
    // The toast writes the address as the sentence before it did; the popover keeps it as the browser writes it.
    const unreachable = 'Could not reach ws://localhost:8787. Trying again.'
    expect(useLiveFeed.getState()).toMatchObject({ state: 'retrying', problem: 'Could not reach ws://localhost:8787/. Trying again.' })
    expect(toasts()).toEqual([ON_AT_THE_USUAL, unreachable])

    // It goes on trying, and does not say so again each time: not while the toast is up, and not after it has gone.
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.opened).toHaveLength(2)
    FakeSocket.last!.onclose?.()
    useUI.setState({ toasts: [] })
    vi.advanceTimersByTime(2000)
    expect(FakeSocket.opened).toHaveLength(3)
    FakeSocket.last!.onclose?.()
    expect(toasts()).toEqual([])

    toggle()
    expect(useLiveFeed.getState()).toMatchObject({ state: 'off', problem: null })
    expect(toasts()).toEqual([LIVE_FEED_OFF])
    vi.advanceTimersByTime(120_000)
    expect(FakeSocket.opened).toHaveLength(3)
  })

  it('says so when a connection that was open closes, and again when another thing goes wrong', () => {
    stubBrowserSocket()
    remember(DEFAULT_FEED_URL)
    use('factory')
    toggle()
    FakeSocket.last!.onopen?.()
    useUI.setState({ toasts: [] })
    FakeSocket.last!.onclose?.()
    expect(toasts()).toEqual(['The connection to ws://localhost:8787 closed. Reconnecting.'])
    vi.advanceTimersByTime(1000)
    FakeSocket.last!.onclose?.()
    expect(toasts()).toEqual([
      'The connection to ws://localhost:8787 closed. Reconnecting.',
      'Could not reach ws://localhost:8787. Trying again.',
    ])
  })

  it('writes an address one way in everything it says there, and leaves the popover its own words', () => {
    stubBrowserSocket()
    use('factory')
    const addresses = [
      // As it is typed, as every toast says it, as the feed keeps it (and as the popover says it in Basic).
      ['localhost:8787', 'ws://localhost:8787', 'ws://localhost:8787/'],
      // An address with a path is said whole, as "Live feed on, at …" says it.
      ['wss://feed.example/live/', 'wss://feed.example/live/', 'wss://feed.example/live/'],
      // Signs that mean something to a replacement stay what was typed.
      ['ws://me:a$&b@feed.example:9000', 'ws://me:a$&b@feed.example:9000', 'ws://me:a$&b@feed.example:9000/'],
    ]
    for (const [typed, spoken, kept] of addresses) {
      remember(typed)
      useUI.setState({ toasts: [] })
      toggle()
      expect(useLiveFeed.getState().url).toBe(kept)
      FakeSocket.last!.onopen?.()
      FakeSocket.last!.onclose?.()
      expect(useLiveFeed.getState().problem).toBe(`The connection to ${kept} closed. Reconnecting.`)
      vi.advanceTimersByTime(1000)
      FakeSocket.last!.onclose?.()
      expect(useLiveFeed.getState().problem).toBe(`Could not reach ${kept}. Trying again.`)
      expect(toasts()).toEqual([
        `Live feed on, at ${spoken}. Choose another address in Basic.`,
        `The connection to ${spoken} closed. Reconnecting.`,
        `Could not reach ${spoken}. Trying again.`,
      ])
      toggle()
    }
  })

  it('takes down what it said was wrong when the feed is turned off: nothing goes on saying "Trying again"', () => {
    stubBrowserSocket()
    remember(DEFAULT_FEED_URL)
    use('factory')
    const said = hear()
    const closed = 'The connection to ws://localhost:8787 closed. Reconnecting.'
    const unreachable = 'Could not reach ws://localhost:8787. Trying again.'
    toggle()
    FakeSocket.last!.onopen?.()
    FakeSocket.last!.onclose?.()
    vi.advanceTimersByTime(1000)
    FakeSocket.last!.onclose?.()
    expect(toasts()).toEqual([ON_AT_THE_USUAL, closed, unreachable])

    toggle()
    expect(toasts()).toEqual([LIVE_FEED_OFF])

    // On again at once, with nothing listening still: it is said again, after the sentence that says the feed is on.
    toggle()
    FakeSocket.last!.onclose?.()
    expect(toasts()).toEqual([ON_AT_THE_USUAL, unreachable])
    expect(said).toEqual([ON_AT_THE_USUAL, closed, unreachable, LIVE_FEED_OFF, ON_AT_THE_USUAL, unreachable])
  })

  it('does not say the feed is on when the browser will not even try, only what is wrong', () => {
    vi.stubGlobal('WebSocket', function Refusing() {
      throw new Error('SecurityError')
    })
    use('factory')
    const said = hear()
    toggle()
    expect(useLiveFeed.getState().state).toBe('off')
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/^The browser refused this address\./)

    // Run again while that is still up, it says so again: one sentence stands, and it is this run's.
    toggle()
    expect(useLiveFeed.getState().state).toBe('off')
    expect(toasts()).toHaveLength(1)
    expect(said).toHaveLength(2)
    expect(said[1]).toBe(said[0])
  })

  it('says why at every run in a browser that cannot connect at all, though what is wrong does not change', () => {
    vi.stubGlobal('WebSocket', undefined)
    use('factory')
    const said = hear()
    const cannot = 'This browser cannot open WebSocket connections.'
    toggle()
    expect(useLiveFeed.getState()).toMatchObject({ state: 'off', problem: cannot })
    expect(toasts()).toEqual([cannot])

    // At once, and again when the toast has long gone: the run is answered each time, with one sentence.
    toggle()
    expect(toasts()).toEqual([cannot])
    vi.advanceTimersByTime(60_000)
    expect(toasts()).toEqual([])
    toggle()
    expect(toasts()).toEqual([cannot])
    expect(said).toEqual([cannot, cannot, cannot])
  })

  it('leaves what is wrong with the connection to the popover in Basic: no toast there', () => {
    connectLiveFeed('ws://feed', fake)
    FakeSocket.last!.onclose?.()
    expect(useLiveFeed.getState().problem).toBe('Could not reach ws://feed/. Trying again.')
    expect(toasts()).toEqual([])
  })

  it('keeps a connection made in Basic through the switch, where the command turns it off', () => {
    stubBrowserSocket()
    connectLiveFeed('ws://feed', fake)
    const socket = FakeSocket.last!
    socket.onopen?.()
    use('factory')
    expect(useLiveFeed.getState().state).toBe('open')
    expect(socket.closed).toBe(false)
    expect(toasts()).toEqual([])

    toggle()
    expect(socket.closed).toBe(true)
    expect(useLiveFeed.getState().state).toBe('off')
    expect(toasts()).toEqual([LIVE_FEED_OFF])
    // And on again there: the address it had in Basic.
    toggle()
    expect(FakeSocket.last!.url).toBe('ws://feed/')
    use('basic')
    expect(useLiveFeed.getState().state).toBe('connecting')
    expect(FakeSocket.last!.closed).toBe(false)
  })
})

/** An address as the feed keeps it. */
function normalized(url: string): string {
  return new URL(url).toString()
}

describe('a script shows sources of the data flow alone', () => {
  /** Alpha and Beta each send to Store: two starting points, so data flows in two colours. */
  const twoStarts = () =>
    docOf(
      [
        { id: 'a', x: 0, label: 'Alpha', sim: { rate: 4 } },
        { id: 'b', x: 0, z: 240, label: 'Beta', sim: { rate: 3 } },
        { id: 'c', x: 240, label: 'Store' },
      ],
      [
        { id: 'ac', source: 'a', target: 'c' },
        { id: 'bc', source: 'b', target: 'c' },
      ],
    )
  const colourOf = (id: string) => linesWhileFlowing().find((line) => line.shapeId === id)?.color
  const picked = () => useShownAlone.getState().picked

  beforeEach(() => {
    useDoc.getState().setDocument(twoStarts())
    useSim.getState().stop()
    useUI.setState({ toasts: [] })
  })

  it('shows the sources it names alone through the state of the list of colours, by name or by id, and every colour for an empty list', () => {
    flowApi.play()
    flowApi.only(['alpha'])
    expect(picked()).toEqual([colourOf('a')])
    flowApi.only(['b', 'Alpha'])
    expect(picked()).toEqual([colourOf('b'), colourOf('a')])
    flowApi.only([])
    expect(picked()).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('names every starting point, whatever the list of colours has folded: a seventh by its name, an eighth by its id, and the rows of the whole list where a name is no row', () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8]
    useDoc.getState().setDocument(
      docOf(
        [...rows.map((row) => ({ id: `s${row}`, x: 0, z: row * 240, label: `Start ${row}`, sim: { rate: 2 } })), { id: 'store', x: 240, label: 'Store' }],
        rows.map((row) => ({ id: `e${row}`, source: `s${row}`, target: 'store' })),
      ),
    )
    flowApi.play()
    expect(linesWhileFlowing().map((line) => line.name)).toEqual(rows.map((row) => `Start ${row}`))
    flowApi.only(['start 7'])
    expect(picked()).toEqual([colourOf('s7')])
    // The seventh wears the colour of the first: whoever says what is shown alone reads both lines of that colour.
    expect(linesWhileFlowing().filter((line) => picked().includes(line.color)).map((line) => line.name)).toEqual(['Start 1', 'Start 7'])
    flowApi.only(['s8'])
    expect(picked()).toEqual([colourOf('s8')])
    expect(toasts()).toEqual([])
    flowApi.only(['Start 9'])
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/Start 1\b.*Start 7\b.*Start 8\b/)
  })

  it('changes nothing for a name that matches no row of the legend, and while nothing flows, and says why', () => {
    flowApi.only(['Alpha'])
    expect(toasts()).toEqual([PLAY_FIRST])
    flowApi.play()
    flowApi.only(['Beta'])
    flowApi.only(['Gamma'])
    expect(picked()).toEqual([colourOf('b')])
    expect(toasts()).toEqual([PLAY_FIRST, 'The data flow legend has no row named "Gamma". Rows: "Alpha", "Beta".'])
  })

  it('changes nothing for a name that is longer than a name may be, and says the bound', () => {
    flowApi.play()
    flowApi.only(['Beta'])
    flowApi.only(['Alpha', 'x'.repeat(201)])
    expect(picked()).toEqual([colourOf('b')])
    expect(toasts()).toEqual([`"${'x'.repeat(60)}…" is 201 characters long: a name may be 200 at the most.`])
  })

  it('does nothing in AI factory and says why', () => {
    flowApi.play()
    use('factory')
    flowApi.only(['Alpha'])
    expect(picked()).toEqual([])
    expect(toasts()).toEqual([BASIC_ONLY])
  })
})
