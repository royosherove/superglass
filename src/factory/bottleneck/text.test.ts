import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScenarioChange } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import { findingsOf, sayExpectation } from '../findings'
import { describeChange, expandPreset, nothingMoreWords, verdict, verdictText } from '../simulate'
import type { Constraint, Stop, Wait, Waiting } from '../waits'
import { cannotSay, constraintOf, heldLongest, sayConstraint, sayHeld, sayStop, waitingAt, waitingText } from '../waits'
import { NOTHING_HELD } from '../words'
import { playsFor } from './plays'
import { PUT_IN_THE_CHAT } from './plays/most'
import { shownBy } from './proof'
import { bottleneckDocument, bottleneckText } from './text'
import type { Offer, Play, Tried } from './types'

/**
 * The bottleneck as text (ai-factory-toc.md, T8.1 and T8.2), on a record of the product's engine. The text writes
 * little itself: it puts together what the one writer of each sentence says. So here the other seats' writers
 * (the rule and its sentence, what waits at a moment, what cannot be said, the playbook, what the trials have shown)
 * answer what each test hands them, and what is held is this file's own: which writer is asked with what, the
 * order, the lines of its own, and the line an agent copies. `text.engine.test.ts` reads the same text with every
 * writer as it stands in the tree.
 */
vi.mock('../waits', async (importOriginal) => {
  const real = await importOriginal<typeof import('../waits')>()
  return { ...real, constraintOf: vi.fn(), sayConstraint: vi.fn(), cannotSay: vi.fn(), waitingAt: vi.fn(), waitingText: vi.fn(), heldLongest: vi.fn(), sayHeld: vi.fn(), sayStop: vi.fn() }
})
vi.mock('./proof', async (importOriginal) => {
  const real = await importOriginal<typeof import('./proof')>()
  return { ...real, shownBy: vi.fn() }
})
vi.mock('./plays', async (importOriginal) => {
  const real = await importOriginal<typeof import('./plays')>()
  return { ...real, playsFor: vi.fn() }
})

const doc = factoryDoc(
  [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
    { id: 'agents', label: 'Coding agents', role: 'work', by: 'agent', workers: 6, takes: 600 },
    { id: 'reviewers', label: 'Reviewers', role: 'work', by: 'person', workers: 2, takes: 1800, hours: 'office' },
    { id: 'merge', label: 'Merge queue', role: 'work', by: 'system', workers: 1, takes: 60 },
  ],
  [
    { id: 'a', from: 'tickets', to: 'agents' },
    { id: 'b', from: 'agents', to: 'reviewers' },
    { id: 'c', from: 'reviewers', to: 'merge' },
  ],
)
const graph = readFactory(doc)
const busy = scenario({ name: 'A busy day', load: 'stream', clock: { lasts: 24 * HOUR } })
const run = simulate(graph, busy)
const reader = readRun(run, graph)
const said = verdict(run, graph, reader)
const ask = { doc, scenario: busy } as const

const AT_REVIEWERS: Constraint = {
  none: null,
  at: 'reviewers',
  seenAt: null,
  kind: 'hours',
  rule: false,
  limits: 'done',
  share: 0.8,
  closedShare: 0.72,
  also: null,
  second: 'agents',
  room: ['merge'],
  moment: 12 * HOUR,
  usual: false,
}
const CARD = 'The bottleneck is Reviewers. Its hours first: 72% of the waiting for it fell outside them.'
const CANNOT = ['One run. Different chances change this: run it again.', 'Work has no price here.']

/** So many pieces of work in line at a shape, as the one reader tells it. */
function inLine(at: string, count: number): Wait {
  return { at, cause: 'full', line: true, cases: Array.from({ length: count }, (_, i) => i), since: 0, keeps: [], end: at, via: [], through: [], ends: 'open', until: null, then: null, guess: false }
}
const lines = (waits: Wait[]) => (_run: unknown, _graph: unknown, _reader: unknown, time: number): Waiting => ({ time, waits, stops: [] })

const play = (id: string, of: Play['of'], name: string): Play => ({ id, of, name, offer: () => ({ not: 'Not asked here.' }) })
const offer = (set: Partial<Offer>): Offer => ({ why: '', watch: '', usual: false, at: { node: 'reviewers' }, makes: 'whatIf', button: '', ...set })
const fits = (one: Play, set: Partial<Offer>) => ({ play: one, offer: offer(set), not: null, tried: null })
const unfit = (one: Play, not: string) => ({ play: one, offer: null, not, tried: null })

beforeEach(() => {
  vi.mocked(constraintOf).mockReset().mockReturnValue(AT_REVIEWERS)
  vi.mocked(sayConstraint).mockReset().mockReturnValue(CARD)
  vi.mocked(cannotSay).mockReset().mockReturnValue(CANNOT)
  vi.mocked(waitingAt)
    .mockReset()
    .mockImplementation(lines([inLine('agents', 188), inLine('reviewers', 403)]))
  vi.mocked(waitingText).mockReset().mockReturnValue('')
  vi.mocked(heldLongest).mockReset().mockReturnValue([])
  vi.mocked(sayHeld).mockReset().mockReturnValue('')
  vi.mocked(sayStop).mockReset().mockReturnValue({ title: '', lines: [] })
  vi.mocked(shownBy).mockReset().mockReturnValue({})
  vi.mocked(playsFor).mockReset().mockReturnValue([])
})

