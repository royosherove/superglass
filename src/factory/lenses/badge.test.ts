import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID, Seconds } from '../../model/types'
import { loadSample } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { FactoryGraph, RunReader, Station } from '../engine'
import { batchWithInbox } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { formatSpan } from '../words'
import { LENSES, lensBadge, lensBadgeOn, readLens } from './index'

/**
 * What a lens prints at a shape with a run (docs/design/ai-factory-spec.md, 2.7 and 6.1), against the record of
 * the same run counted here by hand: on the engine's fixture "a batch with a call into an inbox", on a small
 * factory with stores, and on a run of the reference.
 *
 * THE FIGURES. Every line with a number in it is held twice: against the record of the same run, counted here
 * (which is what makes the number right), and as the words themselves ("48 asks, answered in 1 day"), pinned in
 * the second pass of 14.2 from the engine as it stood then (ENGINE_VERSION 2). A pinned line that moves says
 * that a run comes to something else than it did: read the record before writing the new line down.
 */

function drawn(shapes: ReadonlyArray<ShapeSpec & { concept?: string }>, connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): { doc: ArchDocument; graph: FactoryGraph } {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...shape }) => shape),
    connectors,
    inner,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return { doc, graph: readFactory(doc) }
}

const at = (graph: FactoryGraph, id: string): Station => {
  const station = graph.stations.get(id)
  if (!station) throw new Error(`no shape ${id}`)
  return station
}

/** How many times something set out along a connector by a moment: an answer on its way back is not counted. */
function setOut(run: FactoryRun, link: ID, until: Seconds): number {
  return run.spans.filter((span) => span.kind === 'move' && span.at === link && !span.back && span.start <= until).length
}

/** The typical time from an ask along these connectors to the end of a person's work on it, over those answered by a moment. */
function answers(run: FactoryRun, links: readonly ID[], until: Seconds): { asked: number; took: number[] } {
  const took: number[] = []
  let asked = 0
  for (const ask of run.spans) {
    if (ask.kind !== 'move' || ask.back || !links.includes(ask.at) || ask.start > until) continue
    asked++
    const own = run.spans.filter((span) => span.item === ask.item && span.via === undefined)
    const answer = own.slice(own.indexOf(ask) + 1).find((span) => span.kind === 'work' && span.by === 'person')
    // A visit still under way when the record stops ends where the record does: it is no answer.
    if (answer && answer.outcome !== undefined && answer.end <= until) took.push(answer.end - ask.start)
  }
  took.sort((a, b) => a - b)
  return { asked, took }
}

function median(sorted: readonly number[]): number {
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function askedWords(run: FactoryRun, links: readonly ID[], until: Seconds): string | null {
  const { asked, took } = answers(run, links, until)
  if (asked === 0) return null
  const head = `${asked.toLocaleString('en-US')} ${asked === 1 ? 'ask' : 'asks'}`
  return took.length === 0 ? `${head}, ${asked === 1 ? 'not answered yet' : 'none answered yet'}` : `${head}, answered in ${formatSpan(median(took))}`
}

/* ------------------------------------------- a batch with a call into an inbox */

describe('lensBadge on a run of "a batch with a call into an inbox"', () => {
  const spec = batchWithInbox()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
  const reader = readRun(run, graph)
  readLens('people', doc, graph, reader, '')

  it('says at the inbox how many asks arrived and how long the typical one took, at three moments of the run', () => {
    const texts: Array<string | null> = []
    for (const until of [10 * 60, 5 * HOUR, 30 * HOUR, run.ended]) {
      const badge = lensBadge('people', at(graph, 'inbox'), reader, until)
      expect(badge?.text ?? null, `at ${until}`).toBe(askedWords(run, ['ask'], until))
      if (badge) expect(badge).toEqual({ text: badge.text, tone: 'plain', fill: null })
      texts.push(badge?.text ?? null)
    }
    // Ten minutes in, five hours in, thirty hours in, and when the two days are up.
    expect(texts).toEqual(['2 asks, answered in 5 min', '22 asks, answered in 5.9 min', '99 asks, answered in 17 min', '119 asks, answered in 17 min'])
  })

  it('counts each call once: the picture counts its answer on the way back too', () => {
    const asks = setOut(run, 'ask', run.ended)
    const passed = reader.frameAt({ at: 'time', time: run.ended, glide: 0 }).links.get('ask')?.passed ?? 0
    expect(asks).toBe(119)
    expect(passed).toBeGreaterThan(asks)
    expect(lensBadge('people', at(graph, 'inbox'), reader, run.ended)?.text).toBe('119 asks, answered in 17 min')
  })

  it('says nothing before the first ask, and "not answered yet" while the first waits', () => {
    const first = run.spans.find((span) => span.kind === 'move' && span.at === 'ask' && !span.back)
    expect(first).toBeDefined()
    if (!first) return
    expect(lensBadge('people', at(graph, 'inbox'), reader, first.start - 1)).toBeNull()
    const evening = scenario({ load: 'one', clock: { hour: 20 }, starts: [{ at: { node: 'step' }, when: 0, count: 1 }] })
    const late = simulate(graph, evening)
    const lateReader = readRun(late, graph)
    const asked = late.spans.find((span) => span.kind === 'move' && span.at === 'ask' && !span.back)
    expect(asked).toBeDefined()
    if (asked) expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), lateReader, asked.start + 60)?.text).toBe('1 ask, not answered yet')
    // Asked at eight in the evening, answered when the office opens: the next morning.
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), lateReader, late.ended)?.text).toBe('1 ask, answered in 13 h')
  })

  it('is null with no run, under every other lens, and at every other shape', () => {
    for (const lens of LENSES) {
      expect(lensBadge(lens.id, at(graph, 'inbox'), null, run.ended), lens.id).toBeNull()
      if (lens.id !== 'people') expect(lensBadge(lens.id, at(graph, 'inbox'), reader, run.ended), lens.id).toBeNull()
    }
    for (const id of ['mails', 'filter', 'step', 'reviewer', 'sent']) expect(lensBadge('people', at(graph, id), reader, run.ended), id).toBeNull()
  })
})

