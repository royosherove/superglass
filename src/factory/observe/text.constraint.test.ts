import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory, readRun, simulate } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import { findingsOf } from '../findings'
import type { RunFinding } from '../findings'
import type { Constraint } from '../waits'
import { traceText } from './text'

/*
 * The trace as text, and the bottleneck (ai-factory-toc.md, T6.2): handed the bottleneck
 * of its record, the text hands it to the one call that makes the shared findings, so the five about the
 * bottleneck follow the eight under "Worth a look" in the same words as in Observe's tab. On a record the
 * product's engine makes; the shared findings answer as they are, and are wrapped only to see how they are asked.
 */

vi.mock('../findings', async (original) => {
  const actual = await original<typeof import('../findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})

/** Tickets every five minutes for four hours; six coding agents; one reviewer who takes half an hour: a line grows in front of the reviewer. */
function record() {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
      { id: 'coder', label: 'Coding agents', role: 'work', by: 'agent', workers: 6, takes: 600 },
      { id: 'reviewer', label: 'Reviewers', role: 'work', by: 'person', workers: 1, takes: 1800, hours: 'always' },
    ],
    [
      { id: 'to-code', from: 'tickets', to: 'coder' },
      { id: 'to-review', from: 'coder', to: 'reviewer' },
    ],
  )
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
  return { run, graph, reader: readRun(run, graph) }
}

/** A bottleneck as the rule names one, written out: Reviewers, too few at once. */
const AT_REVIEWERS: Constraint = {
  none: null,
  at: 'reviewer',
  seenAt: null,
  kind: 'tooFew',
  rule: false,
  limits: 'done',
  share: 0.8,
  closedShare: 0,
  also: null,
  second: 'coder',
  room: [],
  moment: 4 * HOUR,
  usual: false,
}

const asked = () => vi.mocked(findingsOf).mock.calls
/** The sentences under "Worth a look", in order. */
function worthALook(text: string): string[] {
  const block = text.split('\n\n').find((part) => part.startsWith('Worth a look\n'))
  return block ? block.split('\n').slice(1).map((line) => line.replace(/^- /, '')) : []
}

beforeEach(() => {
  vi.mocked(findingsOf).mockClear()
})

describe('traceText and the bottleneck', () => {
  it('asks the shared findings exactly as it always did while no bottleneck is handed in, and the text is the same', () => {
    const { run, graph, reader } = record()
    expect(run.totals.started).toBeGreaterThan(10)
    const plain = traceText(run, graph, reader, null)
    expect(asked()).toEqual([[run, graph, reader]])
    expect(traceText(run, graph, reader, null, {})).toBe(plain)
    expect(traceText(run, graph, reader, null, { constraint: null })).toBe(plain)
    expect(asked().every((call) => call.length === 3)).toBe(true)
    const first = reader.cases()[0].case
    vi.mocked(findingsOf).mockClear()
    const one = traceText(run, graph, reader, first)
    expect(asked()).toEqual([[run, graph, reader, { caseId: first }]])
    expect(traceText(run, graph, reader, first, { constraint: null })).toBe(one)
  })

  it('hands the bottleneck to that one call: for all work, and beside the piece of work a trace is of', () => {
    const { run, graph, reader } = record()
    traceText(run, graph, reader, null, { constraint: AT_REVIEWERS })
    expect(asked()).toEqual([[run, graph, reader, { constraint: AT_REVIEWERS }]])
    expect(asked()[0][3]?.constraint).toBe(AT_REVIEWERS)
    const first = reader.cases()[0].case
    vi.mocked(findingsOf).mockClear()
    traceText(run, graph, reader, first, { constraint: AT_REVIEWERS })
    expect(asked()).toEqual([[run, graph, reader, { caseId: first, constraint: AT_REVIEWERS }]])
  })

  it('says under "Worth a look" what that call answers, in its order: the five after the eight, in the words the tab has', () => {
    const { run, graph, reader } = record()
    const eight = findingsOf(run, graph, reader)
    const five: RunFinding[] = [
      { id: 'secondLine:coder', code: 'secondLine', level: 'hint', say: 'A second line grows at Coding agents: 3 in line at the end.', at: 'coder', play: 'startLess' },
      { id: 'hourWorth', code: 'hourWorth', level: 'hint', say: 'The factory got 2 tasks done for each hour Reviewers was open.', at: 'reviewer', play: 'oneMore' },
    ]
    vi.mocked(findingsOf).mockImplementationOnce(() => [...eight, ...five])
    const text = traceText(run, graph, reader, null, { constraint: AT_REVIEWERS })
    expect(worthALook(text)).toEqual([...eight, ...five].map((finding) => finding.say))
    // Nothing else of the text moves: the run's sentence before it, the list of all work after it.
    const plain = traceText(run, graph, reader, null)
    const parts = (words: string) => words.split('\n\n').filter((part) => !part.startsWith('Worth a look\n'))
    expect(parts(text)).toEqual(parts(plain))
  })

  it('with the rules as they stand in the tree, says every sentence the one call makes with the bottleneck, and no other', () => {
    const { run, graph, reader } = record()
    const made = findingsOf(run, graph, reader, { constraint: AT_REVIEWERS })
    const text = traceText(run, graph, reader, null, { constraint: AT_REVIEWERS })
    expect(worthALook(text)).toEqual(made.map((finding) => finding.say.replace(/\s+/g, ' ').trim()))
  })
})
