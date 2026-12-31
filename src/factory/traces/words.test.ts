import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseRun, serializeRun } from '../../model/validate'
import { loadSample } from '../../samples'
import { importsOf } from '../../testing/imports'
import { readFactory, readRun } from '../engine'
import {
  CONFIRMED_BY_A_REAL_FILE,
  holdsForRecorded,
  madeUpTrace,
  readTrace,
  reportOf,
  sayBeside,
  sayElsewhere,
  sayFigures,
  sayFile,
  sayGone,
  sayHeadline,
  sayLength,
  sayNoConnector,
  sayNoShape,
  sayNotKept,
  sayNotKnown,
  sayOpened,
  sayOtherRuns,
  sayPlaced,
  sayRecorded,
  sayRecordedFrom,
  sayRecordedWhole,
  sayStillPlaced,
  shapeOf,
  stillPlaced,
  WORDS,
} from './index'
import { agentSays, modelSays, otlpOf } from './fixtures'
import { drawing, recorded, refusalOf, sample } from './testkit'
import { isRefusal } from './types'

// Every sample is MADE UP (fixtures/MADE-UP.txt): no system wrote it.

const FIRST = 'agent-3-model-2-tool.otlp.json'
/** Curly quotes, by their numbers, so that no editor can change them. */
const OPEN = String.fromCharCode(0x201c)
const CLOSE = String.fromCharCode(0x201d)
const quote = (name: string): string => JSON.stringify(name)