/* ------------------------------------------------------------ reads and writes */

describe('lensBadge under "Memory and context"', () => {
  const { doc, graph } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'agent', by: 'agent', workers: 2, takes: 120 },
      { id: 'files', concept: 'folder', by: 'system', takes: 2 },
      { id: 'session', concept: 'agent-session', by: 'system', takes: 0 },
      { id: 'spec', concept: 'spec', by: 'system', takes: 1 },
      { id: 'next', by: 'code', takes: 1 },
      { id: 'console', concept: 'agent-console', role: 'none' },
    ],
    [
      { id: 'in', from: 'src', to: 'agent' },
      { id: 'reads', from: 'agent', to: 'files', role: 'call', carries: 'context', times: 3 },
      { id: 'saves', from: 'agent', to: 'files', role: 'call', carries: 'file' },
      { id: 'records', from: 'agent', to: 'session', role: 'call', carries: 'trace', times: 2 },
      { id: 'toSpec', from: 'agent', to: 'spec' },
      { id: 'fromSpec', from: 'spec', to: 'next' },
      { id: 'inspects', from: 'console', to: 'session', role: 'link' },
    ],
  )
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
  const reader = readRun(run, graph)
  readLens('memory', doc, graph, reader, '')
  const words = (reads: number, writes: number): string | null =>
    [reads > 0 ? `${reads} ${reads === 1 ? 'read' : 'reads'}` : '', writes > 0 ? `${writes} ${writes === 1 ? 'write' : 'writes'}` : ''].filter(Boolean).join(', ') || null

  it('says "3 reads, 1 write" at a store once one piece of work has been through', () => {
    const one = simulate(graph, scenario())
    const badge = lensBadgeOn(graph, 'memory', at(graph, 'files'), readRun(one, graph), one.ended)
    expect(badge).toEqual({ text: '3 reads, 1 write', tone: 'plain', fill: null })
  })

  it('counts what set out along the reading and the writing connectors, at three moments, against the record', () => {
    const moments = [0, 10 * 60, 90 * 60, run.ended]
    for (const until of moments) {
      expect(lensBadge('memory', at(graph, 'files'), reader, until)?.text ?? null, `files at ${until}`).toBe(words(setOut(run, 'reads', until), setOut(run, 'saves', until)))
      expect(lensBadge('memory', at(graph, 'session'), reader, until)?.text ?? null, `session at ${until}`).toBe(words(0, setOut(run, 'records', until)))
      // A store on the line: a piece of work that is handed into it and on is one write (a hand-off into a store
      // writes it), counted when it sets out towards the store and not again when it goes on.
      expect(lensBadge('memory', at(graph, 'spec'), reader, until)?.text ?? null, `spec at ${until}`).toBe(words(0, setOut(run, 'toSpec', until)))
    }
    // The figures of this run: at its start, ten minutes in, an hour and a half in, and when the four hours are up.
    const said = (id: string): Array<string | null> => moments.map((until) => lensBadge('memory', at(graph, id), reader, until)?.text ?? null)
    expect(said('files')).toEqual([null, '6 reads, 2 writes', '30 reads, 10 writes', '75 reads, 25 writes'])
    expect(said('session')).toEqual([null, '4 writes', '20 writes', '50 writes'])
    expect(said('spec')).toEqual([null, '2 writes', '10 writes', '25 writes'])
    // All 25 pieces of work that were handed into the store on the line had gone on from it.
    expect(setOut(run, 'fromSpec', run.ended)).toBe(25)
  })

  it('counts a visit that takes no time, and never a relation', () => {
    // The session takes no time: every stay there begins and ends in the same instant, and is counted all the same.
    expect(run.spans.filter((span) => span.at === 'session').every((span) => span.end === span.start)).toBe(true)
    expect(setOut(run, 'records', run.ended)).toBe(50)
    expect(lensBadge('memory', at(graph, 'session'), reader, run.ended)?.text).toBe('50 writes')
    expect(run.spans.some((span) => span.at === 'inspects')).toBe(false)
  })

  it('is null at a shape that is no store, and under the lens "People" at a store', () => {
    for (const id of ['src', 'agent', 'next', 'console']) expect(lensBadge('memory', at(graph, id), reader, run.ended), id).toBeNull()
    expect(lensBadge('people', at(graph, 'files'), reader, run.ended)).toBeNull()
  })

  it('a store that passes a read on has its reads, and so has the store behind it', () => {
    // What the first check of Observe's looks found said of a store like this one: "not touched in this run".
    const passed = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', by: 'agent', takes: 60 },
        { id: 'index', concept: 'memory-index', by: 'system', takes: 1 },
        { id: 'graph', concept: 'context-graph', by: 'system', takes: 1 },
      ],
      [
        { id: 'in', from: 'src', to: 'agent' },
        { id: 'asks', from: 'agent', to: 'index', role: 'call', carries: 'context', times: 2 },
        { id: 'on', from: 'index', to: 'graph', role: 'call', carries: 'context' },
      ],
    )
    const one = simulate(passed.graph, scenario())
    const record = readRun(one, passed.graph)
    expect(setOut(one, 'asks', one.ended)).toBe(2)
    expect(setOut(one, 'on', one.ended)).toBe(2)
    expect(lensBadgeOn(passed.graph, 'memory', at(passed.graph, 'index'), record, one.ended)?.text).toBe('2 reads')
    expect(lensBadgeOn(passed.graph, 'memory', at(passed.graph, 'graph'), record, one.ended)?.text).toBe('2 reads')
  })
})

