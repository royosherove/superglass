import { describe, expect, it } from 'vitest'
import type { FactoryRun, RecordedFacts } from '../../model/types'
import { parseRun, serializeDocument, serializeRun } from '../../model/validate'
import { readFactory, simulate } from '../engine'
import { agentSays, deepTrace, manySpans, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import {
  isRefusal,
  readSavedRun,
  readTrace,
  readTraceFile,
  reportOf,
  savedFacts,
  sayFigures,
  sayHeadline,
  sayLeft,
  sayNoConnector,
  sayNoShape,
  sayPlaced,
  sayRecorded,
  sayRecordedFrom,
  stillPlaced,
} from './index'
import { drawing, recorded, refusalOf, sample } from './testkit'
import type { TraceReading } from './types'

// Item 10 of the brief: the record carries its own facts (`FactoryRun.recorded`), the report is made again from a
// saved recorded run, and a saved recorded run is opened again through `parseRun`. Every file is MADE UP.

const FIRST = 'agent-3-model-2-tool.otlp.json'
const SAMPLES = [
  FIRST,
  'agent-3-model-2-tool.lenient.otlp.json',
  'two-agents-hand-off.otlp.jsonl',
  'broken-hostile-names.otlp.json',
  'broken-cut-short.otlp.jsonl',
  'broken-times.otlp.json',
  'broken-ids.otlp.json',
  'broken-parent-missing.otlp.json',
  'broken-long-name.otlp.json',
  'xray-batch-get-traces.json',
]

/** Every sample, read on the small drawing: one that has no span there is left out, and the first test counts them. */
function readings(): Array<{ name: string; reading: TraceReading }> {
  const out: Array<{ name: string; reading: TraceReading }> = []
  for (const name of SAMPLES) {
    const reading = readTrace(sample(name), name, drawing())
    if (!isRefusal(reading)) out.push({ name, reading })
  }
  return out
}

const through = (run: FactoryRun): FactoryRun => parseRun(serializeRun(run))
const keyless = (rows: ReadonlyArray<{ key: string }>) => rows.map(({ key: _key, ...row }) => row)

describe('the record carries its own facts', () => {
  it('writes into the run what the report says of it, as a copy of its own, for every sample', () => {
    const all = readings()
    // Every sample has a span on the small drawing.
    expect(all.map((one) => one.name)).toEqual(SAMPLES)
    for (const { name, reading } of all) {
      const { run, report } = reading
      expect(run.source, name).toBe('recorded')
      expect(run.recorded, name).toEqual(report.recorded)
      expect(run.recorded, name).not.toBe(report.recorded)
      expect(run.recorded?.names, name).not.toBe(report.recorded.names)
      // Item 4's round trip holds with it: through a file and back, the record is what it was.
      const back = through(run)
      expect(back, name).toEqual(run)
      expect(back.recorded, name).toEqual(report.recorded)
    }
  })

  it('makes the report again from a saved recorded run: the facts, the table and every sentence said from them', () => {
    const graph = readFactory(drawing())
    for (const { name, reading } of readings()) {
      const { run, report } = reading
      const again = reportOf(through(run))
      expect(again.recorded, name).toEqual(report.recorded)
      // The table as it was applied, but for what a row is told apart by.
      expect(keyless(again.rows), name).toEqual(keyless(report.rows))
      expect(again.ended, name).toBe(report.ended)
      expect(again.cost, name).toBe(report.cost)
      expect(again.traces.map((one) => one.item), name).toEqual(report.traces.filter((one) => one.item !== null).map((one) => one.item))
      // What the record has no field for is not there, and is not made up.
      expect(again.said, name).toEqual({})
      expect(again.traces.every((one) => one.id === ''), name).toBe(true)
      expect(again.left, name).toEqual(report.left.filter((one) => one.what === 'limit' || one.what === 'deep' || one.what === 'names').map((one) => ({ what: one.what, count: one.count })))
      // Every sentence that is said from the facts says what it said when the file was read.
      expect(sayRecorded(again.recorded), name).toBe(sayRecorded(report.recorded))
      expect(sayRecordedFrom(again.recorded), name).toBe(sayRecordedFrom(report.recorded))
      expect(sayFigures(again), name).toBe(sayFigures(report))
      expect(sayHeadline(again), name).toBe(sayHeadline(report))
      expect(sayPlaced(again.recorded), name).toBe(sayPlaced(report.recorded))
      expect(again.rows.filter((row) => row.shape === null).map((row) => sayNoShape(row)), name).toEqual(report.rows.filter((row) => row.shape === null).map((row) => sayNoShape(row)))
      expect(again.recorded.noConnector.map((pair) => sayNoConnector(pair, graph)), name).toEqual(report.recorded.noConnector.map((pair) => sayNoConnector(pair, graph)))
    }
    // The first sample's table comes back with its keys too: its names are whole and say no shape of their own.
    const first = recorded(sample(FIRST), FIRST).reading
    expect(reportOf(through(first.run)).rows).toEqual(first.report.rows)
  })

  it('walks the spans of a record once, however many pieces of work it holds, and lists the first 2,000 of them', () => {
    // 2,500 runs of one agent each: a day's file in small. (Once a piece of work, the walk took 3 s for 7,829 runs.)
    const lines: string[] = []
    for (let i = 0; i < 2500; i++) lines.push(otlpOf([{ name: 'invoke_agent Support agent', from: i * 10, to: i * 10 + 5, says: agentSays('Support agent') }], { trace: (0x100000 + i).toString(16).padStart(32, '0') }))
    const { run, report } = recorded(lines.join('\n'), 'day.otlp.jsonl').reading
    expect(run.items).toHaveLength(2500)
    let walks = 0
    const counted = new Proxy(run.spans, {
      get(target, key, receiver) {
        if (key === Symbol.iterator) walks++
        return Reflect.get(target, key, receiver) as unknown
      },
    })
    const again = reportOf({ ...run, spans: counted })
    expect(walks).toBe(1)
    // The runs listed: the first 2,000, as the report of the file lists them.
    expect(report.traces).toHaveLength(2000)
    expect(again.traces).toHaveLength(2000)
    expect(again.traces.map((one) => [one.item, one.start, one.length, one.spans])).toEqual(report.traces.map((one) => [one.item, one.start, one.length, one.spans]))
    expect(again.recorded.traces).toBe(2500)
  })

  it('says what was cut with no limit named: the limits a file was read with are not in its record', () => {
    expect(sayLeft({ what: 'limit', count: 10 })).toBe('10 spans past the limit were not read.')
    expect(sayLeft({ what: 'limit', count: 1 })).toBe('1 span past the limit was not read.')
    expect(sayLeft({ what: 'deep', count: 335 })).toBe('335 calls too deep to be shown are added to the call above them.')
    expect(sayLeft({ what: 'names', count: 102 })).toBe('102 names past the limit are one row with no shape.')
    // With the limit, as a file that was just read says it.
    expect(sayLeft({ what: 'limit', count: 10, limit: 40 })).toBe('10 spans past the limit of 40 were not read.')
    expect(sayLeft({ what: 'names', count: 3, limit: 2000 })).toBe('3 names past the limit of 2,000 are one row with no shape.')

    // 50 spans against a limit of 40: the record says 'tooBig' and its facts count the 10.
    const cut = recorded(manySpans(50), 'many.otlp.json', drawing(), { limits: { spans: 40 } }).reading
    expect(cut.run.stopped).toBe('tooBig')
    expect(cut.run.recorded?.cut).toEqual({ spans: 10, names: 0, deep: 0 })
    expect(reportOf(through(cut.run)).left).toEqual([{ what: 'limit', count: 10 }])
    // 400 spans one inside the other, each on another shape than the one over it: 335 calls too deep to be shown.
    const deep = readTrace(deepTrace(400), 'deep.otlp.json', drawing())
    if (isRefusal(deep)) throw new Error(deep.say)
    expect(deep.run.recorded?.cut.deep).toBe(335)
    expect(reportOf(through(deep.run)).left).toEqual([{ what: 'deep', count: 335 }])
  })
})

describe('a saved recorded run is opened again', () => {
  it('through parseRun, as it was written, with its report made again; readTrace takes that way by itself', () => {
    const { reading, doc } = recorded(sample(FIRST), FIRST)
    const text = serializeRun(reading.run)
    // It holds no spans to place: `readTraceFile` has no `TraceFile` for it, and says which file it is.
    expect(refusalOf(readTraceFile(text, 'monday.superglass-run.json')).why).toBe('recordedRun')

    const saved = readSavedRun(text)
    if (isRefusal(saved)) throw new Error(saved.say)
    expect(saved.run).toEqual(reading.run)
    expect(saved.report).toEqual(reportOf(reading.run))
    expect(saved.report.recorded).toEqual(reading.report.recorded)
    expect(sayHeadline(saved.report)).toBe('Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace')
    expect(sayRecordedFrom(saved.report.recorded)).toBe('Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.')
    expect(sayPlaced(saved.report.recorded)).toBe('6 of 6 spans are placed on 4 shapes.')

    // The three in a row take the second way by themselves; a byte order mark and JSON written another way read the same.
    expect(readTrace(text, 'monday.superglass-run.json', doc)).toEqual(saved)
    expect(readSavedRun(`${String.fromCharCode(0xfeff)}${JSON.stringify(reading.run)}`)).toEqual(saved)
    // A saved record holds no one run to ask for.
    expect(refusalOf(readTrace(text, 'monday.superglass-run.json', doc, { only: '563fa330' })).why).toBe('noSuchTrace')

    // It stands on the shapes it was recorded on: a drawing that lost one says which.
    expect(stillPlaced(saved.run, readFactory(doc)).gone).toEqual([])
    expect(stillPlaced(saved.run, readFactory(drawing({ without: ['send'] }))).gone).toEqual([{ id: 'send', name: 'send_reply', spans: 1 }])
  })

  it('opens one that was saved before the record carried its facts, and says that its date is not in the file', () => {
    const { recorded: _facts, ...before } = recorded(sample(FIRST), FIRST).reading.run
    const saved = readSavedRun(serializeRun(before))
    if (isRefusal(saved)) throw new Error(saved.say)
    expect('recorded' in saved.run).toBe(false)
    expect(saved.report.recorded).toMatchObject({ startedAt: null, spans: 6, placed: 6, shapes: 4, names: [], noConnector: [], unknown: ['cost'] })
    expect(sayRecorded(saved.report.recorded)).toBe('A recorded run, saved from Superglass: when it was recorded is not in the file')
    expect(saved.report.rows).toEqual([])
    expect(saved.report.left).toEqual([])
  })

  it('refuses what is no recorded run saved from Superglass, each in its sentence, and never throws', () => {
    const says = (text: string, opts?: Parameters<typeof readSavedRun>[1]) => refusalOf(readSavedRun(text, opts)).say
    const simulated = simulate(readFactory(drawing()), { id: 's', name: 'One', about: '', load: 'one', starts: [{ at: { node: 'agent' }, when: 0 }], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    expect(says(serializeRun(simulated))).toBe('This is a simulated run saved from Superglass. Opening one again is not built yet: play its scenario instead.')
    expect(says(serializeDocument(drawing()))).toBe('This is a Superglass diagram: open it with Open diagram.')
    // A trace is read by `readTraceFile`: it is no saved run, as one value or as lines.
    expect(says(sample(FIRST))).toBe('This is not a recorded run saved from Superglass.')
    expect(refusalOf(readSavedRun(sample('two-agents-hand-off.otlp.jsonl'))).why).toBe('notARun')
    expect(says('')).toBe('This file is empty.')
    expect(says(`ab${String.fromCharCode(0)}cd`)).toBe('This file is not UTF-8 text.')
    expect(says('{"format":"superglass-run","source":"recorded"}', { limits: { text: 10 } })).toBe('This file is larger than Superglass reads as a recorded run: 10 characters of text at the most.')
    expect(says('hello')).toBe("This is none of the files Superglass reads as a recorded run: OpenTelemetry traces as JSON (OTLP), or AWS X-Ray's BatchGetTraces.")
    // Saved by a newer Superglass.
    const run = recorded(sample(FIRST), FIRST).reading.run
    expect(says(JSON.stringify({ ...run, version: 2 }))).toBe('This recorded run was saved by a newer version of Superglass: update Superglass to open it.')
    // A run file with nothing in it, and one that was cut short.
    expect(refusalOf(readSavedRun('{"format":"superglass-run","source":"recorded"}')).why).toBe('runUnsound')
    expect(isRefusal(readSavedRun(serializeRun(run).slice(0, 900)))).toBe(true)
  })

  it('refuses a run file that was changed by hand in one fixed sentence: no character of the file is in the refusal', () => {
    const run = recorded(sample(FIRST), FIRST).reading.run
    const changed: Array<(raw: FactoryRun) => void> = [
      (raw) => void (raw.spans[2].at = 'SECRET WORD 1234'),
      (raw) => void ((raw.recorded as RecordedFacts).names[0].how = 'SECRETLUCK'),
      (raw) => void ((raw.recorded as RecordedFacts).file = 'SECRET\nname'),
      (raw) => void (raw.spans[3].start = 0),
      (raw) => void ((raw.totals as { started: number }).started = 7),
      (raw) => void ((raw.scenario as { name: unknown }).name = { SECRET: true }),
    ]
    for (const change of changed) {
      const raw = JSON.parse(JSON.stringify(run)) as FactoryRun
      change(raw)
      const refusal = refusalOf(readSavedRun(JSON.stringify(raw)))
      expect(refusal.why).toBe('runUnsound')
      expect(refusal.say).toBe('This is a recorded run saved from Superglass, and it cannot be opened: it is not as Superglass wrote it.')
      expect(JSON.stringify(refusal)).not.toContain('SECRET')
      // The three in a row say the same.
      expect(readTrace(JSON.stringify(raw), 'changed.superglass-run.json', drawing())).toEqual(refusal)
    }
  })
})

describe('a saved record leaves out what is over its limit, and says how many', () => {
  it('a table of more names than a record lists: the names with a shape first, then those that ask, the rest in the one row with no shape', () => {
    const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 60_000, says: agentSays('Support agent') }]
    for (let i = 0; i < 2100; i++) spans.push({ name: `execute_tool tool_${i}`, from: 10 + i * 10, to: 15 + i * 10, parent: 0, says: toolSays(`tool_${i}`) })
    const { run, report } = recorded(otlpOf(spans), 'many-names.otlp.json').reading
    // The report's table, as built: the agent's row, 2,000 names that ask, and one row for the 100 past that limit.
    expect(report.rows).toHaveLength(2002)
    expect(report.rows[2001]).toMatchObject({ name: '', spans: 100, more: 100, shape: null })
    expect(report.recorded.names).toHaveLength(2002)
    expect(report.recorded.cut.names).toBe(100)
    expect(report.left).toContainEqual({ what: 'names', count: 100, limit: 2000 })

    // The record lists 2,000: the agent, the first 1,998 that ask, and the one row, which now stands for 102 names.
    const facts = run.recorded as RecordedFacts
    expect(facts.names).toHaveLength(2000)
    expect(facts.names[0]).toEqual({ what: 'agent', name: 'Support agent', spans: 1, shape: 'agent', how: 'name' })
    expect([facts.names[1].name, facts.names[1998].name]).toEqual(['tool_0', 'tool_1997'])
    expect(facts.names[1999]).toEqual({ what: 'step', name: '', spans: 102, shape: null, how: 'none' })
    expect(facts.cut.names).toBe(102)
    expect(facts.names.reduce((sum, row) => sum + row.spans, 0)).toBe(2101)

    // It goes through a file, and the report made again says how many.
    const back = through(run)
    expect(back).toEqual(run)
    const again = reportOf(back)
    expect(again.rows).toHaveLength(2000)
    expect(again.rows[1999]).toEqual({ key: '\nrest', what: 'step', name: '', spans: 102, shape: null, how: 'none', guess: false, more: 102 })
    expect(sayNoShape(again.rows[1999])).toBe('102 spans at 102 more names have no shape')
    expect(again.left).toEqual([{ what: 'names', count: 102 }])
    expect(sayLeft(again.left[0])).toBe('102 names past the limit are one row with no shape.')
    expect(sayPlaced(again.recorded)).toBe('1 of 2,101 spans is placed on 1 shape. 2,100 have no shape.')
  })

  it('names with a shape that still find no room are in no row, and are never counted as names with no shape; a text over its limit is cut; an instant that is none is null', () => {
    const base = recorded(sample(FIRST), FIRST).reading.report.recorded
    const placed = (index: number): RecordedFacts['names'][number] => ({ what: 'tool', name: `tool_${index}`, spans: 2, shape: `n${index}`, how: 'name' })
    const facts: RecordedFacts = { ...base, names: [...Array.from({ length: 2005 }, (_, index) => placed(index)), { what: 'tool', name: 'asks', spans: 3, shape: null, how: 'none' }] }
    const saved = savedFacts(facts)
    expect(saved.names).toHaveLength(2000)
    expect(saved.names[1998]).toEqual(placed(1998))
    expect(saved.names[1999]).toEqual({ what: 'step', name: '', spans: 3, shape: null, how: 'none' })
    // The one that asks is the one name in the row with no shape. The six names with a shape that found no room
    // are in no row, and not in that one: the report made again says their spans (third.test.ts).
    expect(saved.cut.names).toBe(1)
    // What it was handed is not changed.
    expect(facts.names).toHaveLength(2006)
    expect(base.cut.names).toBe(0)

    const long = savedFacts({ ...base, startedAt: 'yesterday', file: `${'f'.repeat(296)}.txt`, madeUp: true, names: [{ what: 'tool', name: 'n'.repeat(260), spans: 1, shape: null, how: 'none', why: 'w'.repeat(500) }] })
    expect(long.startedAt).toBeNull()
    expect(long.madeUp).toBe(true)
    expect(long.file).toHaveLength(200)
    expect(long.file.endsWith('… (300 characters)')).toBe(true)
    expect(long.names[0].name).toHaveLength(200)
    expect(long.names[0].name.endsWith('… (260 characters)')).toBe(true)
    expect(long.names[0].why).toHaveLength(400)

    // What `savedFacts` answers is always a record the validator opens.
    const run = recorded(sample(FIRST), FIRST).reading.run
    for (const one of [saved, long]) expect(through({ ...run, recorded: one }).recorded).toEqual(one)
  })

  it('lists no more pairs of shapes than a record lists, whatever limit is handed in, and says how many more there are', () => {
    const tools = Array.from({ length: 510 }, (_, index) => `tool_${index}`)
    const doc = drawing({ more: tools.map((name, index) => [`t${index}`, name, 'mcp-server'] as [string, string, string]) })
    const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 60_000, says: agentSays('Support agent') }]
    tools.forEach((name, index) => spans.push({ name: `execute_tool ${name}`, from: 10 + index * 10, to: 15 + index * 10, parent: 0, says: toolSays(name) }))
    const { run, report } = recorded(otlpOf(spans), 'many-pairs.otlp.json', doc, { limits: { pairs: 600 } }).reading
    expect(report.recorded.noConnector).toHaveLength(500)
    expect(report.left).toContainEqual({ what: 'pairs', count: 10, limit: 500 })
    expect(run.recorded?.noConnector).toHaveLength(500)
    expect(through(run)).toEqual(run)
  })
})
