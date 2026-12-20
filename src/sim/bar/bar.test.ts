import { describe, expect, it } from 'vitest'
import type { LiveFeedStatus } from '../liveFeed'
import { docOf } from '../testkit'
import { feedCommand, feedExample, feedSummary, LIVE_ARRIVING_MS, liveMark, liveNow, socketNote } from './feedText'
import { flowReadout, formatRate, formatSpeed } from './readout'

const stats = (patch: Partial<Parameters<typeof flowReadout>[1]> = {}) => ({
  moving: 0,
  inFlight: 0,
  delivered: 0,
  emitted: 0,
  throughput: 0,
  ...patch,
})

describe('flowReadout', () => {
  it('says nothing until something has happened', () => {
    expect(flowReadout(false, stats())).toBeNull()
  })

  it('reports the flow while it plays', () => {
    expect(flowReadout(true, stats())).toBe('0 moving, 0 delivered, 0.0 per second')
    expect(flowReadout(true, stats({ moving: 12, inFlight: 12, delivered: 148, emitted: 160, throughput: 3.21 }))).toBe(
      '12 moving, 148 delivered, 3.2 per second',
    )
    expect(flowReadout(true, stats({ moving: 1248, delivered: 1200345, throughput: 104.6 }))).toBe(
      '1,248 moving, 1,200,345 delivered, 105 per second',
    )
  })

  it('reports packets that move while it is paused (a burst, a live feed)', () => {
    expect(flowReadout(false, stats({ moving: 3, inFlight: 9, delivered: 20, emitted: 29, throughput: 1.24 }))).toBe(
      '3 moving, 20 delivered, 1.2 per second',
    )
  })

  it('says so when it is paused with packets held in place', () => {
    expect(flowReadout(false, stats({ inFlight: 12, delivered: 148, emitted: 160, throughput: 3.2 }))).toBe(
      'Paused with 12 on the way, 148 delivered',
    )
  })

  it('does not count packets it cannot show as if they were on show', () => {
    const playing = stats({ moving: 12, inFlight: 12, delivered: 3, emitted: 15, throughput: 1 })
    expect(flowReadout(true, { ...playing, unseen: 5 })).toBe(
      '12 moving, 5 of them on layers out of view, 3 delivered, 1.0 per second',
    )
    expect(flowReadout(true, { ...playing, unseen: 12 })).toBe('12 moving, all on layers out of view, 3 delivered, 1.0 per second')
    expect(flowReadout(true, { ...playing, moving: 1, unseen: 1 })).toBe('1 moving, on a layer out of view, 3 delivered, 1.0 per second')
    expect(flowReadout(true, { ...playing, unseen: 0 })).toBe('12 moving, 3 delivered, 1.0 per second')
    expect(flowReadout(false, stats({ inFlight: 8, delivered: 2, emitted: 10, unseen: 3 }))).toBe(
      'Paused with 8 on the way, 3 of them on layers out of view, 2 delivered',
    )
    // Nothing on the way: nothing to be out of view.
    expect(flowReadout(false, stats({ delivered: 5, emitted: 5, unseen: 2 }))).toBe('5 delivered')
  })

  it('says when the packet limit is holding traffic back', () => {
    expect(flowReadout(true, stats({ moving: 10, inFlight: 10, delivered: 40, emitted: 50, throughput: 7.2, atLimit: true }))).toBe(
      '10 moving, 40 delivered, 7.2 per second, at the packet limit',
    )
  })

  it('says how many packets were stopped going round a loop', () => {
    expect(flowReadout(true, stats({ moving: 4, inFlight: 4, delivered: 9, emitted: 20, throughput: 0.5, looped: 7 }))).toBe(
      '4 moving, 9 delivered, 0.5 per second, 7 stopped in a loop',
    )
    expect(flowReadout(false, stats({ delivered: 9, emitted: 16, looped: 7 }))).toBe('9 delivered, 7 stopped in a loop')
    expect(flowReadout(false, stats({ inFlight: 2, delivered: 9, emitted: 18, looped: 7 }))).toBe(
      'Paused with 2 on the way, 9 delivered, 7 stopped in a loop',
    )
  })

  it('keeps the total once everything has arrived', () => {
    expect(flowReadout(false, stats({ delivered: 5, emitted: 5 }))).toBe('5 delivered')
    expect(flowReadout(false, stats({ emitted: 2 }))).toBe('0 delivered')
  })
})