/* ------------------------------------------------------ asks are arrivals */

describe('lensBadge under "People": what an ask is', () => {
  const { graph } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'agent', by: 'agent', takes: 60, varies: 0 },
      { id: 'inbox', concept: 'inbox', role: 'wait', by: 'system' },
      { id: 'reviewer', by: 'person', takes: 600, varies: 0, hours: 'always' },
      { id: 'chat', concept: 'conversation', by: 'system', takes: 1 },
    ],
    [
      { id: 'in', from: 'src', to: 'agent' },
      { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval', times: 2 },
      { id: 'serve', from: 'inbox', to: 'reviewer' },
      { id: 'post', from: 'agent', to: 'chat', role: 'call', carries: 'message' },
      { id: 'wonder', from: 'agent', to: 'chat', role: 'call', carries: 'question' },
    ],
  )
  const run = simulate(graph, scenario())
  const reader = readRun(run, graph)

  it('counts every ask that arrives, not the pieces of work: one piece of work that asks twice is two asks', () => {
    // What the first check of Observe's looks found: arrivals were called pieces of work. Here they are asks.
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(setOut(run, 'ask', run.ended)).toBe(2)
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, run.ended)?.text).toBe(askedWords(run, ['ask'], run.ended))
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, run.ended)?.text).toBe('2 asks, answered in 10 min')
  })

  it('at a channel a message is seen and a question is an ask, answered when the call comes back', () => {
    expect(setOut(run, 'post', run.ended)).toBe(1)
    expect(setOut(run, 'wonder', run.ended)).toBe(1)
    // Nobody is drawn behind the conversation: the record has the question as ended once the conversation has had it.
    const asked = run.spans.find((span) => span.kind === 'move' && span.at === 'wonder' && !span.back)
    const question = run.items.find((item) => item.id === asked?.item)
    expect(question).toMatchObject({ call: true, fate: 'done' })
    if (!asked || !question || question.ended === null) return
    expect(question.ended).toBeGreaterThan(asked.start)
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, run.ended)?.text).toBe(`1 ask, answered in ${formatSpan(question.ended - asked.start)}`)
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, run.ended)?.text).toBe('1 ask, answered in 1 s')
    // While the call is out it is not answered yet; before it goes out the conversation says nothing.
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, (asked.start + question.ended) / 2)?.text).toBe('1 ask, not answered yet')
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, asked.start - 1)).toBeNull()
  })

  it('says nothing at the person and at who asks', () => {
    expect(lensBadgeOn(graph, 'people', at(graph, 'reviewer'), reader, run.ended)).toBeNull()
    expect(lensBadgeOn(graph, 'people', at(graph, 'agent'), reader, run.ended)).toBeNull()
  })
})

/* ------------------------------------ what the second check found: one count, one answer */

describe('lensBadge: a question in a conversation nobody is drawn behind (the second check)', () => {
  // The checker's drawing: a user, an agent that asks a question in a conversation, and a pull request.
  const { doc, graph } = drawn(
    [
      { id: 'user', label: 'User', role: 'source', by: 'person', every: 600, varies: 0 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 60, varies: 0 },
      { id: 'chat', label: 'Conversation', concept: 'conversation', by: 'system', takes: 300, varies: 0 },
      { id: 'pr', label: 'Pull request', by: 'system', takes: 1 },
    ],
    [
      { id: 'a', from: 'user', to: 'agent' },
      { id: 'q', from: 'agent', to: 'chat', role: 'call', carries: 'question' },
      { id: 'b', from: 'agent', to: 'pr' },
    ],
  )
  const run = simulate(graph, scenario())
  const reader = readRun(run, graph)
  const asked = run.spans.find((span) => span.kind === 'move' && span.at === 'q' && !span.back)
  const question = run.items.find((item) => item.id === asked?.item)

  it('says of a finished run what its record says: the call came back, so the ask was answered', () => {
    expect(run.stopped).toBe('finished')
    expect(run.items.every((item) => item.fate === 'done')).toBe(true)
    expect(asked).toBeDefined()
    expect(question?.ended).toBe((asked?.start ?? 0) + 300)
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, run.ended)).toEqual({ text: '1 ask, answered in 5 min', tone: 'plain', fill: null })
  })

  it('says so from the moment the call is back, not before', () => {
    if (!asked || !question || question.ended === null) throw new Error('the run has no question')
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, asked.start - 1)).toBeNull()
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, asked.start + 100)?.text).toBe('1 ask, not answered yet')
    expect(lensBadgeOn(graph, 'people', at(graph, 'chat'), reader, question.ended)?.text).toBe('1 ask, answered in 5 min')
  })

  it('the legend of the same lens has the agent as who asks, and does not say that nothing asks', () => {
    const reading = readLens('people', doc, graph, reader, '')
    expect(reading?.groups.map((one) => [one.name, one.nodes])).toEqual([
      ['People', ['user']],
      ['Where they are asked', ['chat']],
      ['Who asks them', ['agent']],
    ])
    expect(reading?.says).toEqual(['People read Conversation.', 'Agent asks a person.'])
  })

  it('an ask that left a person\'s inbox unanswered stays unanswered: only a channel nobody serves answers by coming back', () => {
    // The reviewer is away for the whole run, and the inbox lets an ask go after ten minutes.
    const away = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', by: 'agent', takes: 60, varies: 0 },
        { id: 'inbox', concept: 'inbox', role: 'wait', by: 'system', patience: 600 },
        { id: 'reviewer', by: 'person', takes: 60, hours: 'closed' },
      ],
      [
        { id: 'in', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
      ],
    )
    const left = simulate(away.graph, scenario())
    expect(setOut(left, 'ask', left.ended)).toBe(1)
    expect(left.spans.some((span) => span.kind === 'work' && span.by === 'person')).toBe(false)
    expect(lensBadgeOn(away.graph, 'people', at(away.graph, 'inbox'), readRun(left, away.graph), left.ended)?.text).toBe('1 ask, not answered yet')
  })

  it('a question that ended with no answer in the conversation is not said to be answered', () => {
    // The conversation is closed for the whole run and lets a question go after ten minutes.
    const shut = structuredClone(doc)
    shut.nodes.chat.factory = { ...shut.nodes.chat.factory, hours: 'closed', patience: 600 }
    const closed = readFactory(shut)
    const lost = simulate(closed, scenario())
    const call = lost.items.find((item) => item.call)
    expect(call).toBeDefined()
    expect(call?.fate).not.toBe('open')
    expect(call?.fate).not.toBe('done')
    expect(lensBadgeOn(closed, 'people', at(closed, 'chat'), readRun(lost, closed), lost.ended)?.text).toBe('1 ask, not answered yet')
  })
})