describe('the block a load’s text ends with (T8.1, `bottleneckText`)', () => {
  it('has three lines always, and last what this cannot say', () => {
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' })).toBe(
      [
        'The bottleneck: Reviewers. Its hours first: 72% of the waiting for it fell outside them.',
        'Not tried yet. A second line: Coding agents, 188 in line at the end.',
        'Worst moment: Mon 21:00 (43,200 s in): 403 in line at Reviewers.',
        'Cannot say: One run. Different chances change this: run it again. Work has no price here.',
      ].join('\n'),
    )
  })

  it('asks the one writer of each sentence, with the verdict handed in and what the trials have shown', () => {
    vi.mocked(shownBy).mockReturnValue({ rule: true })
    bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' })
    expect(vi.mocked(constraintOf)).toHaveBeenCalledWith(run, graph, reader, said)
    expect(vi.mocked(sayConstraint)).toHaveBeenCalledWith(AT_REVIEWERS, run, graph, { rule: true })
    // The second line is counted at the end of the run and the worst moment at its own, by the one reader.
    expect(vi.mocked(waitingAt).mock.calls.map((call) => call[3])).toEqual([run.ended, 12 * HOUR])
  })

  it('gives a person no seconds', () => {
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'person' })
    expect(text.split('\n')[2]).toBe('Worst moment: Mon 21:00: 403 in line at Reviewers.')
    expect(text).not.toMatch(/ s in\)/)
  })

  it('counts a line as the stage shows it where the reader of what waits tells none there, and says no count where nothing stands', () => {
    vi.mocked(waitingAt).mockImplementation(lines([]))
    const shown = reader.frameAt({ at: 'time', time: 12 * HOUR, glide: 0 }, { scope: '' }).stations.get('reviewers')?.waiting ?? 0
    expect(shown).toBeGreaterThan(0)
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')
    expect(text[1]).toBe('Not tried yet. A second line: Coding agents.')
    expect(text[2]).toBe(`Worst moment: Mon 21:00 (43,200 s in): ${shown} in line at Reviewers.`)
  })

  it('says, where no line stands at the worst moment, what the shape holds up then, in its hover’s own title', () => {
    // Work that is held (a timer, machines) stands in no line: the reader tells the shape that holds it up, and its hover's writer says how many.
    const stop: Stop = { at: 'merge', cause: 'timer', cases: 17, from: ['merge'], has: [], ends: 'at', until: 13 * HOUR, free: null, standing: 17 }
    const waiting = (_run: unknown, _graph: unknown, _reader: unknown, time: number): Waiting => ({ time, waits: [], stops: [stop] })
    vi.mocked(waitingAt).mockImplementation(waiting)
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, at: 'merge', kind: 'onPurpose', rule: true, second: null })
    vi.mocked(sayStop).mockReturnValue({ title: 'Merge queue holds up 17', lines: ['17 tasks are held at Merge queue on purpose.'] })
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')
    expect(text[2]).toBe('Worst moment: Mon 21:00 (43,200 s in): Merge queue holds up 17.')
    expect(vi.mocked(sayStop)).toHaveBeenCalledWith(stop, { time: 12 * HOUR, waits: [], stops: [stop] }, { run, graph, reader })
    // For a person the same, with no seconds; and nothing after the moment where the reader tells no stop at the shape.
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'person' }).split('\n')[2]).toBe('Worst moment: Mon 21:00: Merge queue holds up 17.')
    vi.mocked(waitingAt).mockImplementation(lines([]))
    vi.mocked(sayStop).mockClear()
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')[2]).toBe('Worst moment: Mon 21:00 (43,200 s in).')
    expect(vi.mocked(sayStop)).not.toHaveBeenCalled()
  })

  it('names where the line is seen when that is another shape, and no second line where none is', () => {
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, seenAt: 'agents', second: null })
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')
    expect(text[1]).toBe('Not tried yet.')
    expect(text[2]).toBe('Worst moment: Mon 21:00 (43,200 s in): 188 in line at Coding agents.')
  })

  it('lets a sentence with another head stand as the card says it, and names no worst moment where no shape is named', () => {
    const none = 'No bottleneck: it finishes what arrives, and no wait is a tenth of the lead time. What arrives sets the pace.'
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'keepsUp', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    vi.mocked(sayConstraint).mockReturnValue(none)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' })).toBe([none, `Cannot say: ${CANNOT.join(' ')}`].join('\n'))
    // Where the line is longest elsewhere the card's sentence begins with the line: it stands whole.
    const further = 'The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: too few at once.'
    vi.mocked(constraintOf).mockReturnValue(AT_REVIEWERS)
    vi.mocked(sayConstraint).mockReturnValue(further)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')[0]).toBe(further)
  })

  it('is empty where no sentence is written of the run, whatever is asked with it but a moment', () => {
    vi.mocked(sayConstraint).mockReturnValue('')
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'unknown', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' })).toBe('')
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true, at: 'worst', trials: [] })).toBe('')
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'person', plays: true })).toBe('')
    expect(vi.mocked(playsFor)).not.toHaveBeenCalled()
  })

  it('says how sure with what was tried, and lists it', () => {
    const tried = (name: string, done: number, more: Partial<Tried> = {}): Tried => ({ whatIf: name, name, play: null, by: null, totals: { ...run.totals, done }, constraint: AT_REVIEWERS, before: null, trial: false, ...more })
    const was = run.totals.done
    const one = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', trials: [tried('Six reviewers', was + 210, { play: 'oneMore' })] }).split('\n')
    expect(one[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
    expect(one[3]).toBe(`Tried so far: Six reviewers: ${was + 210} done, was ${was}. The bottleneck is still Reviewers.`)

    const several = bottleneckText(run, graph, reader, said, {
      ...ask,
      for: 'agent',
      trials: [
        tried('Open when work is waiting', was + 200, { play: 'allHours', constraint: { ...AT_REVIEWERS, kind: 'tooFew' } }),
        tried('Trial: Reviewers 3 at once', was + 41, { whatIf: null, trial: true }),
        tried('Two agents at once', was - 11, { play: 'startLess', totals: { ...run.totals, done: was - 11, bottleneck: 'agents' } }),
        tried('Not run yet', 0, { totals: null, constraint: null }),
        tried('Of the round before', 5, { before: 'Before, as drawn:' }),
      ],
    }).split('\n')
    expect(several[1]).toBe(`Tried: works all hours gets ${was + 200} done, one more at once here ${was + 41}, was ${was}. The hours first. A second line: Coding agents, 188 in line at the end.`)
    expect(several.slice(3, 7)).toEqual([
      'Tried so far:',
      `- Open when work is waiting: ${was + 200} done, was ${was}. The bottleneck is still Reviewers: too few at once now.`,
      `- Trial: Reviewers 3 at once: ${was + 41} done, was ${was}. The bottleneck is still Reviewers.`,
      `- Two agents at once: ${was - 11} done, was ${was}. The line moved to Coding agents.`,
    ])
    // A row of a round before stands under the line that names its ground (T3.5), after this round's.
    expect(several.slice(7, 9)).toEqual(['Before, as drawn:', '- Of the round before: 5 done.'])
    expect(several[9]).toBe(`Cannot say: ${CANNOT.join(' ')}`)
    // What the trials have shown is asked of all of them, the run with no what-if first: this run itself.
    const shown = vi.mocked(shownBy).mock.calls.at(-1)?.[1] ?? []
    expect(shown.map((row) => row.name)).toEqual(['No what-if', 'Open when work is waiting', 'Trial: Reviewers 3 at once', 'Two agents at once', 'Not run yet', 'Of the round before'])
    expect(shown[0]).toMatchObject({ whatIf: null, totals: run.totals, constraint: AT_REVIEWERS, trial: false, before: null })
  })
})