describe('formatRate and formatSpeed', () => {
  it('rounds rates to one decimal, and to whole numbers once large', () => {
    expect(formatRate(0)).toBe('0.0')
    expect(formatRate(0.04)).toBe('0.0')
    expect(formatRate(3.25)).toBe('3.3')
    expect(formatRate(99.94)).toBe('99.9')
    expect(formatRate(99.96)).toBe('100')
    expect(formatRate(1234.5)).toBe('1,235')
    expect(formatRate(Number.NaN)).toBe('0.0')
    expect(formatRate(-2)).toBe('0.0')
  })

  it('writes speeds as multipliers', () => {
    expect(formatSpeed(0.25)).toBe('0.25×')
    expect(formatSpeed(1)).toBe('1×')
    expect(formatSpeed(4)).toBe('4×')
    expect(formatSpeed(1.3333)).toBe('1.33×')
  })
})

const feed = (patch: Partial<LiveFeedStatus> = {}): LiveFeedStatus => ({
  state: 'off',
  url: 'ws://localhost:8787/',
  messages: 0,
  shown: 0,
  ignored: 0,
  lastIgnored: null,
  from: null,
  at: null,
  stopped: false,
  wasOn: false,
  problem: null,
  ...patch,
})

/** The moment the tests read the feed at; a message "just now" came a second before it. */
const NOW = Date.UTC(2030, 0, 1)
const justNow = (from: string, patch: Partial<LiveFeedStatus> = {}): LiveFeedStatus => feed({ from, at: NOW - 1000, messages: 1, shown: 1, ...patch })

describe('liveNow: where live events stand, in one place', () => {
  it('says that nothing arrives, also with a WebSocket that is still being reached', () => {
    expect(liveNow(feed(), NOW)).toEqual({ state: 'off', tone: 'idle', label: 'Live events', sentence: 'No live events are arriving.' })
    expect(liveNow(feed({ state: 'connecting' }), NOW)).toMatchObject({ state: 'off', label: 'Live events: connecting' })
    expect(liveNow(feed({ state: 'retrying', problem: 'Could not reach ws://localhost:8787/. Trying again.' }), NOW)).toMatchObject({ state: 'off', label: 'Live events: connecting' })
  })

  it('says a WebSocket that is open and quiet is listening', () => {
    expect(liveNow(feed({ state: 'open' }), NOW)).toEqual({ state: 'listening', tone: 'ok', label: 'Live events: connected', sentence: 'Connected to ws://localhost:8787/' })
  })

  it('says from whom events arrive through the app, with no WebSocket at all', () => {
    expect(liveNow(justNow('cli'), NOW)).toEqual({ state: 'arriving', tone: 'ok', label: 'Live events: the command line', sentence: 'Live events arrive through this app, from the command line.' })
    expect(liveNow(justNow('mcp'), NOW).label).toBe('Live events: an agent')
    expect(liveNow(justNow('api'), NOW).sentence).toBe('Live events arrive through this app, from a program.')
    // A sender's own word is said as it came.
    expect(liveNow(justNow('billing-bot'), NOW).label).toBe('Live events: billing-bot')
  })

  it('names the address for events of a WebSocket, and says nothing of the app', () => {
    expect(liveNow(justNow('ws://localhost:8787/', { state: 'open' }), NOW)).toMatchObject({ state: 'arriving', label: 'Live events: ws://localhost:8787/', sentence: 'Live events arrive from ws://localhost:8787/.' })
  })

  it('stops saying that events arrive five seconds after the latest message', () => {
    const quiet = feed({ from: 'cli', at: NOW - LIVE_ARRIVING_MS, messages: 9, shown: 9 })
    expect(liveNow({ ...quiet, at: NOW - LIVE_ARRIVING_MS + 1 }, NOW).state).toBe('arriving')
    expect(liveNow(quiet, NOW).state).toBe('off')
    expect(liveNow({ ...quiet, state: 'open' }, NOW).state).toBe('listening')
  })

  it('says stopped before anything else, in the sentence an ignored message is counted with', () => {
    expect(liveNow(justNow('cli', { stopped: true, state: 'open' }), NOW)).toEqual({ state: 'stopped', tone: 'idle', label: 'Live events: stopped', sentence: 'Live events are stopped.' })
  })
})