/* ------------------------- what the third check found: work a person did not finish is no answer */

describe('lensBadge under "People": an ask a person did not get to answer (the third check)', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const budget = scenariosOf(doc).find((one) => one.name === 'A budget runs out')
  const inbox = [...graph.stations.values()].find((s) => s.label === 'Inbox')

  it('the reference has the scenario and the inbox', () => {
    expect(budget).toBeDefined()
    expect(inbox).toBeDefined()
  })

  if (!budget || !inbox) return
  const run = simulate(graph, budget, { part: 'load' })
  const reader = readRun(run, graph)
  const links = [...graph.links.values()].filter((link) => link.to === inbox.id && (link.role === 'flow' || link.role === 'call')).map((link) => link.id)
  /** Every ask into the inbox, with how the person's work on it ended; null where no person got to it. */
  const asks = run.spans
    .filter((span) => span.kind === 'move' && !span.back && links.includes(span.at))
    .map((ask) => {
      const own = run.spans.filter((span) => span.item === ask.item && span.via === undefined)
      const work = own.slice(own.indexOf(ask) + 1).find((span) => span.kind === 'work' && span.by === 'person')
      return { asked: ask.start, ended: work?.outcome ?? null, took: work ? work.end - ask.start : Infinity }
    })

  it('the run is the one the checker read: six asks, four approved, one stopped by the budget in the reviewer\'s hands, one never taken', () => {
    expect(asks.map((ask) => ask.ended)).toEqual(['approved', 'approved', 'approved', 'approved', 'overBudget', null])
    // The trace of the same run has these rows at Inbox as four "approved" and two "over budget" (Observe, 11.3).
    expect(asks.filter((ask) => ask.ended === 'approved').map((ask) => formatSpan(ask.took))).toEqual(['7.6 min', '21 min', '45 min', '35 min'])
    // The reviewer had had the fifth for 11 minutes when the message a review posts was refused, the budget being
    // spent: 41 minutes after it was asked.
    expect(formatSpan(asks[4].took)).toBe('41 min')
  })

  it('says the typical time of the four that were answered: the one the budget stopped is asked, not answered', () => {
    const answered = asks.filter((ask) => ask.ended === 'approved').map((ask) => ask.took).sort((a, b) => a - b)
    expect(lensBadgeOn(graph, 'people', inbox, reader, run.ended)?.text).toBe(`6 asks, answered in ${formatSpan(median(answered))}`)
    // The figure of this run. With the fifth counted as answered after 41 minutes it read "answered in 35 min".
    expect(lensBadgeOn(graph, 'people', inbox, reader, run.ended)).toEqual({ text: '6 asks, answered in 28 min', tone: 'plain', fill: null })
    // And from the moment the budget stopped the reviewer on: nothing is answered after it.
    const stopped = asks[4].asked + asks[4].took
    expect(lensBadgeOn(graph, 'people', inbox, reader, stopped + 1)?.text).toBe('6 asks, answered in 28 min')
    expect(lensBadgeOn(graph, 'people', inbox, reader, stopped - 1)?.text).toBe('6 asks, answered in 28 min')
  })

  it('a person whose own call got no answer answered nothing: the ask stays "not answered yet"', () => {
    // The reviewer takes the ask and asks a senior, who is away; the desk lets the question go after five minutes.
    const { graph: small } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', by: 'agent', takes: 60, varies: 0 },
        { id: 'inbox', concept: 'inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', by: 'person', takes: 600, varies: 0, hours: 'always' },
        { id: 'desk', concept: 'inbox', role: 'wait', by: 'system', patience: 300 },
        { id: 'senior', by: 'person', takes: 60, hours: 'closed' },
      ],
      [
        { id: 'in', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'up', from: 'reviewer', to: 'desk', role: 'call', carries: 'question' },
        { id: 'serve2', from: 'desk', to: 'senior' },
      ],
    )
    const left = simulate(small, scenario())
    // The premise, from the record: the reviewer worked on the ask, and that work ended as the call it made did.
    const work = left.spans.filter((span) => span.kind === 'work' && span.by === 'person')
    expect(work.map((span) => [span.at, span.outcome])).toEqual([['reviewer', 'timedOut']])
    expect(setOut(left, 'ask', left.ended)).toBe(1)
    const alone = readRun(left, small)
    expect(lensBadgeOn(small, 'people', at(small, 'inbox'), alone, left.ended)?.text).toBe('1 ask, not answered yet')
    expect(lensBadgeOn(small, 'people', at(small, 'desk'), alone, left.ended)?.text).toBe('1 ask, not answered yet')
  })

  it('a person who lets go while a call is out has answered when the visit is over, not when its first stretch is', () => {
    // The reviewer asks a model in the middle of the review and waits for it with free hands (the call parks the visit).
    const { graph: small } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', by: 'agent', takes: 60, varies: 0 },
        { id: 'inbox', concept: 'inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', by: 'person', takes: 600, varies: 0, hours: 'always' },
        { id: 'model', by: 'system', takes: 300, varies: 0 },
      ],
      [
        { id: 'in', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'think', from: 'reviewer', to: 'model', role: 'call', carries: 'model-call', parks: true },
      ],
    )
    const two = simulate(small, scenario())
    const asked = two.spans.find((span) => span.kind === 'move' && span.at === 'ask' && !span.back)
    const stretches = two.spans.filter((span) => span.kind === 'work' && span.at === 'reviewer' && span.by === 'person')
    // The premise, from the record: one visit in two stretches, and only the last says how it ended.
    expect(stretches.map((span) => span.outcome)).toEqual([undefined, 'done'])
    if (!asked) throw new Error('the run has no ask')
    const first = stretches[0].end - asked.start
    const whole = stretches[1].end - asked.start
    expect(whole).toBe(first + 300 + (stretches[1].end - stretches[1].start))
    const alone = readRun(two, small)
    expect(lensBadgeOn(small, 'people', at(small, 'inbox'), alone, two.ended)?.text).toBe(`1 ask, answered in ${formatSpan(whole)}`)
    expect(lensBadgeOn(small, 'people', at(small, 'inbox'), alone, two.ended)?.text).toBe('1 ask, answered in 15 min')
    // While the model is out, and while the reviewer finishes: asked, not answered.
    expect(lensBadgeOn(small, 'people', at(small, 'inbox'), alone, stretches[0].end + 1)?.text).toBe('1 ask, not answered yet')
    expect(lensBadgeOn(small, 'people', at(small, 'inbox'), alone, stretches[1].end - 1)?.text).toBe('1 ask, not answered yet')
  })
})