describe('the rounds before the keep, in the text (T3.5, T8.2)', () => {
  const was = run.totals.done
  const tooFew: Constraint = { ...AT_REVIEWERS, kind: 'tooFew' }
  const atAgents: Constraint = { ...AT_REVIEWERS, at: 'agents', kind: 'tooFew', second: 'reviewers' }
  const of = (name: string, done: number, constraint: Constraint, before: string, more: Partial<Tried> = {}): Tried => ({ whatIf: name, name, play: null, by: null, totals: { ...run.totals, done }, constraint, before, trial: false, ...more })
  const second = 'Before, on top of Open when work is waiting:'
  const first = 'Before, as drawn:'
  // As the dock's rows come: the round just before first, its run with no what-if leading each.
  const rounds: Tried[] = [
    of('No what-if', was + 200, tooFew, second, { whatIf: null }),
    of('Six reviewers', was + 300, atAgents, second),
    of('No what-if', was, AT_REVIEWERS, first, { whatIf: null }),
    of('Open when work is waiting', was + 200, tooFew, first),
    of('Trial: Reviewers 3 at once', was + 41, AT_REVIEWERS, first, { whatIf: null, trial: true }),
    of('Not run then', 0, AT_REVIEWERS, first, { totals: null, constraint: null }),
  ]
  const expected = [
    second,
    `- No what-if: ${was + 200} done.`,
    `- Six reviewers: ${was + 300} done, was ${was + 200}. The bottleneck moved to Coding agents, was Reviewers.`,
    first,
    `- No what-if: ${was} done.`,
    `- Open when work is waiting: ${was + 200} done, was ${was}. The bottleneck is still Reviewers: too few at once now.`,
    `- Trial: Reviewers 3 at once: ${was + 41} done, was ${was}. The bottleneck is still Reviewers.`,
  ]

  it('lists each round under the line that names its ground, its rows against its own run with no what-if', () => {
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'person', trials: rounds }).split('\n')
    // Nothing was tried in this round: no "Tried so far", and the rounds stand after the worst moment.
    expect(text.slice(3, 10)).toEqual(expected)
    expect(text[10]).toBe(`Cannot say: ${CANNOT.join(' ')}`)
    // What was kept and what it gained is in the exported file too, after what was tried in this round.
    const tried: Tried = { whatIf: 'w7', name: 'Cover the closed hours', play: 'coverHours', by: null, totals: { ...run.totals, done: was + 9 }, constraint: AT_REVIEWERS, before: null, trial: false }
    const whole = bottleneckDocument(run, graph, reader, said, { ...ask, trials: [tried, ...rounds] }).split('\n')
    const at = whole.indexOf(`Tried so far: Cover the closed hours: ${was + 9} done, was ${was}. The bottleneck is still Reviewers.`)
    expect(at).toBeGreaterThan(0)
    expect(whole.slice(at + 1, at + 8)).toEqual(expected)
    // The rows of a round before are no trial of this round's bottleneck.
    expect(text[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
  })
})

describe('a moment of the run (T8.2, with "at")', () => {
  it('puts the list of what waits at the margin, as the block’s other lists stand, though its writer steps it in', () => {
    vi.mocked(waitingText).mockReturnValue('Waiting at Mon 21:00 (43,200 s in):\n  - Reviewers holds up 403: closed until Tue 09:00.\n  - Coding agents holds up 188.')
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', at: 12 * HOUR }).split('\n')
    expect(text.slice(3, 6)).toEqual(['Waiting at Mon 21:00 (43,200 s in):', '- Reviewers holds up 403: closed until Tue 09:00.', '- Coding agents holds up 188.'])
  })


  it('reads a moment past the end of the run at its end, and one before its start at the start', () => {
    vi.mocked(waitingText).mockReturnValue('Waiting at the end:')
    for (const [asked, read] of [
      [99_999_999, run.ended],
      [-5, 0],
      [12 * HOUR, 12 * HOUR],
    ] as const) {
      vi.mocked(waitingAt).mockClear()
      expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', at: asked }).split('\n')).toContain('Waiting at the end:')
      expect(vi.mocked(waitingAt).mock.calls.at(-1)?.[3]).toBe(read)
    }
  })
})