describe('liveMark: what the chrome wears while events arrive or are stopped', () => {
  it('is nothing while nothing arrives', () => {
    expect(liveMark(feed(), NOW)).toBeNull()
    expect(liveMark(feed({ state: 'open' }), NOW)).toBeNull()
    expect(liveMark(feed({ from: 'cli', at: NOW - LIVE_ARRIVING_MS, shown: 3 }), NOW)).toBeNull()
  })

  it('says from whom, and as a fact how many were shown and how many ignored', () => {
    expect(liveMark(justNow('cli'), NOW)).toEqual({ state: 'arriving', label: 'Live events: the command line', fact: 'Live events: the command line, 1 shown' })
    expect(liveMark(justNow('mcp', { shown: 1280, ignored: 3 }), NOW)?.fact).toBe('Live events: an agent, 1,280 shown, 3 ignored')
  })

  it('says stopped, with no count', () => {
    expect(liveMark(justNow('cli', { stopped: true, ignored: 40 }), NOW)).toEqual({ state: 'stopped', label: 'Live events: stopped', fact: 'Live events: stopped' })
  })
})

describe('feedSummary', () => {
  it('heads the panel with where live events stand', () => {
    expect(feedSummary(feed(), NOW)).toEqual({ tone: 'idle', headline: 'No live events are arriving.', detail: null })
    expect(feedSummary(feed({ state: 'open' }), NOW)).toMatchObject({ tone: 'ok', headline: 'Connected to ws://localhost:8787/' })
    expect(feedSummary(justNow('cli'), NOW)).toEqual({ tone: 'ok', headline: 'Live events arrive through this app, from the command line.', detail: '1 message received, 1 event shown' })
  })

  it('counts what arrived, in good grammar, WebSocket or not', () => {
    expect(feedSummary(feed({ state: 'open', messages: 1, shown: 1 }), NOW).detail).toBe('1 message received, 1 event shown')
    expect(feedSummary(feed({ messages: 1240, shown: 2000, ignored: 3, lastIgnored: 'No shape is called "X".' }), NOW).detail).toBe(
      '1,240 messages received, 2,000 events shown, 3 ignored (latest: No shape is called "X".)',
    )
    // Events sent by the page's own hand: no message was received.
    expect(feedSummary(feed({ shown: 4 }), NOW)).toEqual({ tone: 'idle', headline: 'No live events are arriving.', detail: '4 events shown' })
  })
})

describe('socketNote: what a WebSocket of a person\'s own says of itself', () => {
  it('says what is wrong, that it is being reached, or nothing', () => {
    expect(socketNote(feed())).toBeNull()
    expect(socketNote(feed({ state: 'open' }))).toBeNull()
    expect(socketNote(feed({ state: 'connecting' }))).toEqual({ tone: 'busy', text: 'Connecting to ws://localhost:8787/' })
    expect(socketNote(feed({ state: 'retrying', problem: 'Could not reach ws://localhost:8787/. Trying again.' }))).toEqual({ tone: 'problem', text: 'Could not reach ws://localhost:8787/. Trying again.' })
    expect(socketNote(feed({ problem: 'Enter a WebSocket address, such as ws://localhost:8787.' }))?.tone).toBe('problem')
  })

  it('says after a reload that the feed was on, until it is on again', () => {
    expect(socketNote(feed({ wasOn: true }))).toEqual({ tone: 'idle', text: 'The feed at ws://localhost:8787/ was on before this page was loaded again.' })
    expect(socketNote(feed({ wasOn: true, state: 'open' }))).toBeNull()
  })
})