describe('every sentence said of a recorded run, pinned on the first sample on the small drawing', () => {
  const { reading, graph } = recorded(sample(FIRST), FIRST)
  const { report } = reading
  const facts = report.recorded
  const madeUp = { ...facts, madeUp: true as const, file: 'made-up-run.otlp.json' }
  const noInstant = { ...facts, startedAt: null }

  it('sayRecorded and sayRecordedWhole', () => {
    expect(sayRecorded(facts)).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(sayRecorded(madeUp)).toBe('Made up, dated 21 Nov, 14:02 UTC')
    expect(sayRecorded(noInstant)).toBe('A recorded run, saved from Superglass: when it was recorded is not in the file')
    expect(sayRecordedWhole(facts)).toBe('Sat 21 Nov 2026, 14:02:00 UTC')
    // Single digits: the day as it is, the hour and the minute with two.
    expect(sayRecorded({ startedAt: '2026-03-05T04:07:09.000Z' })).toBe('Recorded 5 Mar, 04:07 UTC')
    expect(sayRecordedWhole({ startedAt: '2026-03-05T04:07:09.000Z' })).toBe('Thu 5 Mar 2026, 04:07:09 UTC')
  })

  it('sayFigures, sayNotKnown and sayHeadline', () => {
    expect(sayFigures(report)).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    expect(sayNotKnown(facts)).toBe('cost not in the trace')
    expect(sayNotKnown({ unknown: ['tokens'] })).toBe('tokens not in the trace')
    expect(sayNotKnown({ unknown: ['cost', 'tokens'] })).toBe('cost and tokens not in the trace')
    expect(sayNotKnown({ unknown: [] })).toBe('')
    expect(sayHeadline(report)).toBe('Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace')
    // Nobody says "$0.00" of a trace with no cost; where the trace says it, it is said.
    expect(sayFigures({ ...report, cost: 0.42, recorded: { ...facts, unknown: [] } })).toBe('42.5 s, 7,040 tokens, $0.42')
    expect(sayFigures({ ...report, recorded: { ...facts, unknown: ['cost', 'tokens'] } })).toBe('42.5 s, cost and tokens not in the trace')
    expect(sayFigures(report)).not.toContain('$')
  })

  it('sayRecordedFrom, sayFile and sayOpened', () => {
    expect(sayRecordedFrom(facts)).toBe('Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.')
    expect(sayRecordedFrom(madeUp)).toBe('Made up, dated 21 Nov, 14:02 UTC, read from made-up-run.otlp.json. No system wrote it.')
    expect(sayRecordedFrom(noInstant)).toBe('A recorded run, saved from Superglass: when it was recorded is not in the file. Nothing here is simulated.')
    expect(sayFile(report)).toBe('agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
    expect(sayOpened(report)).toBe('Opened agent-3-model-2-tool.otlp.json. 6 of 6 spans are placed on 4 shapes.')
    // For a model the file's name stands in the quotes handed in; "standard input" is no name of a file.
    expect(sayRecordedFrom(facts, { quote })).toBe('Recorded 21 Nov, 14:02 UTC, read from "agent-3-model-2-tool.otlp.json". Nothing here is simulated.')
    expect(sayRecordedFrom({ ...facts, file: 'standard input' }, { quote })).toBe('Recorded 21 Nov, 14:02 UTC, read from standard input. Nothing here is simulated.')
  })

  it('sayPlaced and sayNoShape, with a tool\'s shape taken out', () => {
    expect(sayPlaced(facts)).toBe('6 of 6 spans are placed on 4 shapes.')
    const without = recorded(sample(FIRST), FIRST, drawing({ without: ['search'] })).reading.report
    expect(sayPlaced(without.recorded)).toBe('5 of 6 spans are placed on 3 shapes. 1 has no shape.')
    const row = without.recorded.names.find((name) => name.shape === null)
    expect(sayNoShape(row!)).toBe('1 span at search_orders has no shape')
    expect(sayNoShape(row!, { quote })).toBe('1 span at "search_orders" has no shape')
    expect(sayNoShape({ name: 'vector-search', spans: 12 })).toBe('12 spans at vector-search have no shape')
    expect(sayNoShape({ name: 'Search', spans: 1, why: '3 shapes are called Search' })).toBe('1 span at Search has no shape: 3 shapes are called Search')
    expect(sayPlaced({ spans: 6, placed: 0, shapes: 0 })).toBe('None of its 6 spans has a shape.')
    expect(sayPlaced({ spans: 1, placed: 1, shapes: 1 })).toBe('1 of 1 span is placed on 1 shape.')
    expect(sayPlaced({ spans: 2, placed: 1, shapes: 1 })).toBe('1 of 2 spans is placed on 1 shape. 1 has no shape.')
  })

  it('says the file\'s own length of a file and the record\'s of the run, where a span with no shape makes them differ', () => {
    // With no shape for the agent the record is its five calls, 0.4 to 42.3 s from the file's 0: the file is 42.5 s long.
    const without = recorded(sample(FIRST), FIRST, drawing({ without: ['agent'] })).reading.report
    expect([without.length, without.ended]).toEqual([42.5, 42.3])
    expect(sayFile(without)).toBe('agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
    expect(sayFigures(without)).toBe('42.3 s, 7,040 tokens, cost not in the trace')
  })

  it('sayNoConnector', () => {
    const none = recorded(sample(FIRST), FIRST, drawing({ without: ['c1'] })).reading.report.recorded.noConnector[0]
    expect(sayNoConnector(none, graph)).toBe('The trace went from Support agent to Bedrock 3 times. No connector is drawn there.')
    const turned = recorded(sample(FIRST), FIRST, drawing({ turned: ['c1'] })).reading.report.recorded.noConnector[0]
    expect(sayNoConnector(turned, graph)).toBe('The trace went from Support agent to Bedrock 3 times. The connector between them is drawn the other way round.')
    expect(sayNoConnector({ ...none, times: 1 }, graph, { quote })).toBe('The trace went from "Support agent" to "Bedrock" once. No connector is drawn there.')
  })

  it('what is said when the drawing changes, of names and of other runs', () => {
    expect(sayGone('send_reply', 1)).toBe('send_reply is gone: its 1 span has no shape now.')
    expect(sayGone('send_reply', 3, { quote })).toBe('"send_reply" is gone: its 3 spans have no shape now.')
    const found = stillPlaced(reading.run, readFactory(drawing({ without: ['send', 'bedrock'] })))
    expect(sayStillPlaced(found)).toBe('2 of its shapes are no longer in the drawing.')
    expect(sayStillPlaced({ gone: [found.gone[0]] })).toBe('1 of its shapes is no longer in the drawing.')
    expect(sayStillPlaced({ gone: [] })).toBe('')
    expect(sayNotKept(2)).toBe('2 names cannot be kept with the diagram: the next trace asks for them again.')
    expect(sayNotKept(1)).toBe('1 name cannot be kept with the diagram: the next trace asks for it again.')
    expect(sayOtherRuns(11)).toBe('This file holds 11 other runs.')
    expect(sayOtherRuns(1)).toBe('This file holds 1 other run.')
  })

  it('sayBeside and sayElsewhere', () => {
    expect(sayBeside(42.5, 'A working day', 160)).toBe(`It took 42.5 s. ${OPEN}A working day${CLOSE}, simulated, takes 2 min 40 s.`)
    expect(sayElsewhere({ view: 'Simulate', scenario: 'A working day', chord: 'Shift+4' })).toBe(`Simulate shows the scenario ${OPEN}A working day${CLOSE}, simulated. The recorded run waits in Observe (Shift+4).`)
    expect(sayElsewhere({ view: 'Build', scenario: 'A working day', chord: 'Shift+4' })).toBe('The recorded run waits in Observe (Shift+4).')
  })

  it('says how long something really took', () => {
    expect([0, 0.05, 0.8, 5, 31, 42.5, 59.94, 59.96, 60, 160, 3599.6, 3900, 86_400, 183_600].map(sayLength)).toEqual(['0 s', '0.05 s', '0.8 s', '5 s', '31 s', '42.5 s', '59.9 s', '1 min', '1 min', '2 min 40 s', '1 h', '1 h 5 min', '1 day', '2 days 3 h'])
  })

  it('the words that are no function of a run', () => {
    expect(WORDS.utc).toBe('Times are UTC, as the trace wrote them.')
    expect(WORDS.noWaits).toBe('A trace says when a span began and ended, not what work waited for: no waiting is shown.')
    expect(WORDS.here).toBe('Read on this machine. Nothing is sent anywhere, except the names you keep with the diagram.')
    expect(WORDS.agentNotTold).toBe('The agent in the chat is not told what is in it.')
    expect(WORDS.keptNames).toBe('Kept names become part of the diagram: they are saved with it, and whoever reads the diagram reads them, the agent in the chat too.')
    expect(WORDS.madeUp).toBe('This run is made up: no system wrote it.')
    expect(WORDS.builtTo).toBe("Superglass's reader was built to made-up files. If this reads wrong, the file's shape is what is needed.")
    expect(CONFIRMED_BY_A_REAL_FILE).toBe(false)
  })

  it('says which findings are true of a trace', () => {
    for (const code of ['endedBadly', 'stillOpen', 'wentRound', 'longestVisit']) expect(holdsForRecorded(code, facts)).toBe(true)
    expect(holdsForRecorded('costliest', facts)).toBe(false)
    expect(holdsForRecorded('costliest', { unknown: [] })).toBe(true)
    for (const code of ['nothingWaited', 'bottleneck', 'longestWait', 'expectation', 'waitedLongest', 'toString', '']) expect(holdsForRecorded(code, { unknown: [] })).toBe(false)
  })

  it('says of a recorded run saved as a file what it said when it was read: the record carries its own facts', () => {
    const again = reportOf(parseRun(serializeRun(reading.run)))
    expect(again.recorded).toEqual(reading.report.recorded)
    expect(sayRecorded(again.recorded)).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(sayHeadline(again)).toBe('Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace')
    expect(sayRecordedFrom(again.recorded)).toBe('Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.')
    expect(sayFile(again)).toBe('agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
    expect(sayOpened(again)).toBe('Opened agent-3-model-2-tool.otlp.json. 6 of 6 spans are placed on 4 shapes.')
  })

  it('says of a recorded run saved before the record carried its facts what the record still holds, and that its date is not in it', () => {
    const { recorded: _facts, ...before } = reading.run
    const again = reportOf(parseRun(serializeRun(before)))
    expect(again.recorded).toMatchObject({ startedAt: null, traces: 1, spans: 6, placed: 6, shapes: 4, tokens: { in: 0, out: 0, other: 7040 }, unknown: ['cost'], names: [], noConnector: [] })
    expect(sayRecorded(again.recorded)).toBe('A recorded run, saved from Superglass: when it was recorded is not in the file')
    expect(sayFigures(again)).toBe('42.5 s, 7,040 tokens, cost not in the trace')
  })
})

describe('the shape of a file', () => {
  it('holds the names of the fields and the kinds of their values, and no value', () => {
    const shape = shapeOf(sample(FIRST))
    expect(shape.split('\n').slice(0, 8)).toEqual([
      'One JSON value.',
      '(the whole): object',
      'resourceSpans: list',
      'resourceSpans[]: object',
      'resourceSpans[].resource: object',
      'resourceSpans[].resource.attributes: list',
      'resourceSpans[].resource.attributes[]: object',
      'resourceSpans[].resource.attributes[].key: text',
    ])
    expect(shape).toContain('resourceSpans[].scopeSpans[].spans[].startTimeUnixNano: text of digits')
    expect(shape).toContain('resourceSpans[].scopeSpans[].spans[].parentSpanId: empty text, or text')
    expect(shape).toContain('resourceSpans[].scopeSpans[].spans[].attributes[].value.intValue: text of digits')
    for (const value of ['support-agent', 'Support agent', 'example-model-1', 'search_orders', 'gen_ai', '1795269720', 'c404392e', '6150', 'conv-1041']) expect(shape).not.toContain(value)
    expect(shape.split('\n').length).toBeLessThanOrEqual(200)
  })

  it('has no secret word of a file that holds one in every value, nor a key of a list of attributes', () => {
    const secret = 'TOPSECRETWORD'
    const text = JSON.stringify({
      events: [{ timestamp: 1, message: JSON.stringify({ traceId: secret, name: secret, attributes: { [secret]: secret, 'gen_ai.agent.name': secret }, resource: { attributes: { [`${secret}.key`]: 1 } } }), eventId: secret }],
      [`${secret} is a key that is no field name`]: secret,
      metadata: { [secret]: { [secret]: secret } },
      list: [secret, 12, { tags: { [secret]: 1 } }],
    })
    const shape = shapeOf(text)
    expect(shape).not.toContain(secret)
    // What a log event holds as JSON text is part of the shape: the very thing a real export is asked for.
    expect(shape).toContain('events[].message: text that is JSON')
    expect(shape).toContain('events[].message{as JSON}.traceId: text')
    expect(shape).toContain('events[].message{as JSON}.attributes: object, or its keys are attributes: not shown')
    expect(shape).toContain('(the whole): object, or 1 key that is no field name: not shown')
  })

  it('reads lines, and says of a text that is no JSON that it has no shape', () => {
    expect(shapeOf(sample('two-agents-hand-off.otlp.jsonl')).split('\n')[0]).toBe('One JSON value a line: 2 lines.')
    expect(shapeOf('TOPSECRETWORD in a text')).toBe('This file is not JSON: it has no shape to copy.')
    const wide = JSON.stringify(Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`field_${i}`, { [`inner_${i}`]: i }])))
    expect(shapeOf(wide).split('\n').length).toBeLessThanOrEqual(200)
  })
})

