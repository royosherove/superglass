import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Straight routes stand in for the router's.
vi.mock('../../geometry/routing', async () => {
  const { straightRoutes } = await import('../../sim/testkit')
  return { getRoutes: straightRoutes }
})

// What is asked of the AI factory stage is noted on its way out; the stage itself is the real one.
const stage = vi.hoisted(() => ({ stirred: [] as Array<{ node: string } | { edge: string }> }))
vi.mock('../../factory/stage', async (original) => {
  const real = await original<typeof import('../../factory/stage')>()
  return {
    ...real,
    liveStir: (at: { node: string } | { edge: string }) => {
      stage.stirred.push(at)
      real.liveStir(at)
    },
  }
})

import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { publishFeedCounters, receiveFeedMessage, resetLiveFeed, stopLiveEvents, useLiveFeed } from '../../sim/liveFeed'
import { advanceFlow, flowEngine, useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { socketStillOpen } from '../fixture'
import { drawing, id } from '../testkit'
import { recordedEvents, spanEvents } from './asEvents'
import { QUIET_MS } from './hold'
import { playRecorded } from './replay'
import { STAY_MS, useAwsLive } from './store'
import { resetAwsLive } from './take'
import { seen } from './testkit'
import { CALL_STILL_OPEN, MALFORMED } from './words'

let clock = Date.UTC(2030, 0, 1)

function open(doc: ArchDocument, appMode: 'factory' | 'basic'): void {
  useUI.setState({ appMode })
  useDoc.getState().setDocument(doc)
  useSim.getState().stop()
  advanceFlow(1 / 60)
  resetLiveFeed()
  resetAwsLive()
  stage.stirred.length = 0
}

beforeEach(() => {
  clock += 3_600_000
  vi.useFakeTimers({ now: clock })
  open(loadSample('agentcore-on-aws')!, 'factory')
})

afterEach(() => {
  resetAwsLive()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

/** The counters of the live feed as the bar reads them. */
function feed() {
  publishFeedCounters()
  const { messages, shown, ignored, lastIgnored } = useLiveFeed.getState()
  return { messages, shown, ignored, lastIgnored }
}

/** A plate as "from > to: words", by the two shapes of its connector. */
function plates(): string[] {
  const { edges } = useDoc.getState().doc
  return useAwsLive.getState().plates.map(({ connector, words }) => `${edges[connector].source.nodeId} > ${edges[connector].target.nodeId}: ${words}`)
}

const event = (said: Parameters<typeof seen>[0]) => ({ aws: { v: 1, ...seen(said) } })

describe('an event from AWS at the door of live events', () => {
  it('is counted neither shown nor ignored when it is taken, and a malformed one is ignored at once in one sentence', () => {
    receiveFeedMessage(recordedEvents(), 'cli')
    expect(feed()).toEqual({ messages: 1, shown: 0, ignored: 0, lastIgnored: null })
    receiveFeedMessage([{ aws: { v: 2 } }, { awsSource: 'connected' }], 'cli')
    expect(feed()).toEqual({ messages: 2, shown: 0, ignored: 2, lastIgnored: MALFORMED })
  })

  it('leaves every other event to the feed as before', () => {
    receiveFeedMessage([{ from: 'Client', to: 'Agent runtime' }, { node: 'Nobody' }], 'cli')
    expect(feed()).toMatchObject({ shown: 1, ignored: 1, lastIgnored: 'No shape is called "Nobody".' })
  })

  it('keeps the latest frame of a connection for the chip', () => {
    receiveFeedMessage([{ awsSource: { v: 1, state: 'connected', account: '111122223333', region: 'eu-west-1', reads: ['traces'], behind: 12 } }], 'cli')
    expect(useAwsLive.getState().source).toEqual({ frame: { state: 'connected', account: '3333', region: 'eu-west-1', sources: 1, behind: 12 }, at: clock })
  })
})

describe('the recorded request, played in AI factory', () => {
  it('lights the hops in the order they happened, 0.3 seconds apart, each plate saying the real time: never the tool first', () => {
    playRecorded()
    vi.advanceTimersByTime(0)
    expect(plates()).toEqual(['n_client > n_runtime: 3.1 s'])
    vi.advanceTimersByTime(300)
    expect(plates()).toEqual(['n_client > n_runtime: 3.1 s', 'n_runtime > n_api: 0.4 s'])
    vi.advanceTimersByTime(600)
    expect(plates().slice(2)).toEqual(['n_runtime > n_gateway: 2 s', 'n_gateway > n_tool: 0.8 s'])
    expect(feed()).toMatchObject({ shown: 4, ignored: 0 })
  })

  it('shows the tool that is not drawn on its gateway: the shape stirs, no connector is lit for it', () => {
    playRecorded()
    vi.advanceTimersByTime(1_200)
    expect(useAwsLive.getState().counts).toMatchObject({ hops: 4, shapes: 1 })
    expect(stage.stirred.at(-1)).toEqual({ node: 'n_gateway' })
    expect(feed()).toMatchObject({ shown: 4 })
  })

  it('lets the plates of the first request stand for two seconds before the second request lays its own', () => {
    playRecorded()
    vi.advanceTimersByTime(1_200 + 1_999)
    expect(plates()).toContain('n_runtime > n_api: 0.4 s')
    expect(useAwsLive.getState().counts.hops).toBe(4)
    vi.advanceTimersByTime(1)
    expect(useAwsLive.getState().counts.hops).toBe(5)
  })

  it('plays the second request after the first: the failed hop says so on its plate, the shape wears the red ring, the stream\'s words are kept', () => {
    playRecorded()
    vi.advanceTimersByTime(5_000)
    expect(plates()).toContain('n_gateway > n_tool: failed · 0.6 s')
    expect(useAwsLive.getState().plates.find((plate) => plate.words.startsWith('failed · 0.6'))?.failed).toBe(true)
    expect(useAwsLive.getState().rings.map((ring) => ring.shape)).toEqual(['n_runtime', 'n_tool'])
    expect(useAwsLive.getState().failure).toBe('Failed at Orders tool: the tool refused order 0')
    expect(useAwsLive.getState().counts).toMatchObject({ hops: 8, shapes: 1, off: 0, undrawn: 0 })
    expect(feed()).toMatchObject({ messages: 1, shown: 8, ignored: 0 })
  })

  it('takes every plate and ring off the stage six seconds after it was laid, and writes nothing to the drawing', () => {
    const before = useDoc.getState().doc
    playRecorded()
    vi.advanceTimersByTime(5_000 + STAY_MS)
    expect(useAwsLive.getState()).toMatchObject({ plates: [], rings: [], undrawn: [] })
    expect(useDoc.getState().doc).toBe(before)
  })

  it('passes over what is held when a person stops live events, and counts it', () => {
    playRecorded()
    vi.advanceTimersByTime(0)
    stopLiveEvents(true)
    vi.advanceTimersByTime(10_000)
    expect(useAwsLive.getState().counts).toMatchObject({ hops: 1, passedOver: 8 })
    expect(feed()).toMatchObject({ shown: 1 })
    playRecorded()
    vi.advanceTimersByTime(10_000)
    expect(feed()).toMatchObject({ messages: 2, shown: 1, ignored: 1, lastIgnored: 'Live events are stopped.' })
  })
})

describe('the recorded request, played in Basic', () => {
  it('sends one packet a hop along its connector, none for the tool that is not drawn, and draws no plate and no ring', () => {
    open(loadSample('agentcore-on-aws')!, 'basic')
    playRecorded()
    vi.advanceTimersByTime(5_000)
    expect(flowEngine.stats.emitted).toBe(8)
    expect(stage.stirred).toEqual([])
    expect(useAwsLive.getState()).toMatchObject({ plates: [], rings: [], counts: { hops: 8, shapes: 1 } })
    expect(feed()).toMatchObject({ shown: 8, ignored: 0 })
  })
})

describe('a hop and its connector', () => {
  const bound = { agent: 'service:agent', api: 'host:api.example' }
  const call = event({ at: ['service:agent'], calls: ['host:api.example'], seconds: 0.4, trace: '' })

  it('puts the plate on the very connector that glows where two connectors join the two shapes', () => {
    open(drawing(bound, [['agent', 'api'], ['api', 'agent']]), 'factory')
    receiveFeedMessage([call], 'cli')
    vi.advanceTimersByTime(0)
    const lit = stage.stirred.flatMap((at) => ('edge' in at ? [at.edge] : []))
    expect(lit).toHaveLength(1)
    expect(useAwsLive.getState().plates.map((plate) => plate.connector)).toEqual(lit)
  })

  it('shows a hop that no connector carries as an undrawn hop between the two shapes, and writes nothing to the drawing', () => {
    open(drawing(bound), 'factory')
    const before = useDoc.getState().doc
    receiveFeedMessage([call], 'cli')
    vi.advanceTimersByTime(0)
    expect(useAwsLive.getState()).toMatchObject({ plates: [], undrawn: [{ from: id('agent'), target: id('api'), failed: false }], counts: { undrawn: 1, hops: 0 } })
    expect(stage.stirred).toEqual([{ node: id('agent') }, { node: id('api') }])
    expect(useDoc.getState().doc).toBe(before)
    expect(feed()).toMatchObject({ shown: 0, ignored: 0 })
  })

  it('counts a thing that is on no shape and draws nothing for it', () => {
    receiveFeedMessage([event({ at: ['service:nobody'], trace: '' })], 'cli')
    vi.advanceTimersByTime(0)
    expect(useAwsLive.getState().counts).toMatchObject({ off: 1, hops: 0, shapes: 0 })
    expect(stage.stirred).toEqual([])
  })

  it('lights neither of two shapes that stand for one thing: what they call is lit alone', () => {
    open(drawing({ agent: 'service:agent', twin: 'service:agent', api: 'host:api.example' }, [['agent', 'api'], ['twin', 'api']]), 'factory')
    receiveFeedMessage([call], 'cli')
    vi.advanceTimersByTime(0)
    expect(useAwsLive.getState()).toMatchObject({ plates: [], counts: { shapes: 1, hops: 0 } })
    expect(stage.stirred).toEqual([{ node: id('api') }])
  })
})

describe('a socket that stays open', () => {
  it('says the call is still open on the client\'s connector, plays the later batch alone, and the first span, come last, replays nothing and gives the whole time', () => {
    const [early, later, last] = socketStillOpen.map(spanEvents)
    receiveFeedMessage(early, 'cli')
    vi.advanceTimersByTime(QUIET_MS - 1)
    expect(plates()).toEqual([])
    vi.advanceTimersByTime(301)
    expect(plates()).toEqual([`n_client > n_runtime: ${CALL_STILL_OPEN}`, 'n_runtime > n_api: 0.4 s'])
    expect(feed()).toMatchObject({ shown: 2 })

    vi.advanceTimersByTime(STAY_MS)
    receiveFeedMessage(later, 'cli')
    vi.advanceTimersByTime(QUIET_MS + 300)
    expect(plates()).toEqual(['n_runtime > n_gateway: 1 s', 'n_gateway > n_tool: 0.7 s'])
    expect(feed()).toMatchObject({ shown: 4 })

    vi.advanceTimersByTime(STAY_MS)
    receiveFeedMessage(last, 'cli')
    vi.advanceTimersByTime(0)
    expect(plates()).toEqual(['n_client > n_runtime: 45 s'])
    expect(feed()).toMatchObject({ messages: 3, shown: 4, ignored: 0 })
    expect(useAwsLive.getState().counts.hops).toBe(4)
  })
})