describe('what the text says from the document', () => {
  // The same factory with nothing stored on two of its shapes: they run on their concept's numbers alone.
  const bare = structuredClone(doc)
  delete bare.nodes.reviewers.factory
  delete bare.nodes.merge.factory
  const bareGraph = readFactory(bare)

  it('puts Simulate’s count of the shapes on usual numbers first in what this cannot say', () => {
    expect(bottleneckText(run, bareGraph, reader, said, { doc: bare, scenario: busy, for: 'agent' }).split('\n').at(-1)).toBe(
      'Cannot say: 2 of 4 shapes run on usual numbers. One run. Different chances change this: run it again. Work has no price here.',
    )
    // Where every shape has a number somebody set, the count is not among what cannot be said.
    vi.mocked(cannotSay).mockReturnValue(['One run. Different chances change this: run it again.'])
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n').at(-1)).toBe('Cannot say: One run. Different chances change this: run it again.')
    expect(bottleneckDocument(run, bareGraph, reader, said, { doc: bare, scenario: busy }).split('\n\n').at(-2)).toBe('What these numbers cannot tell you:\n- 2 of 4 shapes run on usual numbers.\n- One run. Different chances change this: run it again.')
    vi.mocked(cannotSay).mockReturnValue(CANNOT)
  })

  it('leaves the count out where the text it is appended to says it itself: one fact once', () => {
    expect(bottleneckText(run, bareGraph, reader, said, { doc: bare, scenario: busy, for: 'agent', usualSaid: true }).split('\n').at(-1)).toBe('Cannot say: One run. Different chances change this: run it again. Work has no price here.')
    expect(bottleneckText(run, bareGraph, reader, said, { doc: bare, scenario: busy, for: 'agent', usualSaid: false }).split('\n').at(-1)).toBe('Cannot say: 2 of 4 shapes run on usual numbers. One run. Different chances change this: run it again. Work has no price here.')
    // With nothing else that cannot be said there is no such line.
    vi.mocked(cannotSay).mockReturnValue([])
    expect(bottleneckText(run, bareGraph, reader, said, { doc: bare, scenario: busy, for: 'agent', usualSaid: true }).split('\n').at(-1)).toMatch(/^Worst moment: /)
    vi.mocked(cannotSay).mockReturnValue(CANNOT)
  })

  it('lets the document correct the rule’s "not usual" of a shape with no concept, and never the other way', () => {
    // The rule says set, the shape has no concept and the document says nobody set Reviewers' numbers: it is said.
    // (Nothing is stored on that shape in this drawing, so no trial can be made of it: "Not tried yet." is said only
    // of what can be tried.)
    expect(bareGraph.stations.get('reviewers')?.concept).toBeUndefined()
    expect(bottleneckText(run, bareGraph, reader, said, { doc: bare, scenario: busy, for: 'agent' }).split('\n')[1]).toBe(
      "Read from usual numbers: nobody set Reviewers' at once, takes or hours. A second line: Coding agents, 188 in line at the end.",
    )
    // Never the other way: where the rule says usual it stands, whatever else is stored on the shape
    // (T4.1: "nobody set its at once, takes and hours"; the card says the same sentence).
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, usual: true })
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')[1]).toBe(
      "Not tried yet. Read from usual numbers: nobody set Reviewers' at once, takes or hours. A second line: Coding agents, 188 in line at the end.",
    )
    // Where numbers are stored on the shape the rule's "not usual" stands.
    vi.mocked(constraintOf).mockReturnValue(AT_REVIEWERS)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' }).split('\n')[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
  })

  it('does not say "Read from usual numbers" of a shape a change of the run names: that is somebody setting it (T4.1)', () => {
    // Nothing is stored on Reviewers in the drawing, and the scenario's own change sets how many work there.
    const own = { ...busy, changes: [{ target: { node: 'reviewers' }, set: { workers: 3 } }] }
    const changed = simulate(bareGraph, own)
    const read = readRun(changed, bareGraph)
    expect(bottleneckText(changed, bareGraph, read, verdict(changed, bareGraph, read), { doc: bare, scenario: own, for: 'person' }).split('\n')[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
    // The same of the what-if the run was made with.
    const withWhatIf = { ...busy, whatIfs: [{ id: 'w3', name: 'Three reviewers', changes: [{ target: { node: 'reviewers' }, set: { workers: 3 } }] }] }
    const tried = simulate(bareGraph, withWhatIf, { whatIf: 'w3' })
    const triedRead = readRun(tried, bareGraph)
    expect(bottleneckText(tried, bareGraph, triedRead, verdict(tried, bareGraph, triedRead), { doc: bare, scenario: withWhatIf, for: 'person' }).split('\n')[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
    // A change that names another shape leaves the document's answer standing.
    const elsewhere = { ...busy, changes: [{ target: { node: 'agents' }, set: { workers: 7 } }] }
    const other = simulate(bareGraph, elsewhere)
    const otherRead = readRun(other, bareGraph)
    expect(bottleneckText(other, bareGraph, otherRead, verdict(other, bareGraph, otherRead), { doc: bare, scenario: elsewhere, for: 'person' }).split('\n')[1]).toBe(
      "Read from usual numbers: nobody set Reviewers' at once, takes or hours. A second line: Coding agents, 188 in line at the end.",
    )
  })
})

describe('a run made with a what-if, in the text', () => {
  const allHours = expandPreset('Works all hours', graph, 'Reviewers', { scenario: busy, whatIf: null })
  const withWhatIf = { ...busy, whatIfs: [{ id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: allHours }] }
  const tried = simulate(graph, withWhatIf, { whatIf: 'w1' })
  const triedReader = readRun(tried, graph)
  const base: Tried = { whatIf: null, name: 'No what-if', play: null, by: null, totals: run.totals, constraint: AT_REVIEWERS, before: null, trial: false }

  it('begins with where the bottleneck is now, as the card says it in place of its first sentence', () => {
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, kind: 'tooFew' })
    expect(tried.totals.done).toBeGreaterThan(run.totals.done * 1.5)
    const text = bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf, for: 'agent', trials: [base] }).split('\n')
    expect(text[0]).toBe('The bottleneck is still Reviewers: too few at once now.')
    expect(text[2]).toMatch(/^Worst moment: Mon 21:00 \(43,200 s in\)/)
  })

  it('ends the sentence of a line that moved with the two counts the caller hands in', () => {
    const line = tried.totals.bottleneck
    expect(line).not.toBeNull()
    // The run it is compared with got as much done, and work waited longest at another shape in it.
    const elsewhere: Tried = { ...base, totals: { ...tried.totals, bottleneck: line === 'agents' ? 'reviewers' : 'agents' } }
    const name = graph.stations.get(line ?? '')?.label
    const asked = { doc, scenario: withWhatIf, for: 'agent', trials: [elsewhere] } as const
    const same = nothingMoreWords(tried.totals.done, tried.totals.done)
    const first = (text: string): string => text.split('\n')[0]
    expect(first(bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { ...asked, lines: { now: 546, was: 185 } }))).toBe(`${same} The line moved to ${name}: 546 in line, was 185.`)
    // Without them the sentence ends at the shape's name: the text has one record, and the count "was" is of the other.
    expect(first(bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), asked))).toBe(`${same} The line moved to ${name}.`)
    // Where more gets done no line is named, whatever is handed in.
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, kind: 'tooFew' })
    expect(first(bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { ...asked, trials: [base], lines: { now: 546, was: 185 } }))).toBe('The bottleneck is still Reviewers: too few at once now.')
  })

  it('does not say where the bottleneck is a second time on the row of the what-if the run was made with', () => {
    const now: Constraint = { ...AT_REVIEWERS, kind: 'tooFew' }
    vi.mocked(constraintOf).mockReturnValue(now)
    const own: Tried = { whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', by: null, totals: tried.totals, constraint: now, before: null, trial: false }
    const other: Tried = { whatIf: 'w2', name: 'Six reviewers', play: 'oneMore', by: null, totals: { ...run.totals, done: run.totals.done * 3 }, constraint: AT_REVIEWERS, before: null, trial: false }
    const text = bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf, for: 'agent', trials: [base, own, other] }).split('\n')
    expect(text[0]).toBe('The bottleneck is still Reviewers: too few at once now.')
    const at = text.indexOf('Tried so far:')
    // Its own row has its numbers; the sentence above is not said again. Another what-if's row says where the bottleneck was in its run.
    expect(text.slice(at + 1, at + 3)).toEqual([`- Open when work is waiting: ${tried.totals.done} done, was ${run.totals.done}.`, `- Six reviewers: ${run.totals.done * 3} done, was ${run.totals.done}. The bottleneck is still Reviewers.`])
    expect(text.filter((line) => line.includes('too few at once now'))).toHaveLength(1)
    // Alone beside "No what-if", it stands on the heading's line.
    const alone = bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf, for: 'agent', trials: [base, own] }).split('\n')
    expect(alone).toContain(`Tried so far: Open when work is waiting: ${tried.totals.done} done, was ${run.totals.done}.`)
    // A run made with no what-if says of every row where the bottleneck was in it.
    vi.mocked(constraintOf).mockReturnValue(AT_REVIEWERS)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', trials: [base, own] }).split('\n')).toContain(`Tried so far: Open when work is waiting: ${tried.totals.done} done, was ${run.totals.done}. The bottleneck is still Reviewers: too few at once now.`)
  })

  it('says the card’s sentence where the run with no what-if is not handed in', () => {
    const text = bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf, for: 'agent' }).split('\n')
    expect(text[0]).toBe('The bottleneck: Reviewers. Its hours first: 72% of the waiting for it fell outside them.')
    // And this run is not taken for the run with no what-if: nothing is compared with it, and the trials, which are
    // of the scenario's own ground, have shown nothing of the bottleneck of a run made with a what-if.
    expect(vi.mocked(shownBy)).not.toHaveBeenCalled()
    expect(vi.mocked(sayConstraint).mock.calls.at(-1)?.[3]).toEqual({})
    expect(text[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
  })

  it('says how sure of the ground the trials were made on: the run with no what-if', () => {
    // The rows are all set beside "No what-if", where the kind was its hours; with the what-if it is too few at once.
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, kind: 'tooFew' })
    const own: Tried = { whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', by: null, totals: tried.totals, constraint: { ...AT_REVIEWERS, kind: 'tooFew' }, before: null, trial: false, at: 'reviewers' }
    const here: Tried = { whatIf: null, name: 'Trial: Reviewers 3 at once', play: null, by: null, totals: { ...run.totals, done: run.totals.done + 41 }, constraint: AT_REVIEWERS, before: null, trial: true, at: 'reviewers' }
    const text = bottleneckText(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf, for: 'agent', trials: [base, own, here] }).split('\n')
    expect(text[0]).toBe('The bottleneck is still Reviewers: too few at once now.')
    // Not "Tried: one more at once here gets … done", which would be said of this run's kind: the trial was made as drawn.
    expect(text[1]).toBe(`Tried: works all hours gets ${tried.totals.done} done, one more at once here ${run.totals.done + 41}, was ${run.totals.done}. The hours first. A second line: Coding agents, 188 in line at the end.`)
    // Where the bottleneck is another shape now, nothing was tried of it on this ground: the trial there was made as drawn.
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, at: 'agents', kind: 'tooFew', second: 'reviewers' })
    const there: Tried = { ...here, name: 'Trial: Coding agents 7 at once', at: 'agents' }
    const moved = bottleneckText(tried, graph, triedReader, { ...verdict(tried, graph, triedReader), at: 'merge' }, { doc, scenario: withWhatIf, for: 'agent', trials: [base, own, there] }).split('\n')
    expect(moved[0]).toBe('The bottleneck moved to Coding agents, was Reviewers.')
    expect(moved[1]).toBe('Not tried yet. A second line: Reviewers, 403 in line at the end.')
  })

  it('leaves "The bottleneck moved to …" out where the verdict has just named that shape: its own sentence names it once (T6.1)', () => {
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, at: 'agents', kind: 'tooFew', second: 'reviewers' })
    vi.mocked(sayConstraint).mockReturnValue('The bottleneck is Coding agents: too few at once. It is busy 99% of the time and its line still grows.')
    const own: Tried = { whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', by: null, totals: tried.totals, constraint: { ...AT_REVIEWERS, at: 'agents', kind: 'tooFew', second: 'reviewers' }, before: null, trial: false }
    const named = { ...verdict(tried, graph, triedReader), at: 'agents' }
    const text = bottleneckText(tried, graph, triedReader, named, { doc, scenario: withWhatIf, for: 'agent', trials: [base, own] }).split('\n')
    expect(text[0]).toBe('The bottleneck: Coding agents, too few at once. It is busy 99% of the time and its line still grows.')
    expect(text[1]).toBe('Not tried yet. A second line: Reviewers, 403 in line at the end.')
    // Where it moved from is said once, on the row of the what-if.
    expect(text).toContain(`Tried so far: Open when work is waiting: ${tried.totals.done} done, was ${run.totals.done}. The bottleneck moved to Coding agents, was Reviewers.`)
    expect(text.filter((line) => line.includes('The bottleneck moved to'))).toHaveLength(1)
    // A verdict about another shape, or none: the sentence stands, as before.
    const other = bottleneckText(tried, graph, triedReader, { ...named, at: 'merge' }, { doc, scenario: withWhatIf, for: 'agent', trials: [base, own] }).split('\n')
    expect(other[0]).toBe('The bottleneck moved to Coding agents, was Reviewers.')
  })

  it('hands the two counts of a line that moved on to the exported file too', () => {
    const elsewhere: Tried = { ...base, totals: { ...tried.totals, bottleneck: tried.totals.bottleneck === 'agents' ? 'reviewers' : 'agents' } }
    const name = graph.stations.get(tried.totals.bottleneck ?? '')?.label
    const same = nothingMoreWords(tried.totals.done, tried.totals.done)
    const asked = { doc, scenario: withWhatIf, trials: [elsewhere] }
    expect(bottleneckDocument(tried, graph, triedReader, verdict(tried, graph, triedReader), { ...asked, lines: { now: 546, was: 185 } }).split('\n')).toContain(`${same} The line moved to ${name}: 546 in line, was 185.`)
    expect(bottleneckDocument(tried, graph, triedReader, verdict(tried, graph, triedReader), asked).split('\n')).toContain(`${same} The line moved to ${name}.`)
  })

  it('says one count once: the second line loses its count where the first line has just said it', () => {
    // Less gets done and the line moved to the second line's shape; the caller hands in the two counts.
    const less: Tried = { ...base, totals: { ...tried.totals, done: tried.totals.done * 2, bottleneck: 'reviewers' } }
    vi.mocked(constraintOf).mockReturnValue(AT_REVIEWERS)
    const moved = { ...tried, totals: { ...tried.totals, bottleneck: 'agents' } }
    const asked = { doc, scenario: withWhatIf, for: 'agent', trials: [less] } as const
    const withCounts = bottleneckText(moved, graph, triedReader, verdict(tried, graph, triedReader), { ...asked, lines: { now: 546, was: 185 } }).split('\n')
    expect(withCounts[0]).toBe(`Less gets done: ${tried.totals.done}, was ${tried.totals.done * 2}. The line moved to Coding agents: 546 in line, was 185.`)
    expect(withCounts[1]).toBe('Not tried yet. A second line: Coding agents.')
    // Without the counts in the first line the second line says its own.
    const without = bottleneckText(moved, graph, triedReader, verdict(tried, graph, triedReader), asked).split('\n')
    expect(without[0]).toBe(`Less gets done: ${tried.totals.done}, was ${tried.totals.done * 2}. The line moved to Coding agents.`)
    expect(without[1]).toBe('Not tried yet. A second line: Coding agents, 188 in line at the end.')
  })
})