describe('the one made-up trace that ships', () => {
  const made = madeUpTrace()
  const doc = loadSample('ticket-to-pull-request')!

  it('is small, says of itself that it is made up, and is named so', () => {
    expect(made.name).toBe('made-up-run.otlp.json')
    expect(made.text.length).toBeLessThan(12_000)
    expect(made.text).toContain('superglass.made_up')
    expect(madeUpTrace()).toEqual(made)
  })

  it('lands by itself on the example "Ticket to pull request", but for one tool that asks', () => {
    const refusalOrReading = readTrace(made.text, made.name, doc)
    if (isRefusal(refusalOrReading)) throw new Error(refusalOrReading.say)
    const { run, report } = refusalOrReading
    const graph = readFactory(doc)
    const label = (id: string | null): string | null => (id === null ? null : (graph.stations.get(id)?.label ?? id))
    expect(report.rows.map((row) => [row.what, row.name, row.spans, label(row.shape), row.how, row.guess])).toEqual([
      ['agent', 'Coding agent', 1, 'Coding agent', 'name', false],
      ['step', 'POST /v1/messages', 3, 'LLM gateway', 'service', true],
      ['model', 'made-up-model-1', 3, 'AWS Bedrock', 'provider', true],
      ['tool', 'run_tests', 2, null, 'none', false],
      ['step', 'Pull request', 1, 'Pull request', 'name', false],
      ['step', 'CI pipeline', 1, 'CI pipeline', 'name', false],
      ['agent', 'Reviewer agent', 1, 'Reviewer agent', 'name', false],
    ])
    expect(report.recorded).toMatchObject({ madeUp: true, traces: 1, spans: 12, placed: 10, shapes: 6, tokens: { in: 16_100, out: 1620, other: 0 }, unknown: ['cost'] })
    // One piece of work, which goes the way the example draws it: the coding agent, the pull request, its checks,
    // the reviewer agent, each along the connector that is drawn there. Nothing is said against the drawing: the
    // first run a person sees has the one row that asks, and no more.
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(report.recorded.noConnector).toEqual([])
    expect(report.left).toEqual([])
    expect(run.spans.filter((span) => span.item === 0).map((span) => [span.kind, span.at, span.start])).toEqual([
      ['work', 'n_agent', 0],
      ['move', 'e_agent_to_pull_request', 96.5],
      ['work', 'n_pull_request', 96.5],
      ['move', 'e_pull_request_to_ci', 98.5],
      ['work', 'n_ci', 98.5],
      ['move', 'e_ci_to_reviewer_agent', 240],
      ['work', 'n_reviewer_agent', 240],
    ])
    expect(report.rows.filter((row) => row.shape === null).map((row) => sayNoShape(row))).toEqual(['2 spans at run_tests have no shape'])
    expect(run.ended).toBe(262)
    expect(sayRecorded(report.recorded)).toBe('Made up, dated 21 Nov, 14:02 UTC')
    expect(sayRecordedFrom(report.recorded)).toBe('Made up, dated 21 Nov, 14:02 UTC, read from made-up-run.otlp.json. No system wrote it.')
    expect(sayHeadline(report)).toBe('Made up, dated 21 Nov, 14:02 UTC: 4 min 22 s, 17,720 tokens, cost not in the trace')
    expect(sayPlaced(report.recorded)).toBe('10 of 12 spans are placed on 6 shapes. 2 have no shape.')
    // It plays: the agent asks the gateway, the gateway asks AWS Bedrock.
    const says = readRun(run, graph).beats({ calls: 'each' }).map((beat) => beat.say)
    expect(says.slice(0, 2)).toEqual(['Coding agent asks LLM gateway: a model call.', 'LLM gateway asks AWS Bedrock: a model call.'])
    expect(parseRun(serializeRun(run))).toEqual(run)
  })

  it('opens on a drawing it does not fit as a file of which nothing is placed', () => {
    expect(refusalOf(readTrace(made.text, made.name, drawing({ without: ['bedrock'] }))).why).toBe('nothingPlaced')
  })
})