describe('lensBadge: a piece of work handed into a store and on is counted once (the second check)', () => {
  /** How many times work that entered the factory at a shape set out from it along a connector: its first hop. */
  function began(run: FactoryRun, link: ID, until: Seconds): number {
    let count = 0
    for (const span of run.spans) {
      if (span.kind !== 'move' || span.back || span.at !== link || span.start > until) continue
      const item = run.items.find((one) => one.id === span.item)
      const earlier = run.spans.some((other) => other.item === span.item && other.kind === 'move' && other.id < span.id)
      if (item && item.parent === null && !earlier) count++
    }
    return count
  }

  it('memories on a line, as "AI software factory" draws them: one write for each piece of work', () => {
    const { graph } = drawn(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'dream', label: 'Dreaming', by: 'agent', takes: 60 },
        { id: 'short', label: 'Short-term memory', concept: 'short-term-memory', by: 'system', takes: 1 },
        { id: 'long', label: 'Long-term memory', concept: 'long-term-memory', by: 'system', takes: 1 },
        { id: 'loop', label: 'Self-learning loop', by: 'agent', takes: 60 },
      ],
      [
        { id: 'a', from: 'src', to: 'dream' },
        { id: 'b', from: 'dream', to: 'short' },
        { id: 'c', from: 'short', to: 'long' },
        { id: 'd', from: 'long', to: 'loop' },
      ],
    )
    const one = simulate(graph, scenario())
    const reader = readRun(one, graph)
    expect([setOut(one, 'b', one.ended), setOut(one, 'c', one.ended), setOut(one, 'd', one.ended)]).toEqual([1, 1, 1])
    // Handed in is written; handed on, it is the same piece of work and no read beside the write.
    expect(lensBadgeOn(graph, 'memory', at(graph, 'short'), reader, one.ended)?.text).toBe('1 write')
    expect(lensBadgeOn(graph, 'memory', at(graph, 'long'), reader, one.ended)?.text).toBe('1 write')
    const day = simulate(graph, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
    const whole = readRun(day, graph)
    const moments = [30 * 60, 2 * HOUR, day.ended]
    for (const until of moments) {
      expect(lensBadgeOn(graph, 'memory', at(graph, 'short'), whole, until)?.text ?? null, `short at ${until}`).toBe(`${setOut(day, 'b', until)} writes`)
      expect(lensBadgeOn(graph, 'memory', at(graph, 'long'), whole, until)?.text ?? null, `long at ${until}`).toBe(`${setOut(day, 'c', until)} writes`)
    }
    // The figures of this run: half an hour in, two hours in, and when the four hours are up.
    for (const id of ['short', 'long']) expect(moments.map((until) => lensBadgeOn(graph, 'memory', at(graph, id), whole, until)?.text ?? null), id).toEqual(['4 writes', '13 writes', '25 writes'])
  })

  it('a memory write that is handed in and on is one write, and no read beside it', () => {
    const { graph } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', by: 'agent', takes: 60 },
        { id: 'memory', concept: 'long-term-memory', by: 'system', takes: 1 },
        { id: 'next', by: 'code', takes: 1 },
      ],
      [
        { id: 'in', from: 'src', to: 'agent' },
        { id: 'writes', from: 'agent', to: 'memory', carries: 'memory' },
        { id: 'on', from: 'memory', to: 'next' },
      ],
    )
    const one = simulate(graph, scenario())
    expect(setOut(one, 'on', one.ended)).toBe(1)
    expect(lensBadgeOn(graph, 'memory', at(graph, 'memory'), readRun(one, graph), one.ended)?.text).toBe('1 write')
  })

  it('work that enters the factory at a store is read as it leaves; a copy made there is the same work', () => {
    // A folder that starts the work (a source), and sends a copy each way.
    const { graph } = drawn(
      [
        { id: 'files', concept: 'folder', role: 'source', by: 'system', every: 600, varies: 0, sends: 'all' },
        { id: 'one', by: 'agent', takes: 60 },
        { id: 'two', by: 'agent', takes: 60 },
      ],
      [
        { id: 'toOne', from: 'files', to: 'one' },
        { id: 'toTwo', from: 'files', to: 'two' },
      ],
    )
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    const reader = readRun(run, graph)
    const left = setOut(run, 'toOne', run.ended) + setOut(run, 'toTwo', run.ended)
    const entered = began(run, 'toOne', run.ended) + began(run, 'toTwo', run.ended)
    // Every piece of work went both ways, as itself and as a copy: twice as many hops as pieces of work.
    expect(entered).toBe(13)
    expect(left).toBe(2 * entered)
    expect(lensBadgeOn(graph, 'memory', at(graph, 'files'), reader, run.ended)?.text).toBe(`${entered} reads`)
    for (const until of [20 * 60, HOUR]) expect(lensBadgeOn(graph, 'memory', at(graph, 'files'), reader, until)?.text ?? null, `at ${until}`).toBe(`${began(run, 'toOne', until) + began(run, 'toTwo', until)} reads`)
    // The figures of this run: twenty minutes in, an hour in, and when the two hours are up.
    expect([20 * 60, HOUR, run.ended].map((until) => lensBadgeOn(graph, 'memory', at(graph, 'files'), reader, until)?.text ?? null)).toEqual(['4 reads', '8 reads', '13 reads'])
  })

  it('on "AI software factory" each store of the main diagram counts each piece of work that came to it once, as a write', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const graph = readFactory(doc)
    const release = scenariosOf(doc).find((one) => one.name === 'A chat message becomes a release')
    expect(release).toBeDefined()
    if (!release) return
    const run = simulate(graph, release, { part: 'load' })
    const reader = readRun(run, graph)
    const called = (label: string): Station => {
      const found = [...graph.stations.values()].find((s) => s.parent === null && s.label.replace(/\s+/g, ' ') === label)
      if (!found) throw new Error(`no shape "${label}" in the main diagram`)
      return found
    }
    const said: Record<string, string | null> = {}
    for (const label of ['Short-term memory', 'Long-term memory', 'RAG DB', 'AWS context']) {
      const store = called(label)
      const into = [...graph.links.values()].filter((link) => link.to === store.id && (link.role === 'flow' || link.role === 'call'))
      const out = [...graph.links.values()].filter((link) => link.from === store.id && link.role === 'flow')
      const arrived = into.reduce((sum, link) => sum + setOut(run, link.id, run.ended), 0)
      const left = out.reduce((sum, link) => sum + setOut(run, link.id, run.ended), 0)
      // Each stands on a line: what came in went on, and nothing entered the factory there.
      expect(arrived, label).toBeGreaterThan(0)
      expect(left, label).toBeGreaterThan(0)
      expect(out.reduce((sum, link) => sum + began(run, link.id, run.ended), 0), label).toBe(0)
      // Every connector into these four is a hand-off: what came in was written there.
      expect(into.every((link) => link.role === 'flow'), label).toBe(true)
      said[label] = lensBadgeOn(graph, 'memory', store, reader, run.ended)?.text ?? null
      expect(said[label], label).toBe(`${arrived} ${arrived === 1 ? 'write' : 'writes'}`)
    }
    // The second check saw "4 reads" at each memory for the 2 pieces of work that went down that line. The
    // figures of this run (the scenario's load, eight hours), with nothing at File context, which no connector touches:
    expect(said).toEqual({ 'Short-term memory': '2 writes', 'Long-term memory': '2 writes', 'RAG DB': '3 writes', 'AWS context': '7 writes' })
    expect(lensBadgeOn(graph, 'memory', called('File context'), reader, run.ended)).toBeNull()
  })
})