describe('the things to try in the text (T8.1, with "plays")', () => {
  const allHours = play('allHours', 2, 'Open when work is waiting')
  const catchBefore = play('catchBefore', 2, 'Catch flawed work before it')
  const letGo = play('letGo', 2, 'Free its place while it waits')
  const coverHours = play('coverHours', 2, 'Cover the closed hours')
  const gauge = play('gauge', 3, 'Read its line as a gauge')
  const modelLimit = play('modelLimit', 4, 'A higher limit at the model')
  const wayOn = play('wayOn', 4, 'A way on for failed work')
  const worksAllHours = expandPreset('Works all hours', graph, 'Reviewers', { scenario: busy, whatIf: null })
  const catches: ScenarioChange = { target: { node: 'reviewers' }, set: { catches: 0.4 } }
  const parks: ScenarioChange = { target: { edge: 'b' }, set: { parks: true } }
  const check = { measure: 'longestWait', at: { node: 'reviewers' }, is: 'under', value: 86_400 } as const
  const rows = [
    fits(gauge, { why: 'The line in front of Reviewers says whether the rest does too little or too much.', watch: 'An expectation is asked at the end of a run only.', makes: 'expectation', button: 'Expect it', check }),
    fits(allHours, {
      why: 'Its hours first: 72% of the waiting for Reviewers fell outside them. This is what the closed hours cost, not a plan for a person.',
      watch: 'People’s time and what it costs. Work that agents do at night fills the morning’s line.',
      button: 'Try: works all hours',
      changes: worksAllHours,
    }),
    fits(catchBefore, { why: '20% of what Reviewers finish is sent back.', watch: 'Reviewers must not let more escape.', button: 'Try: catches twice as much', changes: [catches] }),
    unfit(letGo, 'Nothing here asks a person and keeps its place.'),
    fits(coverHours, { why: 'An on-call person who works all hours covers them.', watch: 'The line each morning: about a day of its work, not a week.', makes: 'idea', button: PUT_IN_THE_CHAT, ask: 'Draw an on-call reviewer beside Reviewers who works all hours, and try it' }),
    unfit(modelLimit, 'Reviewers is no model.'),
    fits(wayOn, { why: 'Failed work has no way on.', makes: 'fix', button: 'Draw it: a way on for failed work', fix: { code: 'noWayOn', at: { node: 'reviewers' } } }),
  ]

  it('lists what fits under each of the five, in their order, with its why, its watch and what it makes; then what does not fit', () => {
    vi.mocked(playsFor).mockReturnValue(rows)
    expect(worksAllHours).toHaveLength(1)
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true }).split('\n')
    expect(text.slice(3, -1)).toEqual([
      '2 of 5, get the most out of it:',
      '- Open when work is waiting. Its hours first: 72% of the waiting for Reviewers fell outside them. This is what the closed hours cost, not a plan for a person.',
      '  Watch: people’s time and what it costs. Work that agents do at night fills the morning’s line.',
      `  ${describeChange(worksAllHours[0], graph)} · {"preset":"Works all hours","at":"Reviewers","play":"allHours"}`,
      '- Catch flawed work before it. 20% of what Reviewers finish is sent back.',
      '  Watch: Reviewers must not let more escape.',
      `  ${describeChange(catches, graph)} · {"shape":"Reviewers","set":{"catches":0.4},"play":"catchBefore","name":"Catch flawed work before it"}`,
      '- Cover the closed hours (idea). An on-call person who works all hours covers them.',
      '  Watch: the line each morning: about a day of its work, not a week.',
      '  Ask: Draw an on-call reviewer beside Reviewers who works all hours, and try it',
      '3 of 5, make everything else keep its pace:',
      '- Read its line as a gauge (an expectation). The line in front of Reviewers says whether the rest does too little or too much.',
      '  Watch: an expectation is asked at the end of a run only.',
      `  Expect it: ${sayExpectation(check, graph)}`,
      '4 of 5, add to it:',
      '- A way on for failed work (a fix of the drawing). Failed work has no way on.',
      '  Draw it: a way on for failed work',
      'Does not fit: Free its place while it waits (nothing here asks a person and keeps its place). A higher limit at the model (Reviewers is no model).',
    ])
    expect(describeChange(worksAllHours[0], graph)).toBe('Reviewers: works all hours (drawn: office hours)')
  })

  it('gives a person the same sentences and no line of JSON', () => {
    vi.mocked(playsFor).mockReturnValue(rows)
    const forAgent = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true }).split('\n')
    const forPerson = bottleneckText(run, graph, reader, said, { ...ask, for: 'person', plays: true }).split('\n')
    expect(forPerson).toHaveLength(forAgent.length)
    expect(forPerson.join('\n')).not.toMatch(/[{}]/)
    expect(forPerson[6]).toBe('  Reviewers: works all hours (drawn: office hours)')
    expect(forPerson[9]).toBe(`  ${describeChange(catches, graph)}`)
    // Every other line but the worst moment's is the agent's, to the letter.
    const differ = forAgent.map((line, index) => (line === forPerson[index] ? -1 : index)).filter((index) => index >= 0)
    expect(differ).toEqual([2, 6, 9])
  })

  it('writes a change on a call out, since "at" names a shape, and several changes as the what-if whole', () => {
    vi.mocked(playsFor).mockReturnValue([
      fits(letGo, { why: 'Coding agents keeps its place while it asks Reviewers.', watch: 'When the answer comes the work needs a place again.', changes: [parks] }),
      fits(catchBefore, { why: 'Two at once.', watch: 'Escaped must not rise.', changes: [catches, parks] }),
    ])
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true }).split('\n')
    expect(text[6].endsWith(' · {"connector":"b","set":{"parks":true},"play":"letGo","name":"Free its place while it waits"}')).toBe(true)
    expect(text[9].endsWith(' · {"name":"Catch flawed work before it","play":"catchBefore","changes":[{"shape":"Reviewers","set":{"catches":0.4}},{"connector":"b","set":{"parks":true}}]}')).toBe(true)
  })

  it('says the question a what-if leaves after it: "then an idea"', () => {
    const faster = expandPreset('Twice as fast', graph, 'Reviewers', { scenario: busy, whatIf: null })
    vi.mocked(playsFor).mockReturnValue([fits(play('shorter', 2, 'Shorter visits there'), { why: 'Half the time at Reviewers is twice what it can take.', watch: 'Reading faster catches less.', changes: faster, ask: 'What would halve a visit at Reviewers?' })])
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true }).split('\n')
    expect(text.slice(4, 8)).toEqual([
      '- Shorter visits there. Half the time at Reviewers is twice what it can take.',
      '  Watch: reading faster catches less.',
      `  ${describeChange(faster[0], graph)} · {"preset":"Twice as fast","at":"Reviewers","play":"shorter"}`,
      '  Then ask: What would halve a visit at Reviewers?',
    ])
  })

  it('names a ready-made change only where the server would write out exactly the same changes from it', () => {
    // One more than "One more person" makes: no ready-made change does it, so it is written out.
    const three: ScenarioChange = { target: { node: 'reviewers' }, set: { workers: 4 } }
    const oneMore = expandPreset('One more person', graph, 'Reviewers', { scenario: busy, whatIf: null })
    vi.mocked(playsFor).mockReturnValue([fits(play('oneMore', 4, 'One more at once'), { changes: oneMore }), fits(play('buyTime', 4, 'Buy time with money'), { changes: [three] })])
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true }).split('\n')
    expect(text[5].endsWith(' · {"preset":"One more person","at":"Reviewers","play":"oneMore"}')).toBe(true)
    expect(text[7].endsWith(' · {"shape":"Reviewers","set":{"workers":4},"play":"buyTime","name":"Buy time with money"}')).toBe(true)
  })

  it('asks the playbook with this run, its verdict, its bottleneck, its findings and what was tried; nothing of the view’s store', () => {
    bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', plays: true })
    const context = vi.mocked(playsFor).mock.calls[0][0]
    expect(context).toMatchObject({ run, graph, reader, doc, scenario: busy, whatIf: null, verdict: said, constraint: AT_REVIEWERS, kept: [], adopted: null })
    expect(context.findings).toEqual(findingsOf(run, graph, reader, { constraint: AT_REVIEWERS }))
    expect(context.tried.map((row) => row.name)).toEqual(['No what-if'])
    // Not asked for, the playbook is not read.
    vi.mocked(playsFor).mockClear()
    bottleneckText(run, graph, reader, said, { ...ask, for: 'agent' })
    expect(vi.mocked(playsFor)).not.toHaveBeenCalled()
  })
})