describe('feedCommand', () => {
  const facts = { address: 'http://127.0.0.1:4317', command: { script: '/opt/superglass/cli/bin.js', built: true } }

  it('pipes the example into this installation\'s own command, for the open diagram and the server behind the page', () => {
    const example = feedExample(docOf([{ id: 'a', label: 'Planner' }, { id: 'b', label: 'Orders' }], [{ id: 'e', source: 'a', target: 'b' }]))
    expect(feedCommand(example, facts, 'ticket-line')).toBe(`echo '{ "from": "Planner", "to": "Orders" }' | node "/opt/superglass/cli/bin.js" live ticket-line --server http://127.0.0.1:4317`)
  })

  it('keeps a name with a quote in it one argument of the shell, and an id that is no plain word too', () => {
    const example = feedExample(docOf([{ id: 'a', label: "Bob's desk" }, { id: 'b', label: 'Orders' }], [{ id: 'e', source: 'a', target: 'b' }]))
    expect(feedCommand(example, facts, 'my file')).toBe(`echo '{ "from": "Bob'\\''s desk", "to": "Orders" }' | node "/opt/superglass/cli/bin.js" live 'my file' --server http://127.0.0.1:4317`)
  })

  it('shows the place of the id where the id begins with a hyphen', () => {
    const example = feedExample(docOf([{ id: 'a', label: 'Planner' }, { id: 'b', label: 'Orders' }], [{ id: 'e', source: 'a', target: 'b' }]))
    expect(feedCommand(example, facts, '-rf')).toBe(`echo '{ "from": "Planner", "to": "Orders" }' | node "/opt/superglass/cli/bin.js" live THE-ID-OF-THE-DIAGRAM --server http://127.0.0.1:4317`)
  })

  it('lays the address of the server into the line as one word for a shell, whatever marks it holds', () => {
    const example = feedExample(docOf([{ id: 'a', label: 'Planner' }, { id: 'b', label: 'Orders' }], [{ id: 'e', source: 'a', target: 'b' }]))
    const marked = { ...facts, address: 'http://127.0.0.1:4317; touch RAN' }
    expect(feedCommand(example, marked, 'ticket-line')).toBe(`echo '{ "from": "Planner", "to": "Orders" }' | node "/opt/superglass/cli/bin.js" live ticket-line --server 'http://127.0.0.1:4317; touch RAN'`)
  })
})

describe('feedExample', () => {
  it('names two connected shapes of the diagram', () => {
    const doc = docOf(
      [
        { id: 'n1', label: '' },
        { id: 'n2', label: 'Queue' },
        { id: 'n3', label: 'API\ngateway' },
        { id: 'n4', label: 'Database "main"' },
      ],
      [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n3', target: 'n4' },
      ],
    )
    const example = feedExample(doc)
    expect(example.real).toBe(true)
    expect(example.event).toEqual({ from: 'API gateway', to: 'Database "main"' })
    expect(example.json).toBe('{ "from": "API gateway", "to": "Database \\"main\\"" }')
    expect(JSON.parse(example.json)).toEqual(example.event)
    expect(example.script).toBe('window.superglass.flow.emit({ from: "API gateway", to: "Database \\"main\\"" })')
  })

  it('uses ids for shapes without a label, and skips connectors that carry no data', () => {
    const doc = docOf(
      [{ id: 'n1', label: 'Hidden' }, { id: 'n2', label: 'Away' }, { id: 'n3', label: '' }, { id: 'n4', label: 'Sink' }],
      [
        { id: 'e1', source: 'n1', target: 'n2', flow: { enabled: false } },
        { id: 'e2', source: 'n3', target: 'n4' },
      ],
    )
    expect(feedExample(doc).event).toEqual({ from: 'n3', to: 'Sink' })
  })

  it('falls back to placeholders on a diagram with nothing connected', () => {
    const example = feedExample(docOf([{ id: 'n1' }]))
    expect(example.real).toBe(false)
    expect(example.json).toBe('{ "from": "A", "to": "B" }')
  })
})

describe('the readout while some colours are shown alone', () => {
  const playing = stats({ moving: 12, inFlight: 12, delivered: 3, emitted: 15, throughput: 1 })

  it('says beside the count, in few words, how many of the dots are in colours that are not shown', () => {
    expect(flowReadout(true, { ...playing, notShown: 8 })).toBe('12 moving, 8 in hidden colours, 3 delivered, 1.0 per second')
    expect(flowReadout(true, { ...playing, notShown: 12 })).toBe('12 moving, all in hidden colours, 3 delivered, 1.0 per second')
    expect(flowReadout(true, { ...playing, moving: 1, notShown: 1 })).toBe('1 moving, in a hidden colour, 3 delivered, 1.0 per second')
    expect(flowReadout(false, stats({ inFlight: 8, delivered: 2, emitted: 10, notShown: 3 }))).toBe('Paused with 8 on the way, 3 in hidden colours, 2 delivered')
  })

  it('says it after the dots on layers out of view, each counted once', () => {
    expect(flowReadout(true, { ...playing, unseen: 2, notShown: 5 })).toBe('12 moving, 2 of them on layers out of view, 5 in hidden colours, 3 delivered, 1.0 per second')
  })

  it('says the sentence of every day while every colour is shown', () => {
    expect(flowReadout(true, { ...playing, notShown: 0 })).toBe('12 moving, 3 delivered, 1.0 per second')
    expect(flowReadout(true, playing)).toBe('12 moving, 3 delivered, 1.0 per second')
    expect(flowReadout(false, stats({ delivered: 5, emitted: 5, notShown: 2 }))).toBe('5 delivered')
  })
})
