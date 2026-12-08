import { describe, expect, it } from 'vitest'
import { loadWords } from '../../model/factory'
import { readFactory, readRun, simulate } from '../engine'
import { lineWithReviewer } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { formatCount, formatShare, kindName, workName } from './index'

/**
 * What a piece of work is called and how a share is said (docs/design/ai-factory-spec.md, 14.1 item 10), on
 * records the engine makes; and the words of a scenario's load, which are the model's (`loadWords`).
 */

const HOUR = 3600
const DAY = 86_400

const line = lineWithReviewer()
const doc = factoryDoc(line.shapes, line.connectors)
const graph = readFactory(doc)

describe('workName: what a piece of work is called, the same in every view', () => {
  it('says what the reader’s list of pieces of work names each one', () => {
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
    const cases = readRun(run, graph).cases()
    expect(cases.length).toBeGreaterThan(20)
    for (const one of cases) expect(workName(doc, run, one.case), `piece of work ${one.number}`).toBe(one.name)
    // The kind it is now and its number in the order of entering: a ticket that became a pull request.
    const done = cases.find((one) => one.fate === 'done')
    expect(done).toBeDefined()
    expect(workName(doc, run, done?.case ?? -1)).toBe(`Pull request ${done?.number}`)
  })

  it('a start of forty with a label names the first only (3.1)', () => {
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 40, label: 'Acme, March close' }] }))
    const cases = readRun(run, graph).cases()
    expect(cases).toHaveLength(40)
    expect(workName(doc, run, cases[0].case)).toBe('Acme, March close')
    expect(cases[0].name).toBe('Acme, March close')
    const others = cases.slice(1).map((one) => workName(doc, run, one.case))
    expect(others).not.toContain('Acme, March close')
    expect(new Set(others).size).toBe(39)
    expect(others).toEqual(cases.slice(1).map((one) => one.name))
    for (const name of others) expect(name).toMatch(/^(Task|Pull request) \d+$/)
  })

  it('work that was gathered into another kind is called by what it became, as the list of work calls it', () => {
    // Three tasks gathered into one release, which a person then works on.
    const gathered = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'batch', label: 'Batch', by: 'code', gathers: 3, takes: 20, makes: 'release' },
        { id: 'out', label: 'Release manager', by: 'person', takes: 10 },
      ],
      [
        { id: 'e1', from: 'src', to: 'batch' },
        { id: 'e2', from: 'batch', to: 'out' },
      ],
    )
    const of = readFactory(gathered)
    const run = simulate(of, scenario({ starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }, { at: { node: 'src' }, when: 25 }] }))
    const cases = readRun(run, of).cases()
    expect(cases).toHaveLength(3)
    // Some of them were gathered into another: the item that entered is not the one that went on.
    expect(run.items.some((item) => item.parent === null && item.fate === 'merged')).toBe(true)
    expect(cases.map((one) => one.endedAs)).toEqual(['release', 'release', 'release'])
    expect(cases.map((one) => workName(gathered, run, one.case))).toEqual(cases.map((one) => one.name))
    expect(cases.map((one) => workName(gathered, run, one.case))).toEqual(['Release 1', 'Release 2', 'Release 3'])
  })

  it('the lead is called by the name its start gives it', () => {
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, label: 'Dark mode for the dashboard' }] }), { part: 'lead' })
    const lead = readRun(run, graph).cases().find((one) => one.lead)
    expect(lead).toBeDefined()
    expect(workName(doc, run, lead?.case ?? -1)).toBe('Dark mode for the dashboard')
  })

  it('a call, and work the record does not have, is "A piece of work"', () => {
    const run = simulate(graph, scenario(), { part: 'lead' })
    const call = run.items.find((item) => item.call)
    expect(call).toBeDefined()
    expect(workName(doc, run, call?.id ?? -1)).toBe('A piece of work')
    expect(workName(doc, run, 99_999)).toBe('A piece of work')
  })
})

describe('formatShare: a share from 0 to 1 as a whole percentage', () => {
  it('says "83%"', () => {
    expect(formatShare(0)).toBe('0%')
    expect(formatShare(0.826)).toBe('83%')
    expect(formatShare(0.3)).toBe('30%')
    expect(formatShare(1)).toBe('100%')
    expect(formatShare(Number.NaN)).toBe('–')
  })
})

describe('kindName: of a document, of a graph, of a graph’s kinds', () => {
  it('says the same whichever it is asked of', () => {
    for (const id of ['pull-request', 'task', 'model-call', 'memory', 'no-such-kind']) {
      for (const count of [1, 2]) {
        expect(kindName(graph, id, count), id).toBe(kindName(doc, id, count))
        expect(kindName(graph.kinds, id, count), id).toBe(kindName(doc, id, count))
      }
    }
    expect(kindName(graph, 'pull-request', 7)).toBe('pull requests')
    expect(kindName(graph.kinds, 'pull-request')).toBe('pull request')
    expect(kindName(graph, 'no-such-kind', 2)).toBe('tasks')
  })

  it('knows the document’s own kinds through its graph', () => {
    const own = factoryDoc(line.shapes, line.connectors)
    own.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#ffffff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const read = readFactory(own)
    expect(kindName(read, 'tax')).toBe('tax form')
    expect(kindName(read.kinds, 'tax', 3)).toBe('tax forms')
    expect(kindName(own, 'tax', 3)).toBe('tax forms')
  })
})

describe('loadWords (the model’s): what a scenario sends, as the picker and the cards say it', () => {
  it('"one piece of work"', () => {
    expect(loadWords(doc, scenario())).toBe('one piece of work')
    expect(loadWords(doc, scenario({ starts: [{ at: { node: 'tickets' }, when: 0 }] }))).toBe('one piece of work')
  })

  it('"40 at once"', () => {
    expect(loadWords(doc, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] }))).toBe('40 at once')
    // A thousand is written as every other count on the screen is (`formatCount`): the reference's "A thousand agents on a hundred computers".
    expect(loadWords(doc, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 1000 }] }))).toBe(`${formatCount(1000)} at once`)
    expect(formatCount(1000)).toBe('1,000')
  })

  it('"a stream for 5 days"', () => {
    expect(loadWords(doc, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))).toBe('a stream for 5 days')
    expect(loadWords(doc, scenario({ load: 'stream', clock: { lasts: DAY } }))).toBe('a stream for 1 day')
    expect(loadWords(doc, scenario({ load: 'stream', clock: { lasts: 3 * HOUR } }))).toBe('a stream for 3 hours')
    // Eight hours is the length of the built-in scenario, and is said as what it is.
    expect(loadWords(doc, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))).toBe('a stream for a working day')
  })

  it('"a tour"', () => {
    expect(loadWords(doc, scenario({ steps: [{ id: 't1', hops: [], say: 'The platform.' }] }))).toBe('a tour')
  })
})
