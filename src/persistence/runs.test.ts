// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENGINE_VERSION, readFactory, simulate, startSimulation } from '../factory/engine'
import type { SimulateOptions } from '../factory/engine'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { BUILT_IN_SCENARIOS } from '../model/factory'
import { marksRead } from '../model/formatMarks'
import type { ArchDocument, FactoryRun } from '../model/types'
import { FACTORY_LIMITS, LIMITS, parseDocument, parseRun, RUN_FORMAT, RUN_LIMITS, RUN_VERSION, RunError, serializeDocument, serializeRun } from '../model/validate'
import { TECH } from '../name.mjs'
import { useDoc } from '../store/docStore'
import { fileNameFor, runFileNameFor } from './fileName'
import { initPersistence, openRunFromFile, RUN_FILE_EXTENSION, saveRunToFile, shutdownPersistence } from './index'
import { answerFileInput, catchDownloads, diagram, diskFile, installPickers, jsonFile, openDocument, recordToasts, removePickers, showPage, visit } from './testing/app'
import type { Download } from './testing/app'
import { STRANGERS_NAME_ALONE, strangersName } from '../testing/strangersName'
import { at, clone, FULL, negativeZeros, paths, random } from './testing/documents'
import type { Raw } from './testing/documents'

/** A run of the AI factory as a file of its own: `parseRun`, `serializeRun`, `saveRunToFile`, `openRunFromFile`. */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** What a file that is no run is told to open instead: every ending of a run's file that is read, today's first. */
const SAVED_BY = `Open a file saved with Save run (its name ends in ${TECH.run.read.join(' or ')}).`

/** The real examples (this file's `../samples` is the stand-in the startup tests use): every one the registry lists. */
const actual = await vi.importActual<typeof import('../samples')>('../samples')
function realExamples(): Array<{ id: string; doc: ArchDocument }> {
  return actual.SAMPLES.flatMap((sample) => {
    const doc = actual.loadSample(sample.id)
    return doc ? [{ id: sample.id, doc }] : []
  })
}

/**
 * A record that uses every field a run has: a piece of work that changes kind and ends, a call that goes into a
 * diagram inside a shape and comes back, a batch that is still open; a span of each kind with every optional
 * field somewhere; two marks; totals, the totals of a shape and a check.
 */
const RUN: FactoryRun = {
  format: 'superglass-run',
  version: 1,
  id: 'r_1x2y3z',
  source: 'simulated',
  scenario: clone(FULL.factory.scenarios[0]),
  seed: 7,
  asDrawn: false,
  basis: 'f1-0123456789abcdef',
  engine: 2,
  part: 'lead',
  whatIf: { id: 'w_reviewers', name: 'A second reviewer' },
  names: { n_b: 'Reviewer', 'n_a/n_c': 'Model', e_ab: 'to review', 'n_a/e_ab': '' },
  ended: 5400,
  stopped: 'finished',
  items: [
    { id: 0, case: 0, parent: null, call: false, kinds: [[0, 'task'], [600, 'pull-request']], born: 0, ended: 5400, fate: 'done', into: null, outcome: 'approved', count: 1, label: 'tax form', cost: 1.47, tokens: 98_000, flawed: true },
    { id: 1, case: 0, parent: 0, call: true, kinds: [[30, 'model-call']], born: 30, ended: 36, fate: 'merged', into: 0, outcome: '', count: 1, cost: 0.03, tokens: 4000 },
    { id: 4, case: 4, parent: null, call: false, kinds: [[100, 'task']], born: 100, ended: null, fate: 'open', into: null, outcome: '', count: 3, cost: 0, tokens: 0 },
  ],
  spans: [
    { id: 0, item: 0, case: 0, kind: 'move', at: 'e_ab', start: 0, end: 10, back: true, step: 'st_1' },
    { id: 1, item: 0, case: 0, kind: 'wait', at: 'n_b', start: 10, end: 30, outcome: 'timedOut', lap: 1 },
    { id: 2, item: 0, case: 0, kind: 'work', at: 'n_b', start: 30, end: 600, outcome: 'approved', lap: 1, by: 'agent', cost: 1.44, tokens: 94_000 },
    { id: 3, item: 1, case: 0, kind: 'move', at: 'n_a/e_ab', start: 30, end: 31 },
    { id: 4, item: 0, case: 0, kind: 'hold', at: 'n_b', start: 31, end: 36, reason: 'answer', lap: 1 },
    { id: 5, item: 1, case: 0, kind: 'work', at: 'n_a/n_c', start: 31, end: 36, lap: 1, by: 'system', cost: 0.03, tokens: 4000, via: 'n_a/e_ab' },
    { id: 6, item: 4, case: 4, kind: 'wait', at: 'n_b', start: 100, end: 100 },
  ],
  marks: [
    { time: 60, kind: 'change', at: 'n_b', item: 0, say: 'Reviewers: 2 people, now 6' },
    { time: 90, kind: 'budget', say: 'Half of the budget is spent' },
  ],
  // Its totals count its items: two pieces of work entered, one was done and one is still open.
  totals: { ...clone(FULL.factory.kept[0].totals), started: 2, done: 1, failed: 0, dropped: 0, open: 1 },
  stations: clone(FULL.factory.kept[0].stations),
  checks: [{ check: { measure: 'leadTime', at: { node: 'n_a', diagram: 'g_inside' }, is: 'under', value: 3600, say: 'Done within the hour' }, value: 1200, passed: true }],
}