describe('what waits at a moment, in the text (T8.1, with "at")', () => {
  const WAITING = 'Waiting at Mon 21:00 (43,200 s in):\n- Reviewers holds up 403: closed until Tue 09:00.'

  it('is the hovers’ writer’s own lines for that moment, before what this cannot say', () => {
    vi.mocked(waitingText).mockReturnValue(WAITING)
    const text = bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', at: 7200 }).split('\n')
    expect(text.slice(3)).toEqual(['Waiting at Mon 21:00 (43,200 s in):', '- Reviewers holds up 403: closed until Tue 09:00.', `Cannot say: ${CANNOT.join(' ')}`])
    expect(vi.mocked(waitingAt).mock.calls.at(-1)?.[3]).toBe(7200)
    expect(vi.mocked(waitingText).mock.calls.at(-1)?.[2]).toEqual({ for: 'agent' })
  })

  it('is asked at the worst moment with "worst", and for a person as a person reads it', () => {
    vi.mocked(waitingText).mockReturnValue(WAITING)
    bottleneckText(run, graph, reader, said, { ...ask, for: 'person', at: 'worst' })
    expect(vi.mocked(waitingAt).mock.calls.at(-1)?.[3]).toBe(12 * HOUR)
    expect(vi.mocked(waitingText).mock.calls.at(-1)?.[2]).toEqual({ for: 'person' })
  })

  it('stands alone where nothing is said of a bottleneck, and is not asked for "worst" where no shape is named', () => {
    vi.mocked(sayConstraint).mockReturnValue('')
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'unknown', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    vi.mocked(waitingText).mockReturnValue(WAITING)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', at: 7200 })).toBe(`${WAITING}\nCannot say: ${CANNOT.join(' ')}`)
    expect(bottleneckText(run, graph, reader, said, { ...ask, for: 'agent', at: 'worst' })).toBe('')
  })
})