describe('the folder itself', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const sources = readdirSync(here).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== 'testkit.ts')

  it('imports nothing of React, the stores, the scene, the interface or the browser', () => {
    expect(sources.length).toBeGreaterThan(8)
    for (const name of sources) {
      const text = readFileSync(join(here, name), 'utf8')
      for (const { from } of importsOf(`src/factory/traces/${name}`)) {
        expect(from, `${name} imports ${from}`).toMatch(/^(\.\/[A-Za-z]+|\.\.\/engine|\.\.\/words|\.\.\/\.\.\/model\/(types|validate|factory|diagrams|aws|line|formatMarks|traceWords)|\.\.\/\.\.\/api\/labelSaid|\.\.\/\.\.\/name\.mjs)$/)
      }
      // Every import is one of the few above; and no hook is called, no global of a browser is asked.
      expect(text, name).not.toMatch(/\buse[A-Z]\w*\(|\b(?:window|document|navigator|localStorage|sessionStorage|indexedDB)(?:\.[A-Za-z_$]|\[)/)
    }
  })

  it('calls nothing that sends anything anywhere', () => {
    for (const name of sources) {
      const text = readFileSync(join(here, name), 'utf8')
      expect(text, name).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|\brequire\s*\(|node:/)
    }
  })

  it('reads a total alone leniently and says so nowhere else: a made file with only a total', () => {
    const text = otlpOf([{ name: 'invoke_agent Support agent', from: 0, to: 1000, says: agentSays('Support agent') }, { name: 'chat m', from: 100, to: 200, parent: 0, says: { ...modelSays('example-model-1'), 'gen_ai.usage.total_tokens': 70 } }])
    const { report } = recorded(text, 'total.json').reading
    expect(sayFigures(report)).toBe('1 s, 70 tokens, cost not in the trace')
  })
})