/* --------------------------------------------- which graph, and a growing record */

describe('lensBadge: the graph of a shape, and a record that grows', () => {
  const shapes: ShapeSpec[] = [
    { id: 'src', role: 'source', by: 'system', every: 300, varies: 0 },
    { id: 'agent', by: 'agent', workers: 0, takes: 60 },
  ]
  const store = { id: 'files', concept: 'folder', by: 'system' as const, takes: 1 }
  const connectors: ConnectorSpec[] = [
    { id: 'in', from: 'src', to: 'agent' },
    { id: 'reads', from: 'agent', to: 'files', role: 'call', carries: 'context' },
  ]

  it('knows the connectors of a shape from the graph `readLens` read it in, or last read with that run; `lensBadgeOn` is given the graph', () => {
    const { doc, graph } = drawn([...shapes, store], connectors)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: HOUR } }))
    const reader = readRun(run, graph)
    const expected = `${setOut(run, 'reads', run.ended)} reads`
    expect(expected).toBe('13 reads')
    // Neither the graph nor the run has been read by a lens yet.
    expect(lensBadge('memory', at(graph, 'files'), reader, run.ended)).toBeNull()
    expect(lensBadgeOn(graph, 'memory', at(graph, 'files'), reader, run.ended)?.text).toBe(expected)
    readLens('memory', doc, graph, reader, '')
    expect(lensBadge('memory', at(graph, 'files'), reader, run.ended)?.text).toBe(expected)
    // After a drag the document is read again: other objects, the same factory. The run still knows its graph.
    const again = readFactory(structuredClone(doc))
    expect(again.basis).toBe(graph.basis)
    expect(lensBadge('memory', at(again, 'files'), reader, run.ended)?.text).toBe(expected)
    // And a graph a lens has read answers for a run no lens has seen.
    const other = readRun(simulate(graph, scenario()), graph)
    expect(lensBadge('memory', at(graph, 'files'), other, Infinity)?.text).toBe('1 read')
  })

  it('does not answer for a run of one inner diagram alone from the graph of the whole document', () => {
    const { doc } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 300 },
        { id: 'door', by: 'code', inside: 'in' },
      ],
      [{ id: 'in', from: 'src', to: 'door' }],
      {
        in: {
          shapes: [
            { id: 'start', role: 'source', by: 'system', every: 60 },
            { id: 'agent', by: 'agent', takes: 60 },
            { id: 'files', by: 'system', takes: 1 },
          ],
          connectors: [
            { id: 'i1', from: 'start', to: 'agent' },
            { id: 'reads', from: 'agent', to: 'files', role: 'call', carries: 'context' },
          ],
        },
      },
    )
    const inner = doc.diagrams?.in
    expect(inner).toBeDefined()
    if (inner) inner.nodes.files.concept = 'folder'
    const whole = readFactory(doc)
    const alone = readFactory(doc, { root: 'in' })
    expect(whole.stations.has('door/files')).toBe(true)
    expect(alone.stations.has('files')).toBe(true)
    const reader = readRun(simulate(alone, scenario()), alone)
    // As the store asks: the document's graph, the run on the stage, the diagram that is open.
    expect(readLens('memory', doc, whole, reader, 'door')?.groups[0].nodes).toEqual(['files'])
    expect(lensBadge('memory', at(alone, 'files'), reader, Infinity)).toBeNull()
    expect(lensBadgeOn(alone, 'memory', at(alone, 'files'), reader, Infinity)?.text).toBe('1 read')
  })

  it('follows a record while it grows', () => {
    const { doc, graph } = drawn([...shapes, store], connectors)
    const simulation = startSimulation(graph, scenario({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    const reader: RunReader = readRun(simulation.run, graph)
    readLens('memory', doc, graph, reader, '')
    simulation.advance(30 * 60)
    const early = setOut(simulation.run, 'reads', Infinity)
    expect(early).toBe(7)
    expect(lensBadge('memory', at(graph, 'files'), reader, Infinity)?.text).toBe('7 reads')
    simulation.advance(Infinity)
    const whole = setOut(simulation.run, 'reads', Infinity)
    expect(whole).toBe(25)
    expect(lensBadge('memory', at(graph, 'files'), reader, Infinity)?.text).toBe('25 reads')
  })
})

describe('lensBadge while a run is still being worked out, ahead of the playhead', () => {
  const spec = batchWithInbox()
  const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
  const lasts = 2 * DAY
  const stream = scenario({ load: 'stream', clock: { lasts } })
  /** The same run, whole: what every moment of it must say. */
  const whole = simulate(graph, stream)
  /** Ten minutes in, then every half hour of the first day, up to an hour before the record's own end at that time. */
  const moments = [10 * 60, ...Array.from({ length: 46 }, (_, i) => (i + 1) * 0.5 * HOUR)]

  it('says of a moment the record had already reached what the whole record says of it, however much it has grown since', () => {
    const simulation = startSimulation(graph, stream)
    const reader: RunReader = readRun(simulation.run, graph)
    simulation.advance(DAY)
    // The record reaches a day: every moment before that is whole in it.
    for (const until of moments) expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, until)?.text ?? null, `a day in, at ${until}`).toBe(askedWords(whole, ['ask'], until))
    let asked = 0
    const cases = reader.cases.bind(reader)
    reader.cases = () => {
      asked++
      return cases()
    }
    for (const step of [1.25, 1.5, 2]) {
      simulation.advance(step * DAY)
      for (const until of moments) expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, until)?.text ?? null, `${step} days in, at ${until}`).toBe(askedWords(whole, ['ask'], until))
    }
    // None of those moments made the lens read the grown record again.
    expect(asked).toBe(0)
    // A moment the record had not reached when it was read is read anew, and is right.
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, 1.75 * DAY)?.text).toBe(askedWords(whole, ['ask'], 1.75 * DAY))
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, Infinity)?.text).toBe(askedWords(whole, ['ask'], whole.ended))
    expect(asked).toBeGreaterThan(0)
    // The figures of this run: at the end of the first day, whose evening brings no more asks, and when the two days are up.
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, DAY)?.text).toBe('36 asks, answered in 5.3 min')
    expect(lensBadgeOn(graph, 'people', at(graph, 'inbox'), reader, Infinity)?.text).toBe('119 asks, answered in 17 min')
  })

  it('is the same record either way: worked out in steps or at once', () => {
    const simulation = startSimulation(graph, stream)
    simulation.advance(Infinity)
    expect(simulation.run.spans.length).toBe(whole.spans.length)
    expect(whole.spans.filter((span) => span.kind === 'move' && span.at === 'ask' && !span.back).length).toBe(119)
  })
})