describe('the lead alone', () => {
  it('says what one piece of work shows and what held it, never a bottleneck', () => {
    const lead = simulate(graph, busy, { part: 'lead' })
    const leadReader = readRun(lead, graph)
    expect(lead.part).toBe('lead')
    const held = [inLine('reviewers', 1), inLine('agents', 1)]
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'lead', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    vi.mocked(sayConstraint).mockReturnValue('One piece of work shows what holds it, not what holds the factory back.')
    vi.mocked(heldLongest).mockReturnValue(held)
    vi.mocked(sayHeld).mockImplementation((wait) => `Held at ${wait.at} in line: 1 day.`)
    const text = bottleneckText(lead, graph, leadReader, verdict(lead, graph, leadReader), { ...ask, for: 'person', plays: true })
    expect(text).toBe(['One piece of work shows what holds it, not what holds the factory back.', 'Held at reviewers in line: 1 day.', 'Held at agents in line: 1 day.', `Cannot say: ${CANNOT.join(' ')}`].join('\n'))
    expect(vi.mocked(heldLongest).mock.calls[0].slice(3)).toEqual([leadReader.cases().find((one) => one.lead)?.case, 3])
    expect(vi.mocked(playsFor)).not.toHaveBeenCalled()
  })

  it('says the strip’s own sentence where nothing held the one piece of work', () => {
    const lead = simulate(graph, busy, { part: 'lead' })
    const leadReader = readRun(lead, graph)
    const ONE_PIECE = 'One piece of work shows what holds it, not what holds the factory back.'
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'lead', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    vi.mocked(sayConstraint).mockReturnValue(ONE_PIECE)
    // The one reader names no wait worth telling: the sentence is the strip's, from the words' one writer.
    vi.mocked(heldLongest).mockReturnValue([])
    expect(NOTHING_HELD).toBe('Nothing held this piece of work up.')
    expect(bottleneckText(lead, graph, leadReader, verdict(lead, graph, leadReader), { ...ask, for: 'person', plays: true })).toBe([ONE_PIECE, NOTHING_HELD, `Cannot say: ${CANNOT.join(' ')}`].join('\n'))
    expect(bottleneckDocument(lead, graph, leadReader, verdict(lead, graph, leadReader), ask).split('\n\n')).toContain([ONE_PIECE, NOTHING_HELD].join('\n'))
    // Never beside a wait that is told, and never alone: where nothing is said of the run, nothing is said of what held it.
    vi.mocked(heldLongest).mockReturnValue([inLine('reviewers', 1)])
    vi.mocked(sayHeld).mockReturnValue('Held at Reviewers in line: 1 day.')
    expect(bottleneckText(lead, graph, leadReader, verdict(lead, graph, leadReader), { ...ask, for: 'person' })).not.toContain(NOTHING_HELD)
    vi.mocked(heldLongest).mockReturnValue([])
    vi.mocked(sayConstraint).mockReturnValue('')
    expect(bottleneckText(lead, graph, leadReader, verdict(lead, graph, leadReader), { ...ask, for: 'person' })).toBe('')
  })
})

