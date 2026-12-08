import { describe, expect, it } from 'vitest'
import type { FactoryRun, RecordedFacts } from '../../model/types'
import { parseRun, RECORDED_LIMITS, RunError, serializeRun } from '../../model/validate'
import { readFactory, simulate } from '../engine'
import { drawing, recorded, sample } from './testkit'

/**
 * `FactoryRun.recorded` in the model (src/model/types.ts) and its part of the validator (src/model/validate.ts):
 * what a recorded run says of itself is read and written only where `source` is 'recorded', within
 * `RECORDED_LIMITS`, each value exactly as it stands or the record is refused; and the file of a simulated run
 * is written exactly as it was before the field existed.
 */

type Raw = Record<string, unknown>

/** Facts that use every field: a row with no shape and a reason, a pair of each kind, both words of `unknown`. */
const FACTS: RecordedFacts = {
  startedAt: '2026-11-21T14:02:00.000Z',
  from: 'otlp',
  file: 'agent-3-model-2-tool.otlp.json',
  madeUp: true,
  traces: 1,
  spans: 6,
  placed: 5,
  shapes: 3,
  tokens: { in: 6150, out: 890, other: 12 },
  names: [
    { what: 'agent', name: 'Support agent', spans: 1, shape: 'agent', how: 'name' },
    { what: 'model', name: 'example-model-1', spans: 3, shape: 'bedrock', how: 'provider' },
    { what: 'tool', name: 'search_orders', spans: 1, shape: null, how: 'none', why: '3 shapes are called search_orders' },
    { what: 'step', name: '', spans: 1, shape: 'n12/n3', how: 'you' },
  ],
  noConnector: [
    { from: 'agent', to: 'bedrock', times: 3, as: 'call', drawn: 'none' },
    { from: 'agent', to: 'send', times: 1, as: 'hand-off', drawn: 'other-way' },
    { from: 'send', to: 'n12/n3', times: 2, as: 'call', drawn: 'no-work' },
  ],
  unknown: ['cost', 'tokens'],
  cut: { spans: 10, names: 4, deep: 335 },
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** A recorded run of the first sample, with the facts above in the place of whatever it carries. */
function recordedRun(facts: unknown = clone(FACTS)): FactoryRun {
  const { run } = recorded(sample('agent-3-model-2-tool.otlp.json'), 'agent-3-model-2-tool.otlp.json').reading
  return { ...clone(run), recorded: facts as RecordedFacts }
}

function simulatedRun(): FactoryRun {
  return simulate(readFactory(drawing()), { id: 's', name: 'One', about: '', load: 'one', starts: [{ at: { node: 'agent' }, when: 0 }], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
}

/** The sentence a record is refused in. Anything thrown that is no `RunError` fails the test. */
function refused(input: unknown): string {
  try {
    parseRun(input)
  } catch (error) {
    if (!(error instanceof RunError)) throw error
    expect(error.kind).toBe('unsound')
    return error.message
  }
  throw new Error('The run was opened.')
}

/** The facts with one value replaced, by its path. */
function withValue(path: Array<string | number>, value: unknown): Raw {
  const facts = clone(FACTS) as unknown as Raw
  let at: Raw = facts
  for (const key of path.slice(0, -1)) at = at[key] as Raw
  const last = path[path.length - 1]
  if (value === undefined) delete at[last]
  else at[last] = value
  return facts
}

describe('what a recorded run says of itself, in the model and the validator', () => {
  it('is read back exactly as it was written, and a second pass changes nothing', () => {
    const run = recordedRun()
    const text = serializeRun(run)
    const back = parseRun(text)
    expect(back).toEqual(run)
    expect(back.recorded).toEqual(FACTS)
    // Fresh objects, all the way down.
    expect(back.recorded).not.toBe(run.recorded)
    expect(back.recorded?.names[0]).not.toBe(run.recorded?.names[0])
    expect(back.recorded?.tokens).not.toBe(run.recorded?.tokens)
    expect(serializeRun(back)).toBe(text)
    expect(serializeRun(parseRun(serializeRun(back)))).toBe(text)
    // As an object, and as JSON written any other way.
    expect(parseRun(run)).toEqual(run)
    expect(parseRun(JSON.stringify(run, null, 4))).toEqual(run)
  })

  it('is written after what the run came to and before its marks, in one order whatever order it was set in, a name and a pair to a line', () => {
    const text = serializeRun(recordedRun())
    const block = `
  "recorded": {
    "startedAt": "2026-11-21T14:02:00.000Z",
    "from": "otlp",
    "file": "agent-3-model-2-tool.otlp.json",
    "madeUp": true,
    "traces": 1,
    "spans": 6,
    "placed": 5,
    "shapes": 3,
    "tokens": { "in": 6150, "out": 890, "other": 12 },
    "unknown": ["cost", "tokens"],
    "cut": { "spans": 10, "names": 4, "deep": 335 },
    "names": [
      { "what": "agent", "name": "Support agent", "spans": 1, "shape": "agent", "how": "name" },
      { "what": "model", "name": "example-model-1", "spans": 3, "shape": "bedrock", "how": "provider" },
      {
        "what": "tool",
        "name": "search_orders",
        "spans": 1,
        "shape": null,
        "how": "none",
        "why": "3 shapes are called search_orders"
      },
      { "what": "step", "name": "", "spans": 1, "shape": "n12/n3", "how": "you" }
    ],
    "noConnector": [
      { "from": "agent", "to": "bedrock", "times": 3, "as": "call", "drawn": "none" },
      { "from": "agent", "to": "send", "times": 1, "as": "hand-off", "drawn": "other-way" },
      { "from": "send", "to": "n12/n3", "times": 2, "as": "call", "drawn": "no-work" }
    ]
  },
  "marks": `
    expect(text).toContain(block)
    const order = ['"scenario"', '"totals"', '"stations"', '"checks"', '"recorded"', '"marks"', '"names"', '"items"', '"spans"'].map((key) => text.indexOf(`\n  ${key}: `))
    expect(order.every((index) => index > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)

    // Set in another order, with a key the model does not define on every level: the same text.
    const reversed = (value: unknown): unknown => {
      if (typeof value !== 'object' || value === null) return value
      if (Array.isArray(value)) return value.map(reversed)
      return Object.fromEntries([...Object.entries(value).reverse().map(([key, entry]) => [key, reversed(entry)] as const), ['extra', 1]])
    }
    const other = recordedRun(reversed(FACTS))
    expect(serializeRun(other)).toBe(text)
    expect(parseRun(other).recorded).toEqual(FACTS)
  })

  it('leaves the file of a simulated run exactly as it was: the facts are neither written for one nor read from one', () => {
    const simulated = simulatedRun()
    const before = serializeRun(simulated)
    expect(before).not.toContain('recorded')
    expect('recorded' in parseRun(before)).toBe(false)
    // An object in memory that carries the facts: its file does not.
    const carrying: FactoryRun = { ...simulated, recorded: clone(FACTS) }
    expect(serializeRun(carrying)).toBe(before)
    // A file of a simulated run that holds the key, sound or not: read without it, never refused for it.
    for (const facts of [clone(FACTS), 7, 'yes', [], { names: 'none' }]) {
      const back = parseRun({ ...clone(simulated), recorded: facts })
      expect('recorded' in back).toBe(false)
      expect(back).toEqual(parseRun(before))
    }
  })

  it('opens a recorded run that does not carry the facts, as one saved before the field existed', () => {
    const run = recordedRun()
    delete run.recorded
    const text = serializeRun(run)
    expect(text).toContain('\n  "source": "recorded",\n')
    expect(text).not.toContain('"recorded":')
    const back = parseRun(text)
    expect(back.source).toBe('recorded')
    expect('recorded' in back).toBe(false)
    // JSON null says "not there", as in every optional place of a record.
    expect('recorded' in parseRun({ ...clone(run), recorded: null })).toBe(false)
  })

  it('reads null for an instant that is not in the file and for a name with no shape, and leaves out what is not there', () => {
    const facts = clone(FACTS)
    facts.startedAt = null
    delete facts.madeUp
    const back = parseRun(serializeRun(recordedRun(facts)))
    expect(back.recorded?.startedAt).toBeNull()
    expect(back.recorded && 'madeUp' in back.recorded).toBe(false)
    expect(back.recorded?.names[2].shape).toBeNull()
    expect(back.recorded?.names[0] && 'why' in back.recorded.names[0]).toBe(false)
    // An instant that is left out reads as null too.
    expect(parseRun(recordedRun(withValue(['startedAt'], undefined))).recorded?.startedAt).toBeNull()
  })

  it('holds the limits: 2,000 names, 500 pairs, a name of 200 characters, a reason of 400', () => {
    expect(RECORDED_LIMITS).toEqual({ names: 2000, pairs: 500, name: 200, why: 400 })
    const name = (index: number): RecordedFacts['names'][number] => ({ what: 'tool', name: `tool_${index}`, spans: 1, shape: null, how: 'none' })
    const pair = (index: number): RecordedFacts['noConnector'][number] => ({ from: 'agent', to: `n${index}`, times: 1, as: 'call', drawn: 'none' })
    const most = { ...clone(FACTS), names: Array.from({ length: 2000 }, (_, index) => name(index)), noConnector: Array.from({ length: 500 }, (_, index) => pair(index)) }
    const back = parseRun(serializeRun(recordedRun(most)))
    expect(back.recorded?.names).toHaveLength(2000)
    expect(back.recorded?.noConnector).toHaveLength(500)
    expect(refused(recordedRun({ ...most, names: [...most.names, name(2000)] }))).toBe(
      'This run cannot be opened: its "recorded.names" lists 2,001 names, and a recorded run lists 2,000 at the most. A record of a run is opened as it was written or not at all.',
    )
    expect(refused(recordedRun({ ...most, noConnector: [...most.noConnector, pair(500)] }))).toBe(
      'This run cannot be opened: its "recorded.noConnector" lists 501 pairs of shapes, and a recorded run lists 500 at the most. A record of a run is opened as it was written or not at all.',
    )
    // A name and the file's name: 200 characters; a reason: 400.
    expect(parseRun(recordedRun(withValue(['names', 0, 'name'], 'n'.repeat(200)))).recorded?.names[0].name).toHaveLength(200)
    expect(refused(recordedRun(withValue(['names', 0, 'name'], 'n'.repeat(201))))).toContain(`"recorded.names.0.name" was "${'n'.repeat(40)}…", not one line of at most 200 characters`)
    expect(parseRun(recordedRun(withValue(['file'], 'f'.repeat(200)))).recorded?.file).toHaveLength(200)
    expect(refused(recordedRun(withValue(['file'], 'f'.repeat(201))))).toContain('"recorded.file" was')
    expect(parseRun(recordedRun(withValue(['names', 2, 'why'], 'w'.repeat(400)))).recorded?.names[2].why).toHaveLength(400)
    expect(refused(recordedRun(withValue(['names', 2, 'why'], 'w'.repeat(401))))).toContain('not one line of at most 400 characters')
  })

  it('refuses a record whose facts are not as they are written, each in a sentence that names the place', () => {
    const wrong: Array<[path: Array<string | number>, value: unknown, says: string]> = [
      [['startedAt'], 'yesterday', '"recorded.startedAt" was "yesterday", not a date and time like'],
      [['startedAt'], 1795269720, '"recorded.startedAt" was 1795269720, not a date and time like'],
      [['from'], 'jaeger', '"recorded.from" was "jaeger", which is not allowed'],
      [['from'], undefined, '"recorded.from" is missing'],
      [['file'], 7, '"recorded.file" was 7, not one line of at most 200 characters'],
      [['file'], 'a\nb.json', '"recorded.file" was "a b.json", not one line of at most 200 characters'],
      [['file'], undefined, '"recorded.file" is missing'],
      [['madeUp'], false, '"recorded.madeUp" was false, not true'],
      [['madeUp'], 'yes', '"recorded.madeUp" was "yes", not true'],
      [['traces'], -1, '"recorded.traces" was -1, not a whole number from 0 up'],
      [['spans'], 6.5, '"recorded.spans" was 6.5, not a whole number from 0 up'],
      [['placed'], '5', '"recorded.placed" was "5", not a whole number from 0 up'],
      [['placed'], 7, '"recorded.placed" was 7, more than its spans (6)'],
      [['shapes'], undefined, '"recorded.shapes" is missing'],
      [['tokens'], undefined, '"recorded.tokens" is missing'],
      [['tokens'], [1, 2, 3], '"recorded.tokens" was a list, not an object'],
      [['tokens', 'in'], -1, '"recorded.tokens.in" was -1, not a number from 0 to'],
      [['tokens', 'other'], undefined, '"recorded.tokens.other" is missing'],
      [['names'], undefined, '"recorded.names" is missing'],
      [['names'], {}, '"recorded.names" was an object, not a list'],
      [['names', 0], 7, '"recorded.names.0" was 7, not an object'],
      [['names', 1, 'what'], 'robot', '"recorded.names.1.what" was "robot", which is not allowed'],
      [['names', 1, 'name'], 'a\tb', '"recorded.names.1.name" was "a b", not one line of at most 200 characters'],
      [['names', 1, 'name'], undefined, '"recorded.names.1.name" is missing'],
      [['names', 1, 'spans'], '3', '"recorded.names.1.spans" was "3", not a whole number from 0 up'],
      [['names', 1, 'shape'], 'two words', '"recorded.names.1.shape" was "two words", not the id of a shape or a connector of a run'],
      [['names', 1, 'how'], 'luck', '"recorded.names.1.how" was "luck", which is not allowed'],
      [['names', 2, 'why'], 7, '"recorded.names.2.why" was 7, not one line of at most 400 characters'],
      [['noConnector'], 'none', '"recorded.noConnector" was "none", not a list'],
      [['noConnector', 0], null, '"recorded.noConnector.0" was empty, not an object'],
      [['noConnector', 0, 'from'], '', '"recorded.noConnector.0.from" was "", not the id of a shape or a connector of a run'],
      [['noConnector', 0, 'to'], undefined, '"recorded.noConnector.0.to" is missing'],
      [['noConnector', 0, 'times'], 0, '"recorded.noConnector.0.times" was 0, not a whole number from 1 up'],
      [['noConnector', 1, 'as'], 'jump', '"recorded.noConnector.1.as" was "jump", which is not allowed'],
      [['noConnector', 2, 'drawn'], 'maybe', '"recorded.noConnector.2.drawn" was "maybe", which is not allowed'],
      [['unknown'], undefined, '"recorded.unknown" is missing'],
      [['unknown'], ['money'], '"recorded.unknown.0" was "money", which is not allowed'],
      [['unknown'], ['cost', 'cost'], '"recorded.unknown" says "cost" twice'],
      [['cut'], undefined, '"recorded.cut" is missing'],
      [['cut', 'deep'], -1, '"recorded.cut.deep" was -1, not a whole number from 0 up'],
      [['cut', 'names'], undefined, '"recorded.cut.names" is missing'],
    ]
    for (const [path, value, says] of wrong) {
      const message = refused(recordedRun(withValue(path, value)))
      expect(message, path.join('.')).toContain(`This run cannot be opened: its ${says}`)
      expect(message.endsWith('A record of a run is opened as it was written or not at all.'), path.join('.')).toBe(true)
    }
    for (const facts of [7, 'facts', [], true]) expect(refused(recordedRun(facts))).toContain('its "recorded" was ')
  })

  it('is not fooled by what a value only inherits, and nothing a file names reaches every object', () => {
    // A row that only inherits its fields has none of its own.
    const facts = clone(FACTS) as unknown as Raw
    const rows = facts.names as unknown[]
    rows[0] = Object.create({ what: 'agent', name: 'Support agent', spans: 1, shape: 'agent', how: 'name' })
    expect(refused(recordedRun(facts))).toContain('"recorded.names.0.what" is missing')
    // Keys every object has, written into the file: left out, and nothing is polluted.
    const hostile = JSON.parse(JSON.stringify(recordedRun()).replace('"recorded":{', '"recorded":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},')) as Raw
    const back = parseRun(hostile)
    expect(back.recorded).toEqual(FACTS)
    expect(({} as Raw).polluted).toBeUndefined()
    expect(Object.keys(back.recorded as object).sort()).toEqual(Object.keys(FACTS).sort())
    // A shape named as a key every object has is no id.
    expect(refused(recordedRun(withValue(['names', 0, 'shape'], '__proto__')))).toContain('"recorded.names.0.shape" was "__proto__", not the id of a shape')
  })

  it('whatever replaces a single value of the facts, the answer is a sound run or a refusal, never anything else', () => {
    const hostile: unknown[] = [null, true, false, 0, -0, -1, 1.5, 1e300, Number.MAX_SAFE_INTEGER + 2, '', ' ', 'x', '__proto__', 'a\u0000b', '9'.repeat(500), [], [[]], {}, { length: 3 }, ['cost'], { toString: 'no' }]
    const paths: Array<Array<string | number>> = []
    const walk = (value: unknown, path: Array<string | number>): void => {
      if (path.length > 0) paths.push(path)
      if (Array.isArray(value)) value.forEach((entry, index) => walk(entry, [...path, index]))
      else if (typeof value === 'object' && value !== null) for (const key of Object.keys(value)) walk((value as Raw)[key], [...path, key])
    }
    walk(FACTS, [])
    expect(paths.length).toBeGreaterThan(60)
    let opened = 0
    let turnedAway = 0
    for (const path of paths) {
      for (const value of hostile) {
        const input = recordedRun(withValue(path, value))
        let back: FactoryRun
        try {
          back = parseRun(input)
        } catch (error) {
          expect(error, path.join('.')).toBeInstanceOf(RunError)
          expect((error as RunError).message.length).toBeLessThan(700)
          turnedAway++
          continue
        }
        opened++
        // What was opened is a record that is written and read again as it is.
        const text = serializeRun(back)
        expect(parseRun(text), path.join('.')).toEqual(back)
        expect(serializeRun(parseRun(text))).toBe(text)
      }
    }
    expect(opened).toBeGreaterThan(0)
    expect(turnedAway).toBeGreaterThan(opened)
  })
})