/* -------------------------------------------------------------- the reference */

describe('lensBadge on a run of the reference, "Month-end close" under its load', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const monthEnd = scenariosOf(doc).find((one) => one.name === 'Month-end close')
  const called = (label: string): Station => {
    const found = [...graph.stations.values()].find((s) => s.label === label)
    if (!found) throw new Error(`the reference has no shape "${label}"`)
    return found
  }
  const into = (station: Station): ID[] => [...graph.links.values()].filter((link) => link.to === station.id && link.role !== 'link' && link.role !== 'uses').map((link) => link.id)

  it('has the scenario', () => {
    expect(monthEnd).toBeDefined()
  })

  if (!monthEnd) return
  const run = simulate(graph, monthEnd, { part: 'load' })
  const reader = readRun(run, graph)
  readLens('memory', doc, graph, reader, '')
  /** A quarter of the way through the run, half way, and its end. */
  const moments = [run.ended / 4, run.ended / 2, run.ended]

  it('is the run the figures below are of: forty closes, every one finished', () => {
    expect(run.stopped).toBe('finished')
    expect(run.items.filter((item) => item.parent === null && !item.call)).toHaveLength(40)
  })

  it('Client files carries its reads, as many as were made of it', () => {
    const files = called('Client files')
    const reads = into(files).reduce((sum, link) => sum + setOut(run, link, run.ended), 0)
    expect(reads).toBeGreaterThan(0)
    expect(lensBadge('memory', files, reader, run.ended)).toEqual({ text: `${reads.toLocaleString('en-US')} ${reads === 1 ? 'read' : 'reads'}`, tone: 'plain', fill: null })
    expect(lensBadge('memory', files, reader, 0)).toBeNull()
    // The figures of this run (forty closes): a quarter of the way, half way, and at its end.
    expect(moments.map((until) => lensBadge('memory', files, reader, until)?.text ?? null)).toEqual(['12 reads', '32 reads', '40 reads'])
  })

  it('Secrets carries its reads too; Session and Checkpoint say nothing in this run', () => {
    const secrets = called('Secrets')
    for (const until of moments) expect(lensBadge('memory', secrets, reader, until)?.text ?? null, `at ${until}`).toBe(`${into(secrets).reduce((sum, link) => sum + setOut(run, link, until), 0)} reads`)
    expect(moments.map((until) => lensBadge('memory', secrets, reader, until)?.text ?? null)).toEqual(['3 reads', '8 reads', '12 reads'])
    // Nothing travels to the session or to the checkpoint in a month-end close: the lens rings them and prints no line.
    for (const label of ['Session', 'Checkpoint']) {
      expect(into(called(label)).reduce((sum, link) => sum + setOut(run, link, run.ended), 0), label).toBe(0)
      expect(lensBadge('memory', called(label), reader, run.ended), label).toBeNull()
    }
  })

  it('the inbox says how many asks arrived and how long the typical one waited for its answer, at three moments', () => {
    const inbox = called('Inbox')
    for (const until of moments) expect(lensBadge('people', inbox, reader, until)?.text ?? null, `at ${until}`).toBe(askedWords(run, into(inbox), until))
    // The figures of this run: a quarter of the way, half way, and at its end.
    expect(moments.map((until) => lensBadge('people', inbox, reader, until)?.text ?? null)).toEqual(['11 asks, none answered yet', '33 asks, answered in 11 h', '48 asks, answered in 1 day'])
  })

  it('the gate says how many times work came to ask and how long the typical one stood until it went on, at three moments', () => {
    const gate = called('Reviewer approves')
    const links = into(gate)
    expect(links.length).toBeGreaterThan(0)
    for (const until of moments) {
      const took: number[] = []
      let asked = 0
      for (const ask of run.spans) {
        if (ask.kind !== 'move' || ask.back || !links.includes(ask.at) || ask.start > until) continue
        asked++
        // Answered when the work goes on from the gate: its next hop, or its end there.
        const own = run.spans.filter((span) => span.item === ask.item && span.via === undefined)
        const next = own.slice(own.indexOf(ask) + 1).find((span) => span.kind === 'move')
        const item = run.items.find((one) => one.id === ask.item)
        const went = next ? next.start : item && item.ended !== null && item.fate !== 'open' ? item.ended : Infinity
        if (went <= until) took.push(went - ask.start)
      }
      took.sort((a, b) => a - b)
      const head = `${asked.toLocaleString('en-US')} ${asked === 1 ? 'ask' : 'asks'}`
      const expected = asked === 0 ? null : took.length === 0 ? `${head}, ${asked === 1 ? 'not answered yet' : 'none answered yet'}` : `${head}, answered in ${formatSpan(median(took))}`
      expect(lensBadge('people', gate, reader, until)?.text ?? null, `at ${until}`).toBe(expected)
    }
    // The figures of this run. They are the inbox's: the gate asks through the inbox, and the work goes on from the gate when the answer is back.
    expect(moments.map((until) => lensBadge('people', gate, reader, until)?.text ?? null)).toEqual(['11 asks, none answered yet', '33 asks, answered in 11 h', '48 asks, answered in 1 day'])
  })

  it('the lead alone, as Build and Story play it: one read of Client files, one ask, answered in twenty minutes', () => {
    const lead = simulate(graph, monthEnd, { part: 'lead' })
    const alone = readRun(lead, graph)
    expect(lead.stopped).toBe('finished')
    expect(lead.items.filter((item) => item.parent === null && !item.call)).toHaveLength(1)
    const files = called('Client files')
    const inbox = called('Inbox')
    expect(into(files).reduce((sum, link) => sum + setOut(lead, link, lead.ended), 0)).toBe(1)
    expect(lensBadgeOn(graph, 'people', inbox, alone, lead.ended)?.text).toBe(askedWords(lead, into(inbox), lead.ended))
    // The figures of this run, at its end.
    expect(lensBadgeOn(graph, 'memory', files, alone, lead.ended)?.text).toBe('1 read')
    expect(lensBadgeOn(graph, 'people', inbox, alone, lead.ended)?.text).toBe('1 ask, answered in 20 min')
    expect(lensBadgeOn(graph, 'people', called('Reviewer approves'), alone, lead.ended)?.text).toBe('1 ask, answered in 20 min')
    expect(lensBadgeOn(graph, 'memory', called('Secrets'), alone, lead.ended)).toBeNull()
  })

  it('says nothing at a person, at an agent, or under a lens that prints nothing', () => {
    expect(lensBadge('people', called('Reviewer'), reader, run.ended)).toBeNull()
    expect(lensBadge('memory', called('Lead agent'), reader, run.ended)).toBeNull()
    expect(lensBadge('record', called('Traces'), reader, run.ended)).toBeNull()
  })

  it('answers ten thousand times in well under a frame each', () => {
    const stations = [...graph.stations.values()]
    const before = performance.now()
    for (let i = 0; i < 10_000; i++) lensBadge(i % 2 === 0 ? 'memory' : 'people', stations[i % stations.length], reader, (run.ended * (i % 97)) / 97)
    expect(performance.now() - before).toBeLessThan(500)
  })
})