function run(): Raw {
  return clone(RUN) as unknown as Raw
}

/** What `parseRun` makes of the input: the run, or the refusal. Anything else thrown fails the test. */
function reading(input: unknown): { run: FactoryRun } | { refused: RunError } {
  try {
    return { run: parseRun(input) }
  } catch (error) {
    if (!(error instanceof RunError)) throw error
    expect(error.message).toMatch(/^This /)
    expect(error.message.length).toBeLessThan(700)
    expect(error.message).not.toMatch(/[\n\r]/)
    return { refused: error }
  }
}

function refusal(input: unknown): RunError {
  const result = reading(input)
  if (!('refused' in result)) throw new Error('The run was opened.')
  return result.refused
}

describe('serializeRun and parseRun', () => {
  it('read a run back exactly as it was, and a second pass changes nothing', () => {
    const text = serializeRun(RUN)
    const back = parseRun(text)
    expect(back).toEqual(RUN)
    expect(back).not.toBe(RUN)
    expect(back.items[0]).not.toBe(RUN.items[0])
    expect(serializeRun(back)).toBe(text)
    expect(serializeRun(parseRun(serializeRun(back)))).toBe(text)
    // As an object, and as JSON written any other way, it reads the same.
    expect(parseRun(RUN)).toEqual(RUN)
    expect(parseRun(JSON.stringify(RUN))).toEqual(RUN)
    expect(parseRun(`﻿${JSON.stringify(RUN, null, 4)}`)).toEqual(RUN)
    expect(RUN_FORMAT).toBe('superglass-run')
    expect(RUN_VERSION).toBe(1)
  })

  it('opens a run that says the new word in its format, and writes it to the same bytes', () => {
    const text = serializeRun(RUN)
    for (const mark of marksRead('run')) {
      const marked = text.replace(`"format": "${RUN_FORMAT}"`, `"format": "${mark}"`)
      expect(marked).toContain(`"format": "${mark}"`)
      const back = parseRun(marked)
      expect(back).toEqual(RUN)
      expect(serializeRun(back)).toBe(text)
      expect(parseRun({ ...clone(RUN), format: mark })).toEqual(RUN)
    }
  })

  it('write what the run was first, then its marks, items and spans, each on a line of its own', () => {
    const text = serializeRun(RUN)
    expect(text.startsWith('{\n  "format": "superglass-run",\n  "version": 1,\n  "id": "r_1x2y3z",\n  "source": "simulated",\n  "engine": 2,\n  "part": "lead",\n  "whatIf": { "id": "w_reviewers", "name": "A second reviewer" },\n  "seed": 7,\n  "asDrawn": false,\n')).toBe(true)
    expect(text.endsWith('\n  ]\n}\n')).toBe(true)
    expect(text).toContain('\n    {"id":0,"item":0,"case":0,"kind":"move","at":"e_ab","start":0,"end":10,"back":true,"step":"st_1"},\n')
    expect(text).toContain('\n    {"id":4,"case":4,"parent":null,"call":false,"kinds":[[100,"task"]],"born":100,"ended":null,"fate":"open","into":null,"outcome":"","count":3,"cost":0,"tokens":0}\n')
    expect(text).toContain('\n    {"time":90,"kind":"budget","say":"Half of the budget is spent"}\n')
    // What each shape and connector was called, one to a line, before the items that name them.
    expect(text).toContain('\n  "names": {\n    "n_b": "Reviewer",\n    "n_a/n_c": "Model",\n    "e_ab": "to review",\n    "n_a/e_ab": ""\n  },\n')
    const order = ['"scenario"', '"totals"', '"stations"', '"checks"', '"marks"', '"names"', '"items"', '"spans"'].map((key) => text.indexOf(`\n  ${key}: `))
    expect(order.every((index) => index > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // One line for each item and each span, whatever they hold.
    expect(text.split('\n').filter((line) => line.startsWith('    {"id":'))).toHaveLength(RUN.items.length + RUN.spans.length)
  })

  it('give the same text whatever order the properties were set in', () => {
    const shuffled = (value: unknown, r: ReturnType<typeof random>): unknown => {
      if (typeof value !== 'object' || value === null) return value
      if (Array.isArray(value)) return value.map((item) => shuffled(item, r))
      const keys = Object.keys(value)
      // The maps by name keep the order they were written in.
      if (!('n_b' in value) && !('approved' in value) && !('owner' in value)) keys.sort(() => r.next() - 0.5)
      return Object.fromEntries(keys.map((key) => [key, shuffled((value as Raw)[key], r)]))
    }
    const expected = serializeRun(RUN)
    const r = random(11)
    for (let i = 0; i < 20; i++) expect(serializeRun(shuffled(RUN, r) as FactoryRun)).toBe(expected)
  })

  it('leave out what the model does not define, without refusing the run', () => {
    const input = run()
    input.extra = { deep: ['whatever'] }
    at(input, 'items', 0).selected = true
    at(input, 'spans', 2).colour = 'red'
    at(input, 'marks', 0).seen = true
    at(input, 'totals').average = 3
    at(input, 'scenario').draft = true
    at(input, 'scenario', 'clock').zone = 'UTC'
    expect(parseRun(input)).toEqual(RUN)
    expect(serializeRun(input as unknown as FactoryRun)).toBe(serializeRun(RUN))
  })

  it('keep the word for how much of the run is in the record, and leave out a word that is not one', () => {
    for (const detail of ['light', 'full'] as const) {
      const made: FactoryRun = { ...clone(RUN), detail }
      const text = serializeRun(made)
      // Written with what the run was, before what it came to.
      expect(text).toContain(`\n  "stopped": "finished",\n  "detail": "${detail}",\n  "scenario": {`)
      const back = parseRun(text)
      expect(back).toEqual(made)
      expect(back.detail).toBe(detail)
      expect(serializeRun(back)).toBe(text)
    }
    // A record without the word is read as 'full' by whoever reads it; the word is not made up.
    expect('detail' in parseRun(RUN)).toBe(false)
    expect(serializeRun(RUN)).not.toContain('"detail"')
    for (const wrong of ['lite', 'LIGHT', '', 7, true, null, ['light'], { light: true }]) {
      const back = parseRun({ ...clone(RUN), detail: wrong })
      expect(back).toEqual(RUN)
      expect('detail' in back).toBe(false)
    }
    // Only what the record itself says counts: a word it merely inherits is not its own.
    const inherited = Object.assign(Object.create({ detail: 'light' }) as Raw, run())
    expect('detail' in parseRun(inherited)).toBe(false)
  })

  it('keep what a run that stopped as too big outgrew, on such a run alone, and leave out a word that is not one', () => {
    const stopped: FactoryRun = { ...clone(RUN), stopped: 'tooBig' }
    for (const outgrew of ['workingTime', 'alive', 'held', 'size'] as const) {
      const made: FactoryRun = { ...clone(stopped), outgrew }
      const text = serializeRun(made)
      expect(text).toContain(`\n  "stopped": "tooBig",\n  "outgrew": "${outgrew}",\n  "scenario": {`)
      const back = parseRun(text)
      expect(back).toEqual(made)
      expect(serializeRun(back)).toBe(text)
    }
    expect(serializeRun(stopped)).not.toContain('"outgrew"')
    for (const wrong of ['time', 'ALIVE', '', 7, true, null, ['alive']]) expect(parseRun({ ...clone(stopped), outgrew: wrong })).toEqual(stopped)
    // A run that did not stop as too big outgrew nothing, whatever its file says.
    expect(parseRun({ ...clone(RUN), outgrew: 'alive' })).toEqual(RUN)
  })

  it('read a run file longer than a diagram may be, up to the limit of a run', () => {
    // The engine lets a run grow to 1,500,000 spans, about 350 million characters: more than a diagram's file.
    expect(RUN_LIMITS.text).toBeGreaterThan(3 * LIMITS.text)
    const text = serializeRun(RUN)
    expect(parseRun(text + ' '.repeat(LIMITS.text))).toEqual(RUN)
    const error = refusal(' '.repeat(RUN_LIMITS.text + 1))
    expect(error.kind).toBe('too-large')
    expect(error.message).toBe('This is too large to be a run of a Superglass diagram.')
  })

  it('read a run that the engine worked out, a whole working day of it', () => {
    // A ticket goes to an agent, which calls a model, then to the pipeline and to a reviewer who may send it back.
    const doc = createDocument('Delivery')
    const layerId = doc.layers[0].id
    const shapes = ['new-ticket', 'agent', 'model', 'ci-pipeline', 'reviewer'].map((concept, i) => createNode({ id: `n_${i}`, layerId, concept, x: i * 300, z: 0 }))
    doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
    doc.nodes.n_4.factory = { outcomes: { approved: 0.7, changed: 0.3 }, hours: 'always' }
    doc.nodes.n_1.factory = { laps: 3 }
    const edges = [
      createEdge({ id: 'e_0', source: 'n_0', target: 'n_1' }),
      createEdge({ id: 'e_1', source: 'n_1', target: 'n_2' }),
      createEdge({ id: 'e_2', source: 'n_1', target: 'n_3' }),
      createEdge({ id: 'e_3', source: 'n_3', target: 'n_4' }),
      createEdge({ id: 'e_4', source: 'n_4', target: 'n_1' }),
    ]
    edges[1].factory = { role: 'call' }
    edges[4].factory = { on: 'changed' }
    doc.edges = Object.fromEntries(edges.map((edge) => [edge.id, edge]))
    // The document itself is one a file can hold: the run is of a factory that survives a save.
    expect(parseDocument(serializeDocument(doc))).toEqual({ doc, warnings: [], repairs: 0, kept: [] })

    // One piece of work, and the built-in working day.
    const one = { ...BUILT_IN_SCENARIOS[0], id: 's_one', name: 'One piece of work', load: 'one' as const, clock: { ...BUILT_IN_SCENARIOS[0].clock, lasts: 0 } }
    for (const scenario of [one, ...BUILT_IN_SCENARIOS]) {
      const made = simulate(readFactory(doc), scenario)
      expect(made.items.length).toBeGreaterThan(0)
      expect(made.spans.length).toBeGreaterThan(made.items.length)
      const text = serializeRun(made)
      const back = parseRun(text)
      expect(back).toEqual(clone(made))
      expect(serializeRun(back)).toBe(text)
    }
    const day = simulate(readFactory(doc), BUILT_IN_SCENARIOS[0])
    expect(day.spans.length).toBeGreaterThan(100)
    expect(Object.keys(day.stations).length).toBeGreaterThan(3)
  })

  it('refuse a run the engine has not finished working out: its totals are not yet what it came to', () => {
    const doc = createDocument('Delivery')
    const layerId = doc.layers[0].id
    const shapes = ['new-ticket', 'agent', 'reviewer'].map((concept, i) => createNode({ id: `n_${i}`, layerId, concept, x: i * 300, z: 0 }))
    doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
    doc.edges = Object.fromEntries([createEdge({ id: 'e_0', source: 'n_0', target: 'n_1' }), createEdge({ id: 'e_1', source: 'n_1', target: 'n_2' })].map((edge) => [edge.id, edge]))
    const working = startSimulation(readFactory(doc), BUILT_IN_SCENARIOS[0])
    working.advance(4 * 3600)
    expect(working.done).toBe(false)
    const entered = working.run.items.filter((item) => item.parent === null).length
    expect(entered).toBeGreaterThan(0)
    expect(refusal(serializeRun(working.run)).message).toBe(
      `This run cannot be opened: its totals say 0 pieces of work started, and ${entered} of its items entered (a run that is still being worked out has no totals yet). ` +
        'A record of a run is opened as it was written or not at all.',
    )
    // Worked out to its end, the same run is a record.
    working.advance(Infinity)
    expect(working.done).toBe(true)
    expect(parseRun(serializeRun(working.run)).totals.started).toBe(working.run.items.filter((item) => item.parent === null).length)
  })

  it('read every run the engine works out of the built-in examples: each scenario of each and the built-in one, the lead and the load, and each what-if', () => {
    // What a run file is held to is what the engine writes: items in order of id, spans in order of start,
    // nothing naming what is not there, every number a number, the part it ran, the what-if it was made with,
    // what everything was called, and no more flawed work escaped than work was done. An example or a rule of
    // the engine that broke that would make a run nobody could save, so it is found here first.
    const real = realExamples()
    let runs = 0
    let spans = 0
    let leads = 0
    let tried = 0
    for (const { id, doc } of real) {
      const graph = readFactory(doc)
      for (const scenario of [...(doc.factory?.scenarios ?? []), ...BUILT_IN_SCENARIOS]) {
        const asked: SimulateOptions[] = [{ part: 'load' }, { part: 'lead' }, ...(scenario.whatIfs ?? []).map((whatIf): SimulateOptions => ({ part: 'load', whatIf: whatIf.id }))]
        for (const options of asked) {
          const of = `${id}, ${scenario.name}, ${options.part}${options.whatIf ? `, what-if ${options.whatIf}` : ''}`
          const made = simulate(graph, scenario, options)
          const text = serializeRun(made)
          const back = parseRun(text)
          expect(serializeRun(back), of).toBe(text)
          expect(back, of).toEqual(clone(made))
          expect(back.part, of).toBe(options.part)
          expect(back.engine, of).toBe(ENGINE_VERSION)
          if (options.whatIf) {
            expect(back.whatIf?.id, of).toBe(options.whatIf)
            tried++
          }
          if (options.part === 'lead') leads++
          runs++
          spans += made.spans.length
        }
      }
    }
    // Every example ran the built-in day at least, as the load and as the lead.
    expect(runs).toBeGreaterThanOrEqual(2 * real.length)
    expect(leads).toBeGreaterThanOrEqual(real.length)
    expect(tried).toBeGreaterThan(0)
    expect(spans).toBeGreaterThan(1000)
  })
})

describe('parseRun refuses what is not a sound record of a run, with a sentence', () => {
  const refusals: Array<[what: string, input: unknown, kind: RunError['kind'], message: RegExp]> = [
    ['an empty file', '', 'empty', /it is empty/],
    ['text that is not JSON', 'hello', 'not-json', /not valid JSON/],
    ['a list', [], 'not-a-run', /expected a run, found a list/],
    ['null', null, 'not-a-run', /expected a run/],
    ['an object without the marker', { items: [] }, 'not-a-run', /a run's "format" marker/],
    ['a diagram', serializeDocument(diagram()), 'not-a-run', /^This is a Superglass diagram, not a run of one\. Open it with File, Open\.$/],
    ['a newer version', { ...clone(RUN), version: 2 }, 'newer', /newer version of Superglass \(format version 2/],
    ['no version', { ...clone(RUN), version: undefined }, 'unsound', /its format version was empty, not 1/],
    ['a version as text', { ...clone(RUN), version: '1' }, 'unsound', /its format version was "1", not 1/],
  ]
  it.each(refusals)('%s', (_what, input, kind, message) => {
    const error = refusal(input)
    expect(error.kind).toBe(kind)
    expect(error.message).toMatch(message)
  })

  it('says of a diagram of either mark that it is a diagram, not a run of one', () => {
    for (const mark of marksRead('drawing')) {
      const error = refusal({ ...(JSON.parse(serializeDocument(diagram())) as object), format: mark })
      expect([error.kind, error.message]).toEqual(['not-a-run', 'This is a Superglass diagram, not a run of one. Open it with File, Open.'])
    }
  })

  it('refuses a file with no mark of a run in a sentence that names the key and no word', () => {
    const SENTENCE = 'This is not a run of a Superglass diagram: it does not carry a run\'s "format" marker.'
    expect([{ items: [] }, { format: 'excalidraw', items: [] }].map((input) => refusal(input).message)).toEqual([SENTENCE, SENTENCE])
  })

  const NO_TIME = 'not a time from 0 to 31622400 seconds (a run lasts a year at most)'
  const flaws: Array<[what: string, damage: (input: Raw) => void, message: string]> = [
    ['a time that is not a number', (r) => (at(r, 'spans', 2).end = Number.NaN), `its "spans.2.end" was NaN, ${NO_TIME}`],
    ['a number written as text', (r) => (at(r, 'items', 0).cost = '1.47'), 'its "items.0.cost" was "1.47", not a number from 0 to 1000000000000000'],
    ['a negative time', (r) => (r.ended = -1), `its "ended" was -1, ${NO_TIME}`],
    // Times: a run lasts a year at most, so no moment of a record is later than that (what reads a record walks its days).
    ['a run said to have lasted 32 million years', (r) => (r.ended = 1e15), `its "ended" was 1000000000000000, ${NO_TIME}`],
    ['a run one second longer than a year', (r) => (r.ended = FACTORY_LIMITS.seconds + 1), `its "ended" was 31622401, ${NO_TIME}`],
    ['a span that goes on for three million years', (r) => (at(r, 'spans', 6).end = 1e14), `its "spans.6.end" was 100000000000000, ${NO_TIME}`],
    ['a span that starts after any run has ended', (r) => Object.assign(at(r, 'spans', 6), { start: 4e7, end: 4e7 }), `its "spans.6.start" was 40000000, ${NO_TIME}`],
    ['an item born after any run has ended', (r) => (at(r, 'items', 2).born = 4e7), `its "items.2.born" was 40000000, ${NO_TIME}`],
    ['an item that ended after any run has', (r) => (at(r, 'items', 0).ended = 1e15), `its "items.0.ended" was 1000000000000000, ${NO_TIME}`],
    ['an item that became something after any run has ended', (r) => ((at(r, 'items', 0).kinds as unknown[])[1] = [1e12, 'pull-request']), 'its "items.0.kinds.1" was a list, not a time and a kind of work'],
    ['a mark at a time no run reaches', (r) => (at(r, 'marks', 0).time = 1e12), `its "marks.0.time" was 1000000000000, ${NO_TIME}`],
    ['a span that ends before it starts', (r) => (at(r, 'spans', 1).end = 5), 'its "spans.1.end" was 5, before its start (10)'],
    ['a span of no known kind', (r) => (at(r, 'spans', 0).kind = 'teleport'), 'its "spans.0.kind" was "teleport", which is not allowed'],
    ['a span that names no item of the run', (r) => (at(r, 'spans', 3).item = 9), 'its span 3 names item 9, which is not in it'],
    ['an item whose parent is not in the run', (r) => (at(r, 'items', 1).parent = 2), 'its item 1 names item 2, which is not in it'],
    ['items out of order', (r) => (at(r, 'items', 2).id = 1), 'its items are not in order of id (item 1 comes after item 1)'],
    ['spans out of order', (r) => Object.assign(at(r, 'spans', 4), { start: 20, end: 36 }), 'its spans are not in order of start (span 4 starts at 20, before the one in front of it)'],
    ['an item id that is not a whole number', (r) => (at(r, 'items', 0).id = 0.5), 'its "items.0.id" was 0.5, not a whole number from 0 up'],
    ['a missing list', (r) => delete r.spans, 'its "spans" is missing'],
    ['a list that is not one', (r) => (r.items = { 0: {} }), 'its "items" was an object, not a list'],
    ['an entry that is not an object', (r) => ((r.marks as unknown[])[1] = 'done'), 'its "marks.1" was "done", not an object'],
    ['a missing field', (r) => delete at(r, 'items', 1).fate, 'its "items.1.fate" is missing'],
    ['a shape named in no usable way', (r) => (at(r, 'spans', 0).at = 'n a/<b>'), 'its "spans.0.at" was "n a/<b>", not the id of a shape or a connector of a run'],
    ['totals that are not all there', (r) => delete at(r, 'totals', 'time').inLine, 'its "totals.time.inLine" is missing'],
    ['a flag that is not one', (r) => (r.asDrawn = 'no'), 'its "asDrawn" was "no", not true or false'],
    ['an unknown way of stopping', (r) => (r.stopped = 'bored'), 'its "stopped" was "bored", which is not allowed'],
    ['a scenario that would need repair', (r) => (at(r, 'scenario', 'clock').day = 9), 'its scenario is not as a scenario is written (Scenario "s_main": "clock.day" was 9, limited to 6)'],
    ['no scenario', (r) => delete r.scenario, 'its "scenario" is missing'],
    ['a check that cannot be read', (r) => (at(r, 'checks', 0, 'check').measure = 'speed'), 'its "checks.0.check" cannot be used: its measure was "speed", which is not allowed'],
    ['a kind of work that is not an id', (r) => ((at(r, 'items', 0).kinds as unknown[])[0] = [0, 'no such kind!']), 'its "items.0.kinds.0" was a list, not a time and a kind of work'],
    ['a lap that is not a whole number', (r) => (at(r, 'spans', 1).lap = 2.5), 'its "spans.1.lap" was 2.5, not a whole number from 1 up'],
    ['a lap before the first', (r) => (at(r, 'spans', 2).lap = 0), 'its "spans.2.lap" was 0, not a whole number from 1 up'],
    ['an item that stands for no work', (r) => (at(r, 'items', 0).count = 0), 'its "items.0.count" was 0, not a whole number from 1 up'],
    ['an item that stands for half a piece of work', (r) => (at(r, 'items', 2).count = 2.5), 'its "items.2.count" was 2.5, not a whole number from 1 up'],
  ]
  it.each(flaws)('%s', (_what, damage, message) => {
    const input = run()
    damage(input)
    const error = refusal(input)
    expect(error.kind).toBe('unsound')
    expect(error.message).toBe(`This run cannot be opened: ${message}. A record of a run is opened as it was written or not at all.`)
    // The same damage arriving as text. (JSON cannot say NaN: it writes null, which is "missing".)
    expect(refusal(JSON.stringify(input)).kind).toBe('unsound')
  })

  // Every value sound by itself, and the record still does not hold together.
  const apart: Array<[what: string, damage: (input: Raw) => void, message: string]> = [
    ['every span given the id 0', (r) => (r.spans as Raw[]).forEach((span) => (span.id = 0)), 'two of its spans have the id 0'],
    ['two spans with one id', (r) => (at(r, 'spans', 5).id = 2), 'two of its spans have the id 2'],
    ['an item that ended before it was born', (r) => Object.assign(at(r, 'items', 0), { born: 5000, ended: 5 }), 'its item 0 ended at 5, before it was born (5000)'],
    ['a run that ended before its work did', (r) => (r.ended = 0), 'its item 0 became "pull-request" at 600, after the run ended (0)'],
    ['an item that ended after the run did', (r) => (r.ended = 700), 'its item 0 ended at 5400, after the run ended (700)'],
    ['an item born after the run ended', (r) => Object.assign(at(r, 'items', 2), { born: 6000, kinds: [[0, 'task']] }), 'its item 4 was born at 6000, after the run ended (5400)'],
    ['a span that goes on after the run ended', (r) => (at(r, 'spans', 2).end = 5401), 'its span 2 ends at 5401, after the run ended (5400)'],
    ['a mark after the run ended', (r) => (at(r, 'marks', 1).time = 6000), 'one of its marks is at 6000, after the run ended (5400)'],
    ['work that ended and does not say when', (r) => (at(r, 'items', 0).ended = null), 'its item 0 ended as "done" and does not say when'],
    ['open work that says when it ended', (r) => (at(r, 'items', 2).ended = 200), 'its item 4 is still open and says it ended at 200'],
    ['an item that is its own parent', (r) => (at(r, 'items', 0).parent = 0), 'its item 0 says it came from item 0, which was not there before it'],
    ['an item that came from a later one', (r) => (at(r, 'items', 1).parent = 4), 'its item 1 says it came from item 4, which was not there before it'],
    ['an item merged into itself', (r) => (at(r, 'items', 1).into = 1), 'its item 1 became part of itself'],
    ['two items merged into each other', (r) => Object.assign(at(r, 'items', 0), { fate: 'merged', into: 1 }), 'its item 0 became part of itself, by way of the items it was merged into'],
    ['an item merged into nothing', (r) => (at(r, 'items', 1).into = null), 'its item 1 was merged and does not say into which item'],
    ['an item that became part of another and was not merged', (r) => (at(r, 'items', 0).into = 4), 'its item 0 names item 4 as what it became part of, and ended as "done", not merged'],
    ['an item that was never of any kind', (r) => (at(r, 'items', 0).kinds = []), 'its item 0 does not say what kind of work it was'],
    ['an item whose kinds go back in time', (r) => (at(r, 'items', 0).kinds = [[600, 'task'], [0, 'pull-request']]), 'its item 0 lists what it was out of order of time'],
    ['a span of another piece of work than its item', (r) => (at(r, 'spans', 6).case = 0), 'its span 6 says it is of the piece of work 0, and its item 4 is of 4'],
    ['totals that count 999 done of 2 pieces of work', (r) => (at(r, 'totals').done = 999), 'its totals do not add up: of 2 pieces of work, 999 done, 0 failed, 0 dropped and 1 open'],
    ['totals that start more work than entered', (r) => Object.assign(at(r, 'totals'), { started: 10, done: 9 }), 'its totals say 10 pieces of work started, and 2 of its items entered'],
  ]
  it.each(apart)('a record that does not hold together: %s', (_what, damage, message) => {
    const input = run()
    damage(input)
    const error = refusal(input)
    expect(error.kind).toBe('unsound')
    expect(error.message).toBe(`This run cannot be opened: ${message}. A record of a run is opened as it was written or not at all.`)
    expect(refusal(JSON.stringify(input)).message).toBe(error.message)
  })

  it('takes a run that lasted exactly a year, and one that took no time at all', () => {
    const year = run()
    year.ended = FACTORY_LIMITS.seconds
    Object.assign(at(year, 'items', 0), { ended: FACTORY_LIMITS.seconds })
    Object.assign(at(year, 'spans', 6), { start: FACTORY_LIMITS.seconds, end: FACTORY_LIMITS.seconds })
    expect(parseRun(year).ended).toBe(31_622_400)
    const nothing = run()
    Object.assign(nothing, { ended: 0, items: [], spans: [], marks: [] })
    // Nothing started, so nothing was done and nothing escaped.
    Object.assign(at(nothing, 'totals'), { started: 0, done: 0, open: 0, escaped: 0 })
    expect(parseRun(nothing).items).toEqual([])
  })

  it('whatever replaces a single value, the answer is a sound run or a refusal, never anything else', () => {
    const WRONG: unknown[] = [null, 'garbage', '', 12345, -1, 0.5, Number.NaN, true, [], [1, 'two'], {}, { nested: { deep: 1 } }, '__proto__']
    let opened = 0
    let refused = 0
    for (const path of paths(RUN)) {
      for (const wrong of WRONG) {
        const input = run()
        at(input, ...path.slice(0, -1))[path[path.length - 1]] = wrong
        const result = reading(input)
        if ('refused' in result) refused++
        else {
          opened++
          // What was opened is a fixed point: written and read again it is the same.
          expect(parseRun(serializeRun(result.run))).toEqual(result.run)
        }
      }
    }
    expect(refused).toBeGreaterThan(1500)
    expect(opened).toBeGreaterThan(100)
  })

  it('reads negative zero as zero wherever a number of the record stands, or refuses the record: what is in memory is what the file gives back', () => {
    // A file writes -0 as "0". The numbers an item and a span go by, the piece of work they belong to and an
    // item's parent are whole numbers from 0 up, read by a reader of their own: they are held to it too.
    const numbers = paths(RUN).filter((path) => typeof at(RUN, ...path) === 'number')
    const opened: string[] = []
    for (const path of numbers) {
      const where = path.join('.')
      const input = run()
      at(input, ...path.slice(0, -1))[path[path.length - 1]] = -0
      const result = reading(input)
      if ('refused' in result) continue
      opened.push(where)
      expect(negativeZeros(result.run), where).toEqual([])
      expect(parseRun(serializeRun(result.run)), where).toEqual(result.run)
    }
    for (const where of ['items.0.id', 'items.0.case', 'spans.0.id', 'spans.0.item', 'spans.0.case', 'scenario.steps.0.shot.position.0']) expect(opened).toContain(where)
    // And how many starts a person sent while watching.
    const sent = run()
    sent.sent = -0
    expect(Object.is(parseRun(sent).sent, 0)).toBe(true)
  })

  it('is not fooled by prototype-polluting keys or by what is only inherited', () => {
    const text = JSON.stringify(RUN)
      .replace('{"format"', '{"__proto__":{"polluted":"yes"},"format"')
      .replace('"items":[{', '"items":[{"__proto__":{"polluted":"yes"},')
    expect(parseRun(text)).toEqual(RUN)
    expect(({} as Raw).polluted).toBeUndefined()
    expect(refusal(JSON.stringify(RUN).replace('"stations":{', '"stations":{"__proto__":{"arrived":1},')).message).toMatch(/"stations" names "__proto__"/)
    expect(refusal(Object.create(clone(RUN))).kind).toBe('not-a-run')

    const trap = Object.defineProperty(run(), 'spans', {
      enumerable: true,
      get: () => {
        throw new Error('boom')
      },
    })
    const error = refusal(trap)
    expect(error.kind).toBe('unreadable')
    expect(error.message).toBe('This run could not be read (boom).')
  })
})

describe('a run as a file', () => {
  let toasts: ReturnType<typeof recordToasts>
  let downloads: Download[]

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    visit()
    initPersistence()
    toasts = recordToasts()
    downloads = catchDownloads()
  })

  afterEach(() => {
    shutdownPersistence()
    toasts.stop()
    removePickers()
    Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
    vi.restoreAllMocks()
    showPage()
  })

  it('is named after the scenario it ran', () => {
    expect(RUN_FILE_EXTENSION).toBe('.superglass-run.json')
    expect(runFileNameFor('Ticket to merged pull request')).toBe('Ticket to merged pull request.superglass-run.json')
    expect(runFileNameFor('What if: CI is red?')).toBe('What if CI is red.superglass-run.json')
    expect(runFileNameFor('A working day.superglass-run.json')).toBe('A working day.superglass-run.json')
    expect(runFileNameFor('  ')).toBe('Untitled run.superglass-run.json')
    expect(runFileNameFor('con')).toBe('con run.superglass-run.json')
    expect(runFileNameFor('Monday.json')).toBe('Monday.superglass-run.json')
    // Each sort of file takes off its own extension only: a diagram's name is not a run's, nor the other way.
    expect(runFileNameFor('Payments.superglass.json')).toBe('Payments.superglass.superglass-run.json')
    expect(fileNameFor('draft.superglass-run.json')).toBe('draft.superglass-run.superglass.json')
    // Windows reads everything before the first dot as a device's name: Save tells it as an export does.
    expect(fileNameFor('NUL.superglass-run.json')).toBe('Diagram NUL.superglass-run.superglass.json')
    expect(fileNameFor('Draft.SUPERGLASS-RUN.JSON')).toBe('Draft.SUPERGLASS-RUN.superglass.json')
  })

  it('is downloaded where the browser can only download, and says so', async () => {
    const before = openDocument()
    expect(await saveRunToFile(RUN)).toBe(true)
    expect(downloads).toHaveLength(1)
    expect(downloads[0].name).toBe('Ticket to merged pull request.superglass-run.json')
    expect(await downloads[0].text()).toBe(serializeRun(RUN))
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Downloaded “Ticket to merged pull request.superglass-run.json”.', tone: 'success' })])
    // Saving a run is not saving the diagram: the diagram is as it was, changes and all.
    expect(openDocument()).toBe(before)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('says the name of the download between marks that the name cannot close: it is made of the scenario’s name, which may be a stranger’s words', async () => {
    await saveRunToFile({ ...RUN, scenario: { ...RUN.scenario, name: 'Plan. A sentence ”of its own“' } })
    expect(toasts.messages()).toEqual(['Downloaded “Plan. A sentence ’of its own‘.superglass-run.json”.'])
  })

  it('names the file in each of its three sentences by its name cut, on one line and between quotation marks, where a stranger laid marks that turn the words and break the line in a name of the greatest length', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const file = diskFile(strangersName('.superglass-run.json'))
    installPickers({ save: file.handle })
    await saveRunToFile(RUN)
    file.failWith = 'NotAllowedError'
    await saveRunToFile(RUN)
    file.failWith = 'NoModificationAllowedError'
    await saveRunToFile(RUN)
    expect(toasts.messages()).toEqual([
      `Saved ${STRANGERS_NAME_ALONE}.`,
      `${STRANGERS_NAME_ALONE} was not changed. Save the run again to choose where it goes.`,
      `${STRANGERS_NAME_ALONE} could not be written, so the run was downloaded as “Ticket to merged pull request.superglass-run.json” instead.`,
    ])
  })

  it('is written to the place the person picks, where the browser has such a dialog', async () => {
    const file = diskFile('Monday.superglass-run.json')
    const { save } = installPickers({ save: file.handle })
    expect(await saveRunToFile(RUN)).toBe(true)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: `${[TECH.word, ...TECH.earlier][TECH.browserPrefix.read.indexOf(TECH.browserPrefix.written)]}-run`, suggestedName: 'Ticket to merged pull request.superglass-run.json' }))
    expect(file.writes).toEqual([serializeRun(RUN)])
    expect(downloads).toHaveLength(0)
    expect(toasts.messages()).toEqual(['Saved “Monday.superglass-run.json”.'])

    // Dismissing the dialog is a decision: nothing is written and nothing is said.
    installPickers({ save: null })
    expect(await saveRunToFile(RUN)).toBe(false)
    expect(downloads).toHaveLength(0)
    expect(toasts.messages()).toEqual(['Saved “Monday.superglass-run.json”.'])
  })

  it('is not saved when it would not open again', async () => {
    const broken = clone(RUN)
    broken.spans[2].end = Number.NaN
    expect(await saveRunToFile(broken)).toBe(false)
    expect(downloads).toHaveLength(0)
    expect(toasts.all).toEqual([expect.objectContaining({ tone: 'error' })])
    expect(toasts.messages()[0]).toMatch(/^The run could not be saved\. This run cannot be opened: its "spans\.2\.end" is missing\./)
  })

  it('is not saved, and says so, when its text is more than the browser can hold in one piece', async () => {
    // What a run far past the engine's limits does to `serializeRun`: the text cannot be made at all.
    const huge = Object.defineProperty(clone(RUN), 'marks', {
      enumerable: true,
      get: () => {
        throw new RangeError('Invalid string length')
      },
    })
    expect(await saveRunToFile(huge)).toBe(false)
    expect(downloads).toHaveLength(0)
    expect(toasts.all).toEqual([
      expect.objectContaining({
        tone: 'error',
        message: 'This run is too long to be saved: its file would be more than the 524 million characters a run file may be. Run a shorter scenario, or one with less work in it.',
      }),
    ])
  })

  it('opens as the run it was, given a file or picked by the person', async () => {
    const before = openDocument()
    expect(await openRunFromFile(jsonFile('Monday.superglass-run.json', serializeRun(RUN)))).toEqual(RUN)

    const input = answerFileInput(jsonFile('Monday.superglass-run.json', serializeRun(RUN)))
    expect(await openRunFromFile()).toEqual(RUN)
    expect(input).toHaveBeenCalledTimes(1)

    const file = diskFile('Monday.superglass-run.json', JSON.stringify(RUN))
    installPickers({ open: file.handle })
    expect(await openRunFromFile()).toEqual(RUN)
    // Opening a run says nothing by itself and leaves the diagram alone: what is done with it is the caller's.
    expect(toasts.messages()).toEqual([])
    expect(openDocument()).toBe(before)
  })

  it('says a file that is no run by its name between quotation marks that the name cannot close: a mark in it that closes a quotation, or opens one anew, is said as the single mark', async () => {
    expect(await openRunFromFile(jsonFile('first” second “third.txt', 'hello'))).toBeNull()
    expect(toasts.messages()).toEqual([`“first’ second ‘third.txt” is not a run of a Superglass diagram. ${SAVED_BY}`])
  })

  it('answers null, with a toast that says why, for a file that is not a sound run', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = run()
    at(broken, 'spans', 3).item = 9
    const cases: Array<[file: File, message: string]> = [
      [jsonFile('Monday.superglass-run.json', JSON.stringify(broken)), 'Could not open “Monday.superglass-run.json”. This run cannot be opened: its span 3 names item 9, which is not in it. A record of a run is opened as it was written or not at all.'],
      [jsonFile('Payments.superglass.json', serializeDocument(diagram())), 'Could not open “Payments.superglass.json”. This is a Superglass diagram, not a run of one. Open it with File, Open.'],
      [jsonFile('notes.txt', 'hello'), `“notes.txt” is not a run of a Superglass diagram. ${SAVED_BY}`],
      [jsonFile('empty.json', ''), `“empty.json” is empty, so there is no run in it. ${SAVED_BY}`],
      [jsonFile(`invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`, 'hello'), `“invoicegpj.exe ${'a'.repeat(64)}…” is not a run of a Superglass diagram. ${SAVED_BY}`],
    ]
    for (const [file, message] of cases) {
      expect(await openRunFromFile(file)).toBeNull()
      expect(toasts.all.at(-1)).toEqual(expect.objectContaining({ message, tone: 'error' }))
    }
    // No file picked: nothing opened, nothing said.
    const said = toasts.all.length
    answerFileInput(null)
    expect(await openRunFromFile()).toBeNull()
    expect(toasts.all).toHaveLength(said)
  })
})