describe('the export "The bottleneck" (T8.2, `bottleneckDocument`)', () => {
  it('is the scenario and its load, the verdict, the block for a person with the things to try, what is worth a look, what this cannot say, and that it is simulated', () => {
    vi.mocked(playsFor).mockReturnValue([unfit(play('letGo', 2, 'Free its place while it waits'), 'Nothing here asks a person and keeps its place.')])
    // The second line is said once: the block has named it, so its finding is not listed (T6.2).
    const findings = findingsOf(run, graph, reader, { constraint: AT_REVIEWERS }).filter((finding) => finding.code !== 'secondLine')
    expect(findings.length).toBeGreaterThan(0)
    expect(bottleneckDocument(run, graph, reader, said, ask)).toBe(
      [
        'Scenario: A busy day, a stream for 1 day\nNo what-if',
        verdictText(said),
        [
          'The bottleneck: Reviewers. Its hours first: 72% of the waiting for it fell outside them.',
          'Not tried yet. A second line: Coding agents, 188 in line at the end.',
          'Worst moment: Mon 21:00: 403 in line at Reviewers.',
          'Does not fit: Free its place while it waits (nothing here asks a person and keeps its place).',
        ].join('\n'),
        ['Worth a look:', ...findings.map((finding) => `- ${finding.say}`)].join('\n'),
        'What these numbers cannot tell you:\n- One run. Different chances change this: run it again.\n- Work has no price here.',
        'Simulated in Superglass, run 1.',
      ].join('\n\n'),
    )
    // The playbook is always asked for the export, and what was tried is handed on.
    expect(vi.mocked(playsFor)).toHaveBeenCalledTimes(1)
  })

  it('lists every finding where the block names no second line', () => {
    const alone: Constraint = { ...AT_REVIEWERS, second: null }
    vi.mocked(constraintOf).mockReturnValue(alone)
    const findings = findingsOf(run, graph, reader, { constraint: alone })
    const text = bottleneckDocument(run, graph, reader, said, ask)
    expect(text).not.toContain('A second line: ')
    expect(text.split('\n\n')).toContain(['Worth a look:', ...findings.map((finding) => `- ${finding.say}`)].join('\n'))
  })

  it('is text for a person: no seconds and no JSON, whatever was tried', () => {
    vi.mocked(waitingText).mockReturnValue('Waiting at Mon 21:00 (43,200 s in):')
    const text = bottleneckDocument(run, graph, reader, said, { ...ask, trials: [{ whatIf: 'w1', name: 'Six reviewers', play: 'oneMore', by: null, totals: { ...run.totals, done: 300 }, constraint: AT_REVIEWERS, before: null, trial: false }] })
    expect(text).not.toMatch(/ s in\)|[{}]/)
    expect(text).toContain(`Tried so far: Six reviewers: 300 done, was ${run.totals.done}. The bottleneck is still Reviewers.`)
    expect(text).not.toContain('Cannot say:')
  })

  it('names the what-if a run was made with and what it changes, and says "its lead alone" of a lead', () => {
    const withWhatIf = { ...busy, whatIfs: [{ id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: expandPreset('Works all hours', graph, 'Reviewers', { scenario: busy, whatIf: null }) }] }
    const tried = simulate(graph, withWhatIf, { whatIf: 'w1' })
    const triedReader = readRun(tried, graph)
    const text = bottleneckDocument(tried, graph, triedReader, verdict(tried, graph, triedReader), { doc, scenario: withWhatIf })
    expect(text.split('\n\n')[0]).toBe('Scenario: A busy day, a stream for 1 day\nWhat if: Open when work is waiting\n- Reviewers: works all hours (drawn: office hours)')

    const lead = simulate(graph, busy, { part: 'lead' })
    const leadReader = readRun(lead, graph)
    expect(bottleneckDocument(lead, graph, leadReader, verdict(lead, graph, leadReader), ask).split('\n\n')[0]).toBe('Scenario: A busy day, its lead alone\nNo what-if')
  })

  it('still says the scenario, the verdict and that it is simulated where nothing is said of a bottleneck', () => {
    vi.mocked(sayConstraint).mockReturnValue('')
    vi.mocked(cannotSay).mockReturnValue([])
    vi.mocked(constraintOf).mockReturnValue({ ...AT_REVIEWERS, none: 'unknown', at: null, kind: null, limits: 'leadTime', second: null, room: [] })
    const blocks = bottleneckDocument(run, graph, reader, said, ask).split('\n\n')
    expect(blocks[0]).toBe('Scenario: A busy day, a stream for 1 day\nNo what-if')
    expect(blocks[1]).toBe(verdictText(said))
    expect(blocks.at(-1)).toBe('Simulated in Superglass, run 1.')
    expect(blocks.some((block) => block.startsWith('The bottleneck'))).toBe(false)
  })
})
