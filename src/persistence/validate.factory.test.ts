import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { BUILT_IN_SCENARIOS, workKind } from '../model/factory'
import type { ArchDocument, FactoryDoc, RunSummary, Scenario } from '../model/types'
import { marksPattern, marksRead, markWritten } from '../model/formatMarks'
import { cleanText, DocumentError, FACTORY_LIMITS, isFactName, isOutcomeName, parseDocument, serializeDocument } from '../model/validate'
import { countingList } from '../testing/countingList'
import { at, clone, expectSound, full, FULL, problems } from './testing/documents'
import type { Raw } from './testing/documents'
import OLD_DELIVERY from './testing/old/dev-workflow.arch3d.json?raw'
import OLD_KITCHEN from './testing/old/kitchen.arch3d.json?raw'
import OLD_TINY from './testing/old/tiny.arch3d.json?raw'

/**
 * `parseDocument` and `serializeDocument` on the AI factory parts of a document (docs/design/ai-factory-core.md,
 * 2.5): the run properties of a shape and of a connector, and the document's scenarios, kinds of work, office
 * hours and kept runs. The sweeps of the other files (every value replaced, every property removed, unknown
 * properties, fuzz) go through these parts too, since the complete fixture has them; here are the rules one by one.
 */

const YEAR = 366 * 86_400

/** The complete fixture with one value replaced: what became of it, and the warnings. */
function withValue(path: (string | number)[], value: unknown) {
  const input = full()
  const key = path[path.length - 1]
  at(input, ...path.slice(0, -1))[key] = value
  const result = expectSound(input)
  let found: unknown = result.doc
  for (const step of path) found = (found as Raw | undefined)?.[step]
  return { value: found, warnings: result.warnings }
}

/** The scenario of the complete fixture, as a fresh copy to change. */
function scenario(input: Raw): Raw {
  return at(input, 'factory', 'scenarios', 0)
}

describe('parseDocument holds run properties to their limits', () => {
  const shape = ['nodes', 'n_a', 'factory']
  const connector = ['edges', 'e_ab', 'factory']
  const main = ['factory', 'scenarios', 0]
  const clamps: Array<[path: (string | number)[], value: unknown, expected: unknown, warning: string]> = [
    // Times: 0 to a year.
    [[...shape, 'takes'], -5, 0, 'Shape "n_a": "factory.takes" was -5, raised to 0.'],
    [[...shape, 'takes'], 1e9, YEAR, `Shape "n_a": "factory.takes" was 1000000000, limited to ${YEAR}.`],
    [[...shape, 'patience'], YEAR + 1, YEAR, `Shape "n_a": "factory.patience" was ${YEAR + 1}, limited to ${YEAR}.`],
    [[...shape, 'every'], -0.5, 0, 'Shape "n_a": "factory.every" was -0.5, raised to 0.'],
    [[...main, 'clock', 'lasts'], 1e12, YEAR, `Scenario "s_main": "clock.lasts" was 1000000000000, limited to ${YEAR}.`],
    [[...main, 'starts', 0, 'when'], -1, 0, 'Scenario "s_main", start 1: "when" was -1, raised to 0.'],
    [[...main, 'changes', 0, 'until'], 4e7, YEAR, `Scenario "s_main", change 1: "until" was 40000000, limited to ${YEAR}.`],
    [[...main, 'changes', 0, 'set', 'takes'], -1, 0, 'Scenario "s_main", change 1: "set.takes" was -1, raised to 0.'],
    // Shares: 0 to 1.
    [[...shape, 'varies'], 2, 1, 'Shape "n_a": "factory.varies" was 2, limited to 1.'],
    [[...shape, 'fails'], -0.1, 0, 'Shape "n_a": "factory.fails" was -0.1, raised to 0.'],
    [[...shape, 'outcomes', 'approved'], 1.5, 1, 'Shape "n_a": "factory.outcomes": the outcome "approved" was 1.5, limited to 1.'],
    [[...connector, 'share'], 5, 1, 'Connector "e_ab": "factory.share" was 5, limited to 1.'],
    [[...connector, 'share'], -1, 0, 'Connector "e_ab": "factory.share" was -1, raised to 0.'],
    // Workers: 0 to 100,000.
    [[...shape, 'workers'], 250_000, 100_000, 'Shape "n_a": "factory.workers" was 250000, limited to 100000.'],
    [[...shape, 'workers'], -1, 0, 'Shape "n_a": "factory.workers" was -1, raised to 0.'],
    // `times`: 0 to 1,000.
    [[...connector, 'times'], 5000, 1000, 'Connector "e_ab": "factory.times" was 5000, limited to 1000.'],
    [[...connector, 'times'], -2, 0, 'Connector "e_ab": "factory.times" was -2, raised to 0.'],
    // The clock and the office hours.
    [[...main, 'clock', 'day'], 9, 6, 'Scenario "s_main": "clock.day" was 9, limited to 6.'],
    [[...main, 'clock', 'hour'], 30, 24, 'Scenario "s_main": "clock.hour" was 30, limited to 24.'],
    [['factory', 'office', 'to'], 25, 24, 'AI factory: "office.to" was 25, limited to 24.'],
    // The same in a diagram inside a shape.
    [['diagrams', 'g_inside', 'nodes', 'n_c', 'factory', 'workers'], 1e9, 100_000, 'Shape "n_c" in diagram "g_inside": "factory.workers" was 1000000000, limited to 100000.'],
  ]
  it.each(clamps)('clamps %j = %j to %j', (path, value, expected, warning) => {
    const result = withValue(path, value)
    expect(result.value).toBe(expected)
    expect(result.warnings).toEqual([warning])
  })

  it('keeps the limits themselves, and everything inside them, without a word', () => {
    for (const [path, value] of [
      [[...shape, 'takes'], YEAR],
      [[...shape, 'takes'], 0],
      [[...shape, 'workers'], 100_000],
      [[...shape, 'varies'], 1],
      [[...connector, 'times'], 1000],
      [[...connector, 'share'], 0],
    ] as Array<[(string | number)[], number]>) {
      expect(withValue(path, value)).toEqual({ value, warnings: [] })
    }
  })

  it('rounds a fraction where a count is meant, as the operations hold them to whole numbers, and says so', () => {
    const rounds: Array<[path: (string | number)[], value: unknown, expected: number, warning: string]> = [
      [[...shape, 'workers'], 2.5, 3, 'Shape "n_a": "factory.workers" was 2.5, rounded to 3.'],
      [[...shape, 'holds'], 1.5, 2, 'Shape "n_a": "factory.holds" was 1.5, rounded to 2.'],
      [[...shape, 'gathers'], 2.25, 2, 'Shape "n_a": "factory.gathers" was 2.25, rounded to 2.'],
      [[...shape, 'laps'], 0.5, 1, 'Shape "n_a": "factory.laps" was 0.5, rounded to 1.'],
      [[...connector, 'times'], 2.5, 3, 'Connector "e_ab": "factory.times" was 2.5, rounded to 3.'],
      [[...main, 'starts', 0, 'count'], 1.5, 2, 'Scenario "s_main", start 1: "count" was 1.5, rounded to 2.'],
      [[...main, 'clock', 'day'], 2.5, 3, 'Scenario "s_main": "clock.day" was 2.5, rounded to 3.'],
      [[...main, 'clock', 'seed'], 1.5, 2, 'Scenario "s_main": "clock.seed" was 1.5, rounded to 2.'],
      [[...main, 'clock', 'seed'], -1.5, -1, 'Scenario "s_main": "clock.seed" was -1.5, rounded to -1.'],
      [[...main, 'changes', 0, 'set', 'workers'], 6.4, 6, 'Scenario "s_main", change 1: "set.workers" was 6.4, rounded to 6.'],
      // 0 says "no limit": what was more than nothing does not become that.
      [[...shape, 'workers'], 0.2, 1, 'Shape "n_a": "factory.workers" was 0.2, rounded to 1.'],
      [[...shape, 'laps'], 0.01, 1, 'Shape "n_a": "factory.laps" was 0.01, rounded to 1.'],
      // Written as text, and past the limit: one repair, the one that matters most.
      [[...shape, 'workers'], '2.5', 3, 'Shape "n_a": "factory.workers" was 2.5, rounded to 3.'],
      [[...shape, 'workers'], 100_000.5, 100_000, 'Shape "n_a": "factory.workers" was 100000.5, limited to 100000.'],
    ]
    for (const [path, value, expected, warning] of rounds) {
      const result = withValue(path, value)
      expect(result.value, warning).toBe(expected)
      expect(result.warnings).toEqual([warning])
    }
    // A time, a share, money and the hour of the day are measures: a fraction of one is what it says.
    for (const [path, value] of [
      [[...shape, 'takes'], 0.25],
      [[...shape, 'varies'], 0.35],
      [[...shape, 'cost'], 0.004],
      [[...connector, 'share'], 0.5],
      [[...main, 'clock', 'hour'], 9.75],
      [['factory', 'office', 'from'], 8.5],
    ] as Array<[(string | number)[], number]>) {
      expect(withValue(path, value)).toEqual({ value, warnings: [] })
    }
  })

  it('keeps each of the hours a shape may keep, "closed" among them (a fault, a kill switch)', () => {
    for (const hours of ['always', 'office', 'closed']) {
      const input = full()
      at(input, ...shape).hours = hours
      const { doc, warnings } = parseDocument(input)
      expect(warnings).toEqual([])
      expect(doc.nodes.n_a.factory?.hours).toBe(hours)
      // The kit's own statement of what a valid document is agrees.
      expect(problems(doc)).toEqual([])
    }
    expect(withValue([...shape, 'hours'], 'sometimes')).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory.hours" was "sometimes", which is not allowed; ignored.'] })
  })

  it('leaves out a run property that is not what the field takes, and says which', () => {
    expect(withValue([...shape, 'role'], 'boss')).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory.role" was "boss", which is not allowed; ignored.'] })
    expect(withValue([...shape, 'workers'], 'many')).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory.workers" was "many", not a usable number; ignored.'] })
    expect(withValue([...shape, 'takes'], Number.NaN)).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory.takes" was NaN, not a usable number; ignored.'] })
    expect(withValue([...shape, 'joins'], 'maybe')).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory.joins" was "maybe", not true or false; ignored.'] })
    expect(withValue([...connector, 'role'], 'work')).toEqual({ value: undefined, warnings: ['Connector "e_ab": "factory.role" was "work", which is not allowed; ignored.'] })
    expect(withValue([...connector, 'on'], 'not-a-name!')).toEqual({ value: undefined, warnings: ['Connector "e_ab": "factory.on" was "not-a-name!", not the name of an outcome; ignored.'] })
    expect(withValue(['nodes', 'n_a', 'factory'], 'fast')).toEqual({ value: undefined, warnings: ['Shape "n_a": "factory" was "fast", not an object; ignored.'] })
    // '' is a value of its own: the work leaves as it came, any outcome that is not bad.
    expect(withValue([...shape, 'makes'], '')).toEqual({ value: '', warnings: [] })
    expect(withValue([...connector, 'on'], '')).toEqual({ value: '', warnings: [] })
    expect(withValue([...connector, 'carries'], '')).toEqual({ value: '', warnings: [] })
  })

  it('keeps only the run properties that were set, an empty set of them included', () => {
    const input = full()
    at(input, 'nodes', 'n_a').factory = { workers: 6 }
    at(input, 'nodes', 'n_b').factory = {}
    at(input, 'edges', 'e_ab').factory = { role: 'uses' }
    delete at(input, 'nodes', 'n_art').factory
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_a.factory).toEqual({ workers: 6 })
    expect(doc.nodes.n_b.factory).toEqual({})
    expect(doc.edges.e_ab.factory).toEqual({ role: 'uses' })
    expect(doc.nodes.n_art).not.toHaveProperty('factory')
  })
})

describe('parseDocument reads outcomes and facts by name', () => {
  it('takes a name of 1 to 24 letters, digits or spaces that starts with a letter, in any script', () => {
    for (const name of ['a', 'approved', 'timedOut', 'needs work 2', 'אושר', '通过', 'x'.repeat(24)]) {
      expect(isOutcomeName(name), name).toBe(true)
      expect(withValue(['nodes', 'n_a', 'factory', 'outcomes'], { [name]: 0.5 })).toEqual({ value: { [name]: 0.5 }, warnings: [] })
    }
  })

  it('leaves out an outcome whose name is anything else, and says so', () => {
    const bad = ['', '2fast', ' spaced', 'has-dash', 'under_score', 'dot.ted', 'x'.repeat(25), 'y'.repeat(200), 'a\nb', '__proto__']
    for (const name of bad) {
      expect(isOutcomeName(name), name).toBe(false)
      const written = JSON.parse(`{ "passed": 0.9, ${JSON.stringify(name)}: 0.1 }`)
      const { value, warnings } = withValue(['nodes', 'n_a', 'factory', 'outcomes'], written)
      expect(value).toEqual({ passed: 0.9 })
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/^Shape "n_a": "factory\.outcomes": ignored the outcome ".*", whose name is not 1 to 24 letters, digits or spaces that start with a letter\.$/)
      expect(warnings[0].length).toBeLessThan(200)
    }
  })

  it('leaves out an outcome named as every object already is, and gives that as the reason', () => {
    // Letters only, so the rule about letters is not why: outcomes are keys of a map, and these are taken.
    for (const name of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'toLocaleString']) {
      expect(isOutcomeName(name), name).toBe(false)
      const { value, warnings } = withValue(['nodes', 'n_a', 'factory', 'outcomes'], { passed: 0.9, [name]: 0.1 })
      expect(value).toEqual({ passed: 0.9 })
      expect(warnings).toEqual([`Shape "n_a": "factory.outcomes": ignored the outcome "${name}", which is a name every object already has.`])
    }
  })

  it('keeps at most 8 outcomes for a shape, in the order they were written: the first is the main one', () => {
    const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`way ${String.fromCharCode(106 - i)}`, 0.1]))
    const { value, warnings } = withValue(['nodes', 'n_a', 'factory', 'outcomes'], ten)
    expect(Object.keys(value as object)).toEqual(Object.keys(ten).slice(0, 8))
    expect(warnings).toEqual(['Shape "n_a": "factory.outcomes" had 10 outcomes; kept the first 8.'])
  })

  it('leaves out an outcome whose share is not a number', () => {
    const { value, warnings } = withValue(['nodes', 'n_a', 'factory', 'outcomes'], { passed: 'mostly', failed: 0.1, skipped: null })
    expect(value).toEqual({ failed: 0.1 })
    expect(warnings).toEqual(['Shape "n_a": "factory.outcomes": the outcome "passed" was "mostly", not a usable number; ignored.'])
  })

  it('keeps at most 24 facts, each at most 200 characters', () => {
    const thirty = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`fact${i}`, `value ${i}`]))
    const many = withValue(['nodes', 'n_a', 'factory', 'facts'], thirty)
    expect(Object.keys(many.value as object)).toEqual(Object.keys(thirty).slice(0, 24))
    expect(many.warnings).toEqual(['Shape "n_a": "factory.facts" had 30 facts; kept the first 24.'])

    const long = withValue(['nodes', 'n_a', 'factory', 'facts'], { owner: 'x'.repeat(250), notes: 'y'.repeat(200) })
    expect(long.value).toEqual({ owner: 'x'.repeat(200), notes: 'y'.repeat(200) })
    expect(long.warnings).toEqual(['Shape "n_a": "factory.facts": the fact "owner" was too long, shortened to 200 characters.'])
  })

  it('takes any plain name for a fact and reads a number or a flag as its text', () => {
    const { value, warnings } = withValue(['nodes', 'n_a', 'factory', 'facts'], { 'Cost centre': 'R&D', seats: 12, 'a\nb': 'x', '': 'x', toString: 'x', deep: { no: 1 } })
    expect(value).toEqual({ 'Cost centre': 'R&D', seats: '12' })
    expect(warnings).toEqual([
      'Shape "n_a": "factory.facts": the fact "seats" was 12, read as text.',
      'Shape "n_a": "factory.facts": ignored the fact "a b", whose name is not a line of 1 to 40 characters.',
      'Shape "n_a": "factory.facts": ignored the fact "", whose name is not a line of 1 to 40 characters.',
      'Shape "n_a": "factory.facts": ignored the fact "toString", which is a name every object already has.',
      'Shape "n_a": "factory.facts": the fact "deep" was an object, not text; ignored.',
    ])
  })

  it('is not fooled by prototype-polluting names in the maps', () => {
    // Built as text: only JSON.parse creates an own property that is really called "__proto__".
    const text = JSON.stringify(FULL)
      .replace('"outcomes":{', '"outcomes":{"__proto__":{"polluted":"yes"},"constructor":0.5,')
      .replace('"facts":{', '"facts":{"__proto__":{"polluted":"yes"},"constructor":"x","prototype":"y",')
      .replace('"stations":{', '"stations":{"__proto__":{"polluted":"yes"},')
    expect(text).toContain('"facts":{"__proto__"')
    const { doc, warnings } = expectSound(text)
    expect(({} as Raw).polluted).toBeUndefined()
    expect(JSON.stringify(doc)).not.toMatch(/polluted|constructor|prototype/)
    expect(doc.nodes.n_a.factory).toEqual(FULL.nodes.n_a.factory)
    expect(Object.getPrototypeOf(doc.nodes.n_a.factory?.outcomes)).toBe(Object.prototype)
    expect(warnings.some((warning) => warning.includes('ignored the outcome "__proto__"'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('ignored the fact "constructor"'))).toBe(true)
    // A record that names a shape "__proto__" is not a record of this drawing: it goes whole.
    expect(doc.factory?.kept).toEqual([])
    expect(warnings.some((warning) => /^Kept run "r_1" was removed: "stations" names "__proto__"/.test(warning))).toBe(true)
  })
})

describe('parseDocument reads the kinds of work', () => {
  it('lets a shape, a connector and a start name a built-in kind or one of the document', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'factory').makes = 'tax-form'
    at(input, 'edges', 'e_ab', 'factory').carries = 'tool-call'
    at(scenario(input), 'starts', 0).kind = 'tax-form'
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_a.factory?.makes).toBe('tax-form')
    expect(doc.edges.e_ab.factory?.carries).toBe('tool-call')
    expect(doc.factory?.scenarios[0].starts[0].kind).toBe('tax-form')
  })

  it('keeps a kind the diagram does not have as it was written: it reads as a task, and a newer build may know it (the lead\'s ruling 4a)', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'factory').makes = 'invoice'
    at(input, 'edges', 'e_ab', 'factory').carries = 'ledger'
    at(input, 'edges', 'e_ab', 'factory').only = 'ledger'
    at(scenario(input), 'starts', 0).kind = 'ledger'
    at(scenario(input), 'changes', 0, 'set').makes = 'invoice'
    at(scenario(input), 'changes', 1, 'set').carries = 'ledger'
    at(scenario(input), 'changes', 1, 'set').only = 'ledger'
    at(scenario(input), 'whatIfs', 0, 'changes', 0, 'set').makes = 'invoice'
    const { doc, warnings, repairs } = expectSound(input)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(doc.nodes.n_a.factory?.makes).toBe('invoice')
    expect(doc.edges.e_ab.factory).toMatchObject({ carries: 'ledger', only: 'ledger' })
    expect(doc.factory?.scenarios[0].starts[0].kind).toBe('ledger')
    expect(doc.factory?.scenarios[0].changes[0].set).toMatchObject({ makes: 'invoice' })
    expect(doc.factory?.scenarios[0].changes[1].set).toMatchObject({ carries: 'ledger', only: 'ledger' })
    expect(doc.factory?.scenarios[0].whatIfs?.[0].changes[0].set).toMatchObject({ makes: 'invoice' })
    // Written and read again it is still there: nothing is lost by opening a file from a build that knows more.
    expect(parseDocument(serializeDocument(doc)).doc.nodes.n_a.factory?.makes).toBe('invoice')
    // Whoever reads a kind reads one it does not know as a task.
    expect(workKind(doc, 'invoice')).toMatchObject({ id: 'task' })
  })

  it('leaves out what is no id of a kind at all, and says what and where', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'factory').makes = 'no such kind!'
    at(input, 'edges', 'e_ab', 'factory').carries = { id: 'task' }
    at(input, 'edges', 'e_ab', 'factory').only = '__proto__'
    at(scenario(input), 'starts', 0).kind = ''
    at(scenario(input), 'changes', 0, 'set').makes = ['task']
    at(scenario(input), 'changes', 1, 'set').only = 'constructor'
    at(scenario(input), 'whatIfs', 0, 'changes', 0, 'set').makes = true
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.factory).not.toHaveProperty('makes')
    expect(doc.edges.e_ab.factory).not.toHaveProperty('carries')
    expect(doc.edges.e_ab.factory).not.toHaveProperty('only')
    expect(doc.factory?.scenarios[0].starts[0]).not.toHaveProperty('kind')
    expect(doc.factory?.scenarios[0].changes[0].set).not.toHaveProperty('makes')
    expect(doc.factory?.scenarios[0].changes[1].set).not.toHaveProperty('only')
    expect(doc.factory?.scenarios[0].whatIfs?.[0].changes[0].set).not.toHaveProperty('makes')
    expect(warnings).toEqual([
      'Shape "n_a": "factory.makes" was "no such kind!", not the id of a kind of work; ignored.',
      'Connector "e_ab": "factory.carries" was an object, not the id of a kind of work; ignored.',
      'Connector "e_ab": "factory.only" was "__proto__", not the id of a kind of work; ignored.',
      'Scenario "s_main", start 1: "kind" was "", not the id of a kind of work; ignored.',
      'Scenario "s_main", change 1: "set.makes" was a list, not the id of a kind of work; ignored.',
      'Scenario "s_main", change 2: "set.only" was "constructor", not the id of a kind of work; ignored.',
      'Scenario "s_main", what-if "w_reviewers", change 1: "set.makes" was true, not the id of a kind of work; ignored.',
    ])
    // '' says "as it came", "the usual kind" and "any kind" on a shape and a connector, and is kept without a word.
    const none = full()
    at(none, 'nodes', 'n_a', 'factory').makes = ''
    Object.assign(at(none, 'edges', 'e_ab', 'factory'), { carries: '', only: '' })
    const read = expectSound(none)
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.e_ab.factory).toMatchObject({ carries: '', only: '' })
    // A kind written as a number is the id it reads as, and that is said.
    const numbered = full()
    at(numbered, 'edges', 'e_ab', 'factory').carries = 7
    const seven = expectSound(numbered)
    expect(seven.doc.edges.e_ab.factory?.carries).toBe('7')
    expect(seven.warnings).toEqual(['Connector "e_ab": "factory.carries" was 7, read as text.'])
  })

  it('follows a kind to its new id when the one it was written with cannot be used', () => {
    const input = full()
    at(input, 'factory', 'kinds', 0).id = 'tax form'
    at(input, 'nodes', 'n_a', 'factory').makes = 'tax form'
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kinds[0]).toEqual({ id: 'kind_1', name: 'tax form', color: '#ffe58a', glyph: 'file-text' })
    expect(doc.nodes.n_a.factory?.makes).toBe('kind_1')
    expect(warnings).toEqual(['The kind of work id "tax form" cannot be used; renamed it "kind_1".'])
  })

  it('completes a kind written with next to nothing, a built-in one from the built-in kind', () => {
    const input = full()
    at(input, 'factory').kinds = [{ id: 'ledger' }, { id: 'task', name: 'ticket' }, { id: 'odd', name: '', color: 'red', glyph: 'No Such Glyph!' }]
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kinds).toEqual([
      { id: 'ledger', name: 'ledger', color: '#2684ff', glyph: 'square-check' },
      { id: 'task', name: 'ticket', color: '#2684ff', glyph: 'square-check' },
      { id: 'odd', name: 'odd', color: '#2684ff', glyph: 'square-check' },
    ])
    expect(warnings).toEqual([
      'Kind of work "ledger": filled in the missing "name", "color" and "glyph".',
      'Kind of work "task": filled in the missing "color" and "glyph".',
      'Kind of work "odd": "name" was empty; used "odd".',
      'Kind of work "odd": "color" was "red", not a colour like "#3d6dff"; used "#2684ff".',
      'Kind of work "odd": "glyph" was "No Such Glyph!", not the id of a glyph; used "square-check".',
    ])
  })

  it('keeps at most 60 kinds', () => {
    const input = full()
    at(input, 'factory').kinds = Array.from({ length: 70 }, (_, i) => ({ id: `kind-${i}`, name: `kind ${i}`, color: '#ffe58a', glyph: 'file' }))
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kinds).toHaveLength(60)
    expect(doc.factory?.kinds[59].id).toBe('kind-59')
    expect(warnings).toEqual(['There were 70 kinds of work, more than the 60 Superglass keeps; kept the first 60.'])
  })
})

describe('parseDocument reads scenarios', () => {
  it('keeps at most 100 scenarios, 400 steps and 100 changes in each', () => {
    const input = full()
    const one = clone(FULL.factory.scenarios[0]) as unknown as Raw
    one.steps = Array.from({ length: 10_000 }, (_, i) => ({ id: `st_${i}`, hops: [], say: `Step ${i}` }))
    one.changes = Array.from({ length: 150 }, (_, i) => ({ target: { concept: 'reviewer' }, set: { workers: i } }))
    at(input, 'factory').scenarios = [one, ...Array.from({ length: 119 }, (_, i) => ({ ...clone(FULL.factory.scenarios[0]), id: `s_${i}`, name: `Scenario ${i}` }))]
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios).toHaveLength(100)
    expect(doc.factory?.scenarios[0].steps).toHaveLength(400)
    expect(doc.factory?.scenarios[0].steps[399].id).toBe('st_399')
    expect(doc.factory?.scenarios[0].changes).toHaveLength(100)
    expect(doc.factory?.scenarios[0].changes[99].set).toEqual({ workers: 99 })
    expect(warnings).toEqual([
      'There were 120 scenarios, more than the 100 Superglass keeps; kept the first 100.',
      'There were 10,000 steps in scenario "s_main", more than the 400 Superglass keeps; kept the first 400.',
      'Scenario "s_main": had 150 changes; kept the first 100.',
    ])
  })

  it('does not walk a list that only claims to be huge', () => {
    const holes: unknown[] = []
    holes.length = 4_000_000_000
    let read = 0
    const sparse = countingList(holes, () => read++)
    const input = full()
    Object.assign(scenario(input), { steps: sparse, starts: sparse, changes: sparse, expects: sparse })
    const { doc } = expectSound(input)
    // What is kept of each of the four is read, and no entry more.
    expect(read).toBe(FACTORY_LIMITS.steps + FACTORY_LIMITS.starts + FACTORY_LIMITS.changes + FACTORY_LIMITS.expects)
    expect(doc.factory?.scenarios[0]).toMatchObject({ starts: [], changes: [], expects: [] })
    expect(doc.factory?.scenarios[0].steps).toHaveLength(0)
  })

  it('drops a hop, a start, a change and an expectation that name a shape, a connector or a diagram that is not there', () => {
    const input = full()
    const s = scenario(input)
    s.starts = [{ at: { node: 'n_gone', diagram: 'g_inside' }, when: 0 }, { at: { node: 'n_a', diagram: 'g_nowhere' }, when: 0 }, { at: { node: 'n_a' }, when: 5 }]
    at(s, 'steps', 0).hops = [{ edge: 'e_gone', diagram: 'g_inside' }, { edge: 'e_ab', diagram: 'g_nowhere' }, { edge: 'e_ab', diagram: 'g_inside' }, { edge: 7 }]
    s.changes = [
      { target: { node: 'n_gone' }, set: { workers: 2 } },
      { target: { edge: 'e_gone', diagram: 'g_inside' }, set: { times: 2 } },
      { target: { concept: 'blockchain' }, set: { workers: 2 } },
      { target: { node: 'n_b' }, set: { workers: 2 } },
    ]
    s.expects = [{ measure: 'done', at: { node: 'n_gone' }, is: 'over', value: 1 }, { measure: 'done', is: 'over', value: 1 }]
    const { doc, warnings } = expectSound(input)
    const read = doc.factory?.scenarios[0] as Scenario
    expect(read.starts).toEqual([{ at: { node: 'n_a' }, when: 5 }])
    expect(read.steps[0].hops).toEqual([{ edge: 'e_ab', diagram: 'g_inside' }])
    expect(read.changes).toEqual([{ target: { node: 'n_b' }, set: { workers: 2 } }])
    expect(read.expects).toEqual([{ measure: 'done', is: 'over', value: 1 }])
    expect(warnings).toEqual([
      'Scenario "s_main": start 1 was removed: the shape "n_gone" in diagram "g_inside" does not exist.',
      'Scenario "s_main": start 2 was removed: the diagram "g_nowhere" does not exist.',
      'Scenario "s_main", step "st_1": hop 1 was removed: the connector "e_gone" in diagram "g_inside" does not exist.',
      'Scenario "s_main", step "st_1": hop 2 was removed: the diagram "g_nowhere" does not exist.',
      'Scenario "s_main", step "st_1": hop 4 was removed: the connector 7 does not exist.',
      'Scenario "s_main": change 1 was removed: the shape "n_gone" does not exist.',
      'Scenario "s_main": change 2 was removed: the connector "e_gone" in diagram "g_inside" does not exist.',
      'Scenario "s_main": change 3 was removed: its concept was "blockchain", which is not a known concept.',
      'Scenario "s_main": expectation 1 was removed: the shape "n_gone" does not exist.',
    ])
  })

  it('keeps a step that is left with no hops, as a caption, and its words whatever they pointed at', () => {
    const input = full()
    const step = at(scenario(input), 'steps', 0)
    step.hops = [{ edge: 'e_gone' }]
    step.at = { node: 'n_gone', diagram: 'g_inside' }
    const { doc, warnings } = expectSound(input)
    const { notes, shows, looks, lights, shot } = FULL.factory.scenarios[0].steps[0]
    expect(doc.factory?.scenarios[0].steps).toEqual([{ id: 'st_1', hops: [], say: 'The ticket reaches the agent.', title: 'Ticket arrives', notes, shows, looks, lights, shot }])
    expect(warnings).toEqual([
      'Scenario "s_main", step "st_1": hop 1 was removed: the connector "e_gone" does not exist.',
      'Scenario "s_main", step "st_1": "at" was ignored: the shape "n_gone" in diagram "g_inside" does not exist.',
    ])
  })

  it('does not let a scenario point at a connector that was removed for want of an end', () => {
    const input = full()
    at(input, 'diagrams', 'g_inside', 'edges', 'e_ab', 'source').nodeId = 'n_gone'
    const { doc, warnings } = expectSound(input)
    expect(doc.diagrams?.g_inside.edges).toEqual({})
    expect(doc.factory?.scenarios[0].steps[0].hops).toEqual([])
    expect(doc.factory?.scenarios[0].changes.map((change) => change.target)).toEqual([{ node: 'n_a', diagram: 'g_inside' }, { concept: 'reviewer' }])
    expect(warnings).toContain('Scenario "s_main", step "st_1": hop 1 was removed: the connector "e_ab" in diagram "g_inside" does not exist.')
    expect(warnings).toContain('Scenario "s_main": change 2 was removed: the connector "e_ab" in diagram "g_inside" does not exist.')
  })

  it('follows a shape, a connector and a diagram to their new ids when the ones they were written with cannot be used', () => {
    const text = JSON.stringify(FULL)
      .replaceAll('"g_inside"', '"inside the first"')
      .replace('"n_c":{"id":"n_c"', '"the cache":{"id":"the cache"')
      .replaceAll('"node":"n_c"', '"node":"the cache"')
      .replaceAll('"nodeId":"n_c"', '"nodeId":"the cache"')
    const { doc, warnings } = expectSound(text)
    expect(warnings).toContain('The diagram id "inside the first" cannot be used; renamed it "g_1".')
    expect(warnings).toContain('The shape id "the cache" in diagram "g_1" cannot be used; renamed it "n_1".')
    const read = doc.factory?.scenarios[0] as Scenario
    expect(read.starts[0].at).toEqual({ node: 'n_a', diagram: 'g_1' })
    expect(read.steps[0].hops[0]).toEqual({ edge: 'e_ab', diagram: 'g_1', back: true, label: 'tax form' })
    expect(read.steps[0].at).toEqual({ node: 'n_1', diagram: 'g_1' })
    expect(read.changes).toHaveLength(3)
    expect(read.expects[0].at).toEqual({ node: 'n_a', diagram: 'g_1' })
  })

  it('reads what a change sets as fields of a shape or of a connector, by what its target is', () => {
    const input = full()
    scenario(input).changes = [
      { target: { node: 'n_a' }, set: { workers: 6, carries: 'task', times: 3, parks: true } },
      { target: { edge: 'e_ab' }, set: { times: 3, workers: 6, takes: 10, role: 'work' } },
      { target: { concept: 'reviewer' }, set: { workers: 6, role: 'call', share: 0.5 } },
    ]
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios[0].changes).toEqual([
      { target: { node: 'n_a' }, set: { workers: 6 } },
      { target: { edge: 'e_ab' }, set: { times: 3 } },
      { target: { concept: 'reviewer' }, set: { workers: 6 } },
    ])
    expect(warnings).toEqual([
      'Scenario "s_main", change 1: "set.carries" is a property of a connector, and what this change names is a shape; ignored.',
      'Scenario "s_main", change 1: "set.times" is a property of a connector, and what this change names is a shape; ignored.',
      'Scenario "s_main", change 1: "set.parks" is a property of a connector, and what this change names is a shape; ignored.',
      'Scenario "s_main", change 2: "set.workers" is a property of a shape, and what this change names is a connector; ignored.',
      'Scenario "s_main", change 2: "set.takes" is a property of a shape, and what this change names is a connector; ignored.',
      // `role` is a word of both, with other values: a shape works or waits, a connector hands off or calls.
      'Scenario "s_main", change 2: "set.role" was "work", which is not allowed; ignored.',
      'Scenario "s_main", change 3: "set.share" is a property of a connector, and what this change names is a shape; ignored.',
      'Scenario "s_main", change 3: "set.role" was "call", which is not allowed; ignored.',
    ])
  })

  it('says of every change that holds fields of the other sort which change it is, not once for all of them', () => {
    const input = full()
    scenario(input).changes = Array.from({ length: 3 }, () => ({ target: { node: 'n_a' }, set: { times: 3, colour: 'red' } }))
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios[0].changes.map((change) => change.set)).toEqual([{}, {}, {}])
    expect(warnings).toEqual([
      'Scenario "s_main", change 1: "set.times" is a property of a connector, and what this change names is a shape; ignored.',
      // What nobody knows at all is said once for each kind of object, as everywhere.
      'Ignored the unknown property "colour" on what a change sets on a shape.',
      'Scenario "s_main", change 2: "set.times" is a property of a connector, and what this change names is a shape; ignored.',
      'Scenario "s_main", change 3: "set.times" is a property of a connector, and what this change names is a shape; ignored.',
    ])
  })

  it('does not guess at an expectation: one whose measure, direction or value cannot be read is left out', () => {
    const input = full()
    scenario(input).expects = [
      { measure: 'speed', is: 'under', value: 5 },
      { measure: 'cost', is: 'about', value: 5 },
      { measure: 'cost', is: 'under', value: 'cheap' },
      { measure: 'cost', is: 'under', value: -5, say: 'Costs nothing' },
    ]
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios[0].expects).toEqual([{ measure: 'cost', is: 'under', value: 0, say: 'Costs nothing' }])
    expect(warnings).toEqual([
      'Scenario "s_main": expectation 1 was removed: its measure was "speed", which is not allowed.',
      'Scenario "s_main": expectation 2 was removed: its "is" was "about", which is not allowed.',
      'Scenario "s_main": expectation 3 was removed: its value was "cheap", not a usable number.',
      'Scenario "s_main", expectation 4: "value" was -5, raised to 0.',
    ])
  })

  it('completes a scenario written with next to nothing, and gives it an id that is not a built-in scenario\'s', () => {
    const input = full()
    at(input, 'factory').scenarios = [{ id: 'builtin:one', name: 'Mine' }, { load: 'stream', clock: { hour: 7 } }]
    at(input, 'factory').kept = []
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios).toEqual([
      { id: 's_1', name: 'Mine', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } },
      { id: 's_2', name: 'Scenario 2', about: '', load: 'stream', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 7, lasts: 0, seed: 1 } },
    ])
    expect(warnings).toEqual([
      'The scenario id "builtin:one" cannot be used; renamed it "s_1".',
      'A scenario had no id; named it "s_2".',
      'Scenario "s_1": filled in the missing "about", "load", "starts", "steps", "changes", "expects" and 1 more.',
      'Scenario "s_2": filled in the missing "name", "about", "starts", "steps", "changes", "expects" and 3 more.',
    ])
  })

  it('completes an AI factory part that holds only scenarios', () => {
    const input = full()
    input.factory = { scenarios: [] }
    const { doc, warnings } = expectSound(input)
    expect(doc.factory).toEqual({ scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] } satisfies FactoryDoc)
    // The shapes of the fixture make pull requests and its connectors carry model calls: built-in kinds, still there.
    expect(warnings).toEqual(['AI factory: filled in the missing "kinds", "office" and "kept".'])
  })

  it('keeps the mark of a drawing that is not meant to run only where it says true, and writes it first', () => {
    const { doc } = expectSound(full())
    expect(doc.factory?.picture).toBe(true)
    expect(serializeDocument(doc)).toContain('  "factory": {\n    "picture": true,\n    "office"')
    expect(parseDocument(serializeDocument(doc)).doc.factory?.picture).toBe(true)

    for (const other of [false, null, 'no']) {
      const input = full()
      at(input, 'factory').picture = other
      const read = expectSound(input).doc
      expect(read.factory).not.toHaveProperty('picture')
      expect(serializeDocument(read)).not.toContain('"picture": true')
    }
    const unmarked = full()
    delete at(unmarked, 'factory').picture
    expect(serializeDocument(expectSound(unmarked).doc)).not.toContain('"picture": true')
  })
})

describe('parseDocument keeps a kept run as it was or not at all', () => {
  const kept = ['factory', 'kept', 0]

  it('removes a kept run that holds what is not a number, and says what and where', () => {
    for (const [path, value, flaw] of [
      [['totals', 'cost'], Number.NaN, '"totals.cost" was NaN, not a number from 0 to 1000000000000000'],
      [['totals', 'done'], -1, '"totals.done" was -1, not a number from 0 to 1000000000000000'],
      [['totals', 'done'], '7', '"totals.done" was "7", not a number from 0 to 1000000000000000'],
      [['totals', 'leadTime', 'slow'], Number.POSITIVE_INFINITY, '"totals.leadTime.slow" was Infinity, not a number from 0 to 1000000000000000'],
      [['totals', 'time'], 'long', '"totals.time" was "long", not an object'],
      [['stations', 'n_b', 'busy'], 1.5, '"stations.n_b.busy" was 1.5, not a number from 0 to 1'],
      [['stations', 'n_b', 'outcomes', 'approved'], 'most', '"stations.n_b.outcomes.approved" was "most", not a number from 0 to 1000000000000000'],
      [['checks', 0, 'passed'], 'yes', '"checks.0.passed" was "yes", not true or false'],
      [['keptAt'], 'yesterday', '"keptAt" was "yesterday", not a date and time like "2026-11-23T09:00:00.000Z"'],
      [['asDrawn'], 1, '"asDrawn" was 1, not true or false'],
      [['seed'], 'seven', '"seed" was "seven", not a number from -9007199254740991 to 9007199254740991'],
    ] as Array<[(string | number)[], unknown, string]>) {
      const { value: left, warnings } = withValue([...kept, ...path], value)
      expect(left, flaw).toBeUndefined()
      expect(warnings).toEqual([`Kept run "r_1" was removed: ${flaw}. A record of a run is kept as it was or not at all.`])
    }
  })

  it('reads what is null when there is nothing to say, and cleans its words without letting it go', () => {
    const input = full()
    const run = at(input, ...kept)
    Object.assign(at(run, 'totals'), { leadTime: null, costPerDone: null, bottleneck: null })
    at(run, 'stations', 'n_b').busy = null
    at(run, 'checks', 0).value = null
    at(run, 'checks', 0).passed = null
    run.name = 'Before\tthe change'
    const { doc, warnings } = expectSound(input)
    const read = doc.factory?.kept[0] as RunSummary
    expect(read.totals).toMatchObject({ leadTime: null, costPerDone: null, bottleneck: null })
    expect(read.stations.n_b.busy).toBeNull()
    expect(read.checks).toEqual([{ say: 'Done within the hour', value: null, passed: null }])
    expect(read.name).toBe('Before the change')
    expect(warnings).toEqual(['Kept run "r_1": "name" contained control characters, which were removed.'])
  })

  it('keeps the latest 20 of too many, and a run of a scenario that is gone or built in', () => {
    const input = full()
    const run = (i: number) => ({ ...clone(FULL.factory.kept[0]), id: `k_${i}`, name: `Run ${i}`, scenarioId: i % 2 === 0 ? 'builtin:day' : 's_deleted' })
    at(input, 'factory').kept = Array.from({ length: 25 }, (_, i) => run(i))
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kept.map((kept) => kept.id)).toEqual(Array.from({ length: 20 }, (_, i) => `k_${i + 5}`))
    expect(doc.factory?.kept[0].scenarioId).toBe('s_deleted')
    expect(doc.factory?.kept[1].scenarioId).toBe('builtin:day')
    expect(warnings).toEqual(['There were 25 kept runs, more than the 20 Superglass keeps; kept the last 20.'])
  })
})

describe('serializeDocument writes the AI factory parts in a fixed order', () => {
  it('writes only the run properties that were set, small things on one line', () => {
    const doc = createDocument('Run')
    const layerId = doc.layers[0].id
    // Set in an order of their own: the file has one.
    const a = createNode({ id: 'n_a', layerId, x: 0, z: 0 })
    a.factory = { facts: { owner: 'Platform team' }, takes: 90, outcomes: { passed: 0.9, failed: 0.1 }, workers: 3, role: 'work' }
    const b = createNode({ id: 'n_b', layerId, x: 400, z: 0 })
    doc.nodes = { n_a: a, n_b: b }
    const edge = createEdge({ id: 'e_1', source: 'n_a', target: 'n_b' })
    edge.factory = { parks: true, on: 'failed', role: 'flow' }
    doc.edges = { e_1: edge }
    doc.factory = {
      kept: [],
      kinds: [{ glyph: 'file-text', color: '#ffe58a', name: 'tax form', id: 'tax-form' }],
      scenarios: [
        {
          clock: { seed: 7, lasts: 0, hour: 9, day: 0 },
          expects: [],
          changes: [{ say: 'More people', set: { workers: 6 }, target: { node: 'n_a' } }],
          steps: [{ say: 'It moves on.', hops: [{ back: false, edge: 'e_1' }], id: 'st_1' }],
          starts: [{ when: 0, at: { node: 'n_a' } }],
          load: 'one',
          about: '',
          name: 'One',
          id: 's_1',
        },
      ],
      office: { weekends: false, to: 17, from: 9 },
    }

    const text = serializeDocument(doc)
    expect(text).toContain(`      "factory": {
        "role": "work",
        "workers": 3,
        "takes": 90,
        "outcomes": { "passed": 0.9, "failed": 0.1 },
        "facts": { "owner": "Platform team" }
      }`)
    expect(text).toContain('      "factory": { "role": "flow", "on": "failed", "parks": true }')
    expect(text).toContain(`  "factory": {
    "office": { "from": 9, "to": 17, "weekends": false },
    "kinds": [
      { "id": "tax-form", "name": "tax form", "color": "#ffe58a", "glyph": "file-text" }
    ],
    "scenarios": [
      {
        "id": "s_1",
        "name": "One",
        "about": "",
        "load": "one",
        "clock": { "day": 0, "hour": 9, "lasts": 0, "seed": 7 },
        "starts": [
          {
            "at": { "node": "n_a" },
            "when": 0
          }
        ],
        "steps": [
          {
            "id": "st_1",
            "say": "It moves on.",
            "hops": [
              { "edge": "e_1", "back": false }
            ]
          }
        ],
        "changes": [
          {
            "target": { "node": "n_a" },
            "set": { "workers": 6 },
            "say": "More people"
          }
        ],
        "expects": []
      }
    ],
    "kept": []
  },`)
    // The AI factory part comes after the settings and before the drawing, and the shape without run properties has none.
    expect(text.indexOf('"factory": {\n    "office"')).toBeGreaterThan(text.indexOf('"settings"'))
    expect(text.indexOf('"factory": {\n    "office"')).toBeLessThan(text.indexOf('"layers"'))
    expect(text.match(/"factory"/g)).toHaveLength(3)

    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc).toEqual(doc)
    expect(serializeDocument(back.doc)).toBe(text)
  })

  it('reads the complete fixture back unchanged, and a second pass changes nothing', () => {
    const first = parseDocument(serializeDocument(FULL as ArchDocument))
    expect(first.warnings).toEqual([])
    expect(first.doc).toEqual(FULL)
    const text = serializeDocument(first.doc)
    expect(text).toBe(serializeDocument(FULL as ArchDocument))
    const second = parseDocument(text)
    expect(second.repairs).toBe(0)
    expect(second.doc).toEqual(first.doc)
    expect(serializeDocument(second.doc)).toBe(text)
    expect(serializeDocument(second.doc, { compact: true })).toBe(serializeDocument(FULL as ArchDocument, { compact: true }))
  })

  it('exports the limits an editor has to keep to', () => {
    expect(FACTORY_LIMITS).toMatchObject({
      seconds: 366 * 86_400,
      workers: 100_000,
      times: 1_000,
      outcomes: 8,
      outcomeName: 24,
      facts: 24,
      factValue: 200,
      scenarios: 100,
      steps: 400,
      changes: 100,
      kinds: 60,
      kept: 20,
      whatIfs: 24,
      whatIfChanges: 40,
      whatIfName: 60,
      // The first revision (docs/design/ai-factory-spec.md, 3.3).
      startLabel: 80,
      shows: 200,
      text: 2_000,
      weight: 100,
      hopsInAll: 200_000,
      startsInAll: 200_000,
      // The same total for what 3.3 added after that ruling: the shapes the steps bring onto the stage.
      showsInAll: 200_000,
    })
  })

  it('exports what a name of a fact and typed text are held to, so that an editor and an operation keep to the same', () => {
    for (const name of ['owner', 'intended.noSource', 'my key!', 'עלות', 'a'.repeat(40)]) expect(isFactName(name), name).toBe(true)
    for (const name of ['', '   ', 'a'.repeat(41), 'two\nlines', 'tab\there', 'nul\u0000', 'prototype', 'constructor', '__proto__', 'toString']) expect(isFactName(name), name).toBe(false)
    // The rule is the file's: every name it takes is kept by a file without a word, and no other is.
    for (const name of ['owner', 'my key!', 'prototype', 'two\nlines', 'a'.repeat(41)]) {
      const input = full()
      at(input, 'nodes', 'n_a', 'factory').facts = JSON.parse(`{ ${JSON.stringify(name)}: "yes" }`)
      const { doc, repairs } = expectSound(input)
      expect(repairs === 0, name).toBe(isFactName(name))
      expect(Object.keys(doc.nodes.n_a.factory?.facts ?? {})).toEqual(isFactName(name) ? [name] : [])
    }

    // Text as a file keeps it, before it is measured.
    expect(cleanText('one\r\ntwo\rthree\u0000\u0007\ufffe', 'label')).toBe('one\ntwo\nthree')
    expect(cleanText('one\r\ntwo\t\tthree\u007f', 'line')).toBe('one two three')
    expect(cleanText(' a\n\n\tb ', 'name')).toBe(' a b ')
    expect(cleanText('tab\tkept', 'label')).toBe('tab\tkept')
    // The controls after DEL go as the others do, but for the one that ends a line (validate.controls.test.ts).
    expect(cleanText('Orders\u009b2J\u0080 and\u0085more\u009f', 'name')).toBe('Orders2J and more')
    // What comes back unchanged is never repaired on the way in: a caption, a title and a start's label.
    const typed = 'First\r\nsecond\u0001 line\tend'
    const input = full()
    Object.assign(at(scenario(input), 'steps', 0), { say: cleanText(typed, 'label'), title: cleanText(typed, 'line'), notes: cleanText(typed, 'label') })
    at(scenario(input), 'starts', 0).label = cleanText(typed, 'line')
    expect(expectSound(input).repairs).toBe(0)
    // Called twice in a row it answers the same (the expression behind it keeps no place between calls).
    expect(cleanText('a\u0000b', 'line')).toBe('ab')
    expect(cleanText('a\u0000b', 'line')).toBe('ab')
  })
})

describe('the limits of the first revision (docs/design/ai-factory-spec.md, 3.3)', () => {
  const shape = ['nodes', 'n_a', 'factory']
  const main = ['factory', 'scenarios', 0]
  const first = 'Scenario "s_main", step "st_1"'

  const clamps: Array<[path: (string | number)[], value: unknown, expected: unknown, warning: string]> = [
    // `flaws` and `catches`: 0 to 1, on a shape, in what a change sets and in what a what-if's change sets.
    [[...shape, 'flaws'], 1.5, 1, 'Shape "n_a": "factory.flaws" was 1.5, limited to 1.'],
    [[...shape, 'flaws'], -0.1, 0, 'Shape "n_a": "factory.flaws" was -0.1, raised to 0.'],
    [[...shape, 'catches'], 2, 1, 'Shape "n_a": "factory.catches" was 2, limited to 1.'],
    [[...shape, 'catches'], -3, 0, 'Shape "n_a": "factory.catches" was -3, raised to 0.'],
    [[...shape, 'flaws'], '0.25', 0.25, 'Shape "n_a": "factory.flaws" was the text "0.25", read as a number.'],
    [['diagrams', 'g_inside', 'nodes', 'n_c', 'factory', 'catches'], 9, 1, 'Shape "n_c" in diagram "g_inside": "factory.catches" was 9, limited to 1.'],
    [[...main, 'changes', 0, 'set', 'flaws'], 7, 1, 'Scenario "s_main", change 1: "set.flaws" was 7, limited to 1.'],
    [[...main, 'changes', 2, 'set', 'catches'], -1, 0, 'Scenario "s_main", change 3: "set.catches" was -1, raised to 0.'],
    [[...main, 'whatIfs', 0, 'changes', 0, 'set', 'flaws'], 1.01, 1, 'Scenario "s_main", what-if "w_reviewers", change 1: "set.flaws" was 1.01, limited to 1.'],
    [[...main, 'whatIfs', 0, 'changes', 0, 'set', 'catches'], -0.5, 0, 'Scenario "s_main", what-if "w_reviewers", change 1: "set.catches" was -0.5, raised to 0.'],
    // A start's label: one line of at most 80 characters.
    [[...main, 'starts', 0, 'label'], 'x'.repeat(81), 'x'.repeat(80), 'Scenario "s_main", start 1: "label" was too long, shortened to 80 characters.'],
    [[...main, 'starts', 0, 'label'], 'y'.repeat(500), 'y'.repeat(80), 'Scenario "s_main", start 1: "label" was too long, shortened to 80 characters.'],
    [[...main, 'starts', 0, 'label'], 'Acme,\nMarch\tclose\u0000', 'Acme, March close', 'Scenario "s_main", start 1: "label" contained control characters, which were removed.'],
    [[...main, 'starts', 0, 'label'], 2027, '2027', 'Scenario "s_main", start 1: "label" was 2027, read as text.'],
    // A step's notes: at most 2,000 characters, line breaks kept.
    [[...main, 'steps', 0, 'notes'], 'n'.repeat(2001), 'n'.repeat(2000), `${first}: "notes" was too long, shortened to 2,000 characters.`],
    [[...main, 'steps', 0, 'notes'], 'Say why.\u0000\r\nThen wait.', 'Say why.\nThen wait.', `${first}: "notes" contained control characters, which were removed.`],
  ]
  it.each(clamps)('repairs %j = %j to %j, and says what and where', (path, value, expected, warning) => {
    const result = withValue(path, value)
    expect(result.value).toBe(expected)
    expect(result.warnings).toEqual([warning])
  })

  const dropped: Array<[path: (string | number)[], value: unknown, warning: string]> = [
    [[...shape, 'flaws'], 'a lot', 'Shape "n_a": "factory.flaws" was "a lot", not a usable number; ignored.'],
    [[...shape, 'flaws'], Number.NaN, 'Shape "n_a": "factory.flaws" was NaN, not a usable number; ignored.'],
    [[...shape, 'catches'], [0.5], 'Shape "n_a": "factory.catches" was a list, not a number; ignored.'],
    [[...shape, 'catches'], true, 'Shape "n_a": "factory.catches" was true, not a number; ignored.'],
    [[...main, 'changes', 0, 'set', 'flaws'], {}, 'Scenario "s_main", change 1: "set.flaws" was an object, not a number; ignored.'],
    [[...main, 'whatIfs', 0, 'changes', 0, 'set', 'catches'], 'most', 'Scenario "s_main", what-if "w_reviewers", change 1: "set.catches" was "most", not a usable number; ignored.'],
    [[...main, 'starts', 0, 'label'], { name: 'Acme' }, 'Scenario "s_main", start 1: "label" was an object, not text; ignored.'],
    [[...main, 'starts', 0, 'label'], ['Acme'], 'Scenario "s_main", start 1: "label" was a list, not text; ignored.'],
    [[...main, 'steps', 0, 'notes'], { text: 'Say why.' }, `${first}: "notes" was an object, not text; ignored.`],
    [[...main, 'steps', 0, 'notes'], [], `${first}: "notes" was a list, not text; ignored.`],
  ]
  it.each(dropped)('leaves out %j = %j, and says what and where', (path, value, warning) => {
    const result = withValue(path, value)
    expect(result.value).toBeUndefined()
    expect(result.warnings).toEqual([warning])
  })

  it('keeps the limits themselves without a word: a label of 80 characters, notes of 2,000, 200 shapes shown, a share of 0 and of 1', () => {
    const input = full()
    Object.assign(at(input, ...shape), { flaws: 0, catches: 1 })
    at(scenario(input), 'starts', 0).label = 'l'.repeat(80)
    Object.assign(at(scenario(input), 'steps', 0), { notes: 'n'.repeat(2000), shows: Array.from({ length: 200 }, () => ({ node: 'n_a', diagram: 'g_inside' })), shot: 'whole' })
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_a.factory).toMatchObject({ flaws: 0, catches: 1 })
    expect(doc.factory?.scenarios[0].starts[0].label).toHaveLength(80)
    expect(doc.factory?.scenarios[0].steps[0].notes).toHaveLength(2000)
    expect(doc.factory?.scenarios[0].steps[0].shows).toHaveLength(200)
    expect(doc.factory?.scenarios[0].steps[0].shot).toBe('whole')
  })

  it('keeps at most 200 shapes shown in a step, the first ones, and does not walk a list that only claims to be huge', () => {
    const one = { node: 'n_a', diagram: 'g_inside' }
    const more = withValue([...main, 'steps', 0, 'shows'], Array.from({ length: 201 }, () => one))
    expect(more.value).toHaveLength(200)
    expect(more.warnings).toEqual([`${first}: had 201 shapes to bring onto the stage; kept the first 200.`])
    const many = withValue([...main, 'steps', 0, 'shows'], Array.from({ length: 10_000 }, (_, i) => (i < 200 ? one : { node: `n_gone_${i}` })))
    expect(many.value).toHaveLength(200)
    expect(many.warnings).toEqual([`${first}: had 10,000 shapes to bring onto the stage; kept the first 200.`])
    // A list of a hundred million holes: read at once, and what is in it is not a shape.
    const huge: unknown[] = []
    huge.length = 100_000_000
    huge[0] = one
    let read = 0
    const claimed = withValue([...main, 'steps', 0, 'shows'], countingList(huge, () => read++))
    expect(read).toBe(FACTORY_LIMITS.shows)
    expect(claimed.value).toEqual([one])
    expect(claimed.warnings).toHaveLength(200)
    expect(claimed.warnings[0]).toBe(`${first}: had 100,000,000 shapes to bring onto the stage; kept the first 200.`)
    expect(claimed.warnings[1]).toBe(`${first}: shape 2 of "shows" was removed: it was empty, not a reference to a shape.`)
  })

  it('keeps an empty list of shapes shown as it is, and drops only what names no shape that is there', () => {
    expect(withValue([...main, 'steps', 0, 'shows'], [])).toEqual({ value: [], warnings: [] })
    const mixed = withValue([...main, 'steps', 0, 'shows'], [
      { node: 'n_c', diagram: 'g_inside' },
      { node: 'n_gone', diagram: 'g_inside' },
      { node: 'n_a', diagram: 'g_gone' },
      { node: '__proto__' },
      JSON.parse('{ "__proto__": { "node": "n_a" } }'),
      { node: 7 },
      null,
      { node: 'n_b', extra: true },
    ])
    expect(mixed.value).toEqual([{ node: 'n_c', diagram: 'g_inside' }, { node: 'n_b' }])
    expect(mixed.warnings).toEqual([
      `${first}: shape 2 of "shows" was removed: the shape "n_gone" in diagram "g_inside" does not exist.`,
      `${first}: shape 3 of "shows" was removed: the diagram "g_gone" does not exist.`,
      `${first}: shape 4 of "shows" was removed: the shape "__proto__" does not exist.`,
      'Ignored the unknown property "__proto__" on a reference to a shape.',
      `${first}: shape 5 of "shows" was removed: it names no shape.`,
      `${first}: shape 6 of "shows" was removed: the shape 7 does not exist.`,
      `${first}: shape 7 of "shows" was removed: it was empty, not a reference to a shape.`,
      'Ignored the unknown property "extra" on a reference to a shape.',
    ])
    expect(({} as Raw).node).toBeUndefined()
  })

  it('reads JSON null in each new optional place as "not there", with nothing said (the lead\'s ruling 4c)', () => {
    const input = full()
    Object.assign(at(input, ...shape), { flaws: null, catches: null })
    at(input, 'edges', 'e_ab', 'factory').only = null
    at(scenario(input), 'starts', 0).label = null
    Object.assign(at(scenario(input), 'steps', 0), { notes: null, shows: null, shot: null })
    const { doc, warnings, repairs } = expectSound(input)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    for (const key of ['flaws', 'catches']) expect(doc.nodes.n_a.factory).not.toHaveProperty(key)
    expect(doc.edges.e_ab.factory).not.toHaveProperty('only')
    expect(doc.factory?.scenarios[0].starts[0]).not.toHaveProperty('label')
    for (const key of ['notes', 'shows', 'shot']) expect(doc.factory?.scenarios[0].steps[0]).not.toHaveProperty(key)
  })
})

describe('a share is a weight on a hand-off and a share of visits on a call', () => {
  const connector = ['edges', 'e_ab', 'factory']
  const change = ['factory', 'scenarios', 0, 'changes', 1, 'set']

  /** The complete fixture with the role and the share of its main connector set, and what became of the share. */
  function shared(role: string | undefined, share: unknown, path: (string | number)[] = connector) {
    const input = full()
    const bag = at(input, ...path)
    if (role === undefined) delete bag.role
    else bag.role = role
    bag.share = share
    const result = expectSound(input)
    let found: unknown = result.doc
    for (const step of [...path, 'share']) found = (found as Raw | undefined)?.[step]
    return { value: found, warnings: result.warnings }
  }

  it('a hand-off, a use, a relation and a connector with no role stored: any number from 0 to 100', () => {
    for (const role of ['flow', 'uses', 'link', undefined]) {
      for (const share of [0, 0.4, 1, 3, 50, 100]) expect(shared(role, share), `${role} ${share}`).toEqual({ value: share, warnings: [] })
      expect(shared(role, 250)).toEqual({ value: 100, warnings: ['Connector "e_ab": "factory.share" was 250, limited to 100.'] })
      expect(shared(role, -2)).toEqual({ value: 0, warnings: ['Connector "e_ab": "factory.share" was -2, raised to 0.'] })
      expect(shared(role, 'half')).toEqual({ value: undefined, warnings: ['Connector "e_ab": "factory.share" was "half", not a usable number; ignored.'] })
    }
  })

  it('a call: 0 to 1, as before', () => {
    for (const share of [0, 0.4, 1]) expect(shared('call', share)).toEqual({ value: share, warnings: [] })
    expect(shared('call', 5)).toEqual({ value: 1, warnings: ['Connector "e_ab": "factory.share" was 5, limited to 1.'] })
    expect(shared('call', 100)).toEqual({ value: 1, warnings: ['Connector "e_ab": "factory.share" was 100, limited to 1.'] })
  })

  it('the same in what a change sets, by the role the change itself sets; and the shares of outcomes stay 0 to 1', () => {
    expect(shared('flow', 30, change)).toEqual({ value: 30, warnings: [] })
    expect(shared(undefined, 30, change)).toEqual({ value: 30, warnings: [] })
    expect(shared('call', 30, change)).toEqual({ value: 1, warnings: ['Scenario "s_main", change 2: "set.share" was 30, limited to 1.'] })
    expect(shared(undefined, 101, change)).toEqual({ value: 100, warnings: ['Scenario "s_main", change 2: "set.share" was 101, limited to 100.'] })
    const outcomes = withValue(['nodes', 'n_a', 'factory', 'outcomes', 'approved'], 30)
    expect(outcomes).toEqual({ value: 1, warnings: ['Shape "n_a": "factory.outcomes": the outcome "approved" was 30, limited to 1.'] })
  })
})

describe('a document holds at most 200,000 hops and 200,000 starts in all (the lead\'s ruling 4b), and as many shapes brought onto the stage', () => {
  const hop = { edge: 'e_ab', diagram: 'g_inside' }
  const start = { at: { node: 'n_a', diagram: 'g_inside' }, when: 0 }
  const shown = { node: 'n_a', diagram: 'g_inside' }
  /**
   * A scenario with `steps` steps of `hops` hops each and `starts` starts, by the fixture's own. With `shows`,
   * each step brings that many shapes onto the stage (and says nothing of it with none).
   */
  function loaded(input: Raw, id: string, steps: number, hops: number, starts: number, shows = 0): Raw {
    const brought = shows > 0 ? { shows: Array.from({ length: shows }, () => shown) } : {}
    return {
      ...clone(scenario(input)),
      id,
      name: `Scenario ${id}`,
      whatIfs: undefined,
      steps: Array.from({ length: steps }, (_, i) => ({ id: `st_${i}`, say: '', hops: Array.from({ length: hops }, () => hop), ...brought })),
      starts: Array.from({ length: starts }, () => start),
    }
  }
  const showsIn = (doc: ArchDocument): number => (doc.factory?.scenarios ?? []).reduce((sum, one) => sum + one.steps.reduce((shows, step) => shows + (step.shows?.length ?? 0), 0), 0)
  function refusal(input: unknown): DocumentError {
    try {
      parseDocument(input)
    } catch (error) {
      if (error instanceof DocumentError) return error
      throw error
    }
    throw new Error('The document was opened.')
  }

  it('opens at the totals, with no repair, and is written and read back the same', { timeout: 120_000 }, () => {
    const input = full()
    // 20 scenarios of 100 steps of 100 hops and 100 shapes brought, and of 10,000 starts: 200,000 of each.
    at(input, 'factory').scenarios = Array.from({ length: 20 }, (_, i) => loaded(input, `s_${i}`, 100, 100, 10_000, 100))
    at(input, 'factory').kept = []
    const { doc, repairs } = parseDocument(input)
    expect(repairs).toBe(0)
    const scenarios = doc.factory?.scenarios ?? []
    expect(scenarios.reduce((sum, one) => sum + one.steps.reduce((hops, step) => hops + step.hops.length, 0), 0)).toBe(200_000)
    expect(scenarios.reduce((sum, one) => sum + one.starts.length, 0)).toBe(200_000)
    expect(showsIn(doc)).toBe(200_000)
    expect(problems(doc)).toEqual([])
    // A document at the totals is one a file can hold.
    const text = serializeDocument(doc)
    expect(text.length).toBeLessThan(100 * 1024 * 1024)
    const again = parseDocument(text)
    expect(again.repairs).toBe(0)
    expect(again.doc).toEqual(doc)
  })

  it('is refused as too large one hop past the total, with the count, before any of it is read', () => {
    const input = full()
    at(input, 'factory').scenarios = [...Array.from({ length: 20 }, (_, i) => loaded(input, `s_${i}`, 100, 100, 0)), loaded(input, 's_last', 1, 1, 0)]
    const error = refusal(input)
    expect(error.kind).toBe('too-large')
    expect(error.message).toBe('This diagram has 200,001 hops in the steps of its scenarios, more than the 200,000 Superglass can open.')
    // Counted as written, not as read: hops that name nothing count too, and so does a scenario written by id.
    const garbage = full()
    at(garbage, 'factory').scenarios = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`s_${i}`, { steps: Array.from({ length: 100 }, () => ({ hops: Array.from({ length: 100 }, () => 'nowhere') })) }]))
    expect(refusal(garbage).message).toBe('This diagram has 210,000 hops in the steps of its scenarios, more than the 200,000 Superglass can open.')
    expect(refusal(JSON.stringify(garbage)).kind).toBe('too-large')
  })

  it('is refused as too large one start past the total, with the count', () => {
    const input = full()
    at(input, 'factory').scenarios = [...Array.from({ length: 20 }, (_, i) => loaded(input, `s_${i}`, 0, 0, 10_000)), loaded(input, 's_last', 0, 0, 1)]
    const error = refusal(input)
    expect(error.kind).toBe('too-large')
    expect(error.message).toBe('This diagram has 200,001 starts in its scenarios, more than the 200,000 Superglass can open.')
  })

  it('is refused as too large one shape past the total of what its steps bring onto the stage, with the count, before any of it is read', () => {
    // 3.3 holds a step to 200 of them and gives no total; a hundred scenarios of 400 such steps are eight million.
    const input = full()
    at(input, 'factory').scenarios = [...Array.from({ length: 20 }, (_, i) => loaded(input, `s_${i}`, 100, 0, 0, 100)), loaded(input, 's_last', 1, 0, 0, 1)]
    const error = refusal(input)
    expect(error.kind).toBe('too-large')
    expect(error.message).toBe('This diagram has 200,001 shapes to bring onto the stage in the steps of its scenarios, more than the 200,000 Superglass can open.')
    // One fewer and it opens: the total is the most a document holds, not one more than it.
    const most = full()
    at(most, 'factory').scenarios = Array.from({ length: 20 }, (_, i) => loaded(most, `s_${i}`, 100, 0, 0, 100))
    expect(showsIn(parseDocument(most).doc)).toBe(200_000)
    // Counted as written, not as read: what names nothing counts too, and so does a scenario written by id.
    const garbage = full()
    at(garbage, 'factory').scenarios = Object.fromEntries(Array.from({ length: 3 }, (_, i) => [`s_${i}`, { steps: Array.from({ length: 400 }, () => ({ shows: Array.from({ length: 200 }, () => 'nowhere') })) }]))
    expect(refusal(garbage).message).toBe('This diagram has 240,000 shapes to bring onto the stage in the steps of its scenarios, more than the 200,000 Superglass can open.')
    expect(refusal(JSON.stringify(garbage)).kind).toBe('too-large')
  })

  it('a document that is within every limit of one step and one scenario and holds millions of them is refused, not opened to be written longer than a file may be', () => {
    // What the checker of the first revision opened: 40 scenarios of 400 steps of 200 shapes each, 3,200,000
    // references, a compact file of 77 million characters that opened with nothing said and that Save then wrote
    // as 136 million, more than a file may be. One list stands for every step here; the count is the same.
    const input = full()
    const shows = Array.from({ length: 200 }, () => shown)
    const one = clone(scenario(input))
    at(input, 'factory').scenarios = Array.from({ length: 40 }, (_, i) => ({ ...one, id: `s_${i}`, name: `Scenario ${i}`, whatIfs: undefined, starts: [], steps: Array.from({ length: 400 }, (_, k) => ({ id: `st_${k}`, say: '', hops: [], shows })) }))
    const error = refusal(input)
    expect(error.kind).toBe('too-large')
    expect(error.message).toBe('This diagram has 3,200,000 shapes to bring onto the stage in the steps of its scenarios, more than the 200,000 Superglass can open.')
  })

  it('counts what would be read: what is past the limit of its own list is cut with a warning, as it always was', () => {
    const input = full()
    // One step that claims 300,000 hops, and one scenario that claims 300,000 starts: each list is cut to its limit.
    const one = loaded(input, 's_one', 1, 0, 0)
    ;(one.steps as Raw[])[0].hops = Array.from({ length: 300_000 }, () => hop)
    one.starts = Array.from({ length: 300_000 }, () => start)
    at(input, 'factory').scenarios = [one]
    at(input, 'factory').kept = []
    const { doc, warnings } = parseDocument(input)
    expect(doc.factory?.scenarios[0].steps[0].hops).toHaveLength(100)
    expect(doc.factory?.scenarios[0].starts).toHaveLength(10_000)
    expect(warnings).toEqual(['Scenario "s_one": had 300,000 starts; kept the first 10,000.', 'Scenario "s_one", step "st_0": had 300,000 hops; kept the first 100.'])
    // The same for one step that claims 300,000 shapes to bring: it counts for the 200 that are read of it.
    const wide = full()
    const claiming = loaded(wide, 's_wide', 1, 0, 0)
    ;(claiming.steps as Raw[])[0].shows = Array.from({ length: 300_000 }, () => shown)
    at(wide, 'factory').scenarios = [claiming]
    at(wide, 'factory').kept = []
    const cut = parseDocument(wide)
    expect(cut.doc.factory?.scenarios[0].steps[0].shows).toHaveLength(200)
    expect(cut.warnings).toEqual(['Scenario "s_wide", step "st_0": had 300,000 shapes to bring onto the stage; kept the first 200.'])
    // Nor do scenarios past the hundredth count: they are not read.
    const many = full()
    at(many, 'factory').scenarios = Array.from({ length: 120 }, (_, i) => loaded(many, `s_${i}`, 20, 100, 0))
    at(many, 'factory').kept = []
    const read = parseDocument(many)
    expect(read.doc.factory?.scenarios).toHaveLength(100)
    expect(read.warnings).toEqual(['There were 120 scenarios, more than the 100 Superglass keeps; kept the first 100.'])
  })
})

describe('parseDocument reads the what-ifs of a scenario', () => {
  const list = ['factory', 'scenarios', 0, 'whatIfs']
  const change = { target: { node: 'n_a', diagram: 'g_inside' }, set: { workers: 2 } }
  const named = (value: unknown) => (value as Array<{ id: string; name: string }> | undefined)?.map((whatIf) => [whatIf.id, whatIf.name])

  it('keeps a what-if as it was written: its id, its name, its words and its changes, their times included', () => {
    const written = [{ id: 'w_1', name: 'A second reviewer', about: 'Two review where one did.', changes: [{ ...change, from: 60, until: 600, say: 'For ten minutes' }] }]
    expect(withValue(list, written)).toEqual({ value: written, warnings: [] })
    // One with no changes yet stays, as a step with no hops does.
    expect(withValue(list, [{ id: 'w_1', name: 'Not yet', changes: [] }])).toEqual({ value: [{ id: 'w_1', name: 'Not yet', changes: [] }], warnings: [] })
  })

  it('gives each what-if an id no other of the scenario has, and says so', () => {
    const twice = withValue(list, [{ id: 'w_1', name: 'One', changes: [change] }, { id: 'w_1', name: 'Two', changes: [change] }, { id: 'w_2', name: 'Three', changes: [] }])
    expect(named(twice.value)).toEqual([['w_1', 'One'], ['w_3', 'Two'], ['w_2', 'Three']])
    expect(twice.warnings).toEqual(['Two what-ifs in scenario "s_main" shared the id "w_1"; renamed the second one "w_3".'])

    const odd = withValue(list, [{ name: 'No id', changes: [change] }, { id: 'bad id!', name: 'Bad id', changes: [change] }, { id: 7, name: 'Seven', changes: [change] }, { id: 'constructor', name: 'Taken', changes: [] }])
    expect(named(odd.value)).toEqual([['w_1', 'No id'], ['w_2', 'Bad id'], ['7', 'Seven'], ['w_3', 'Taken']])
    expect(odd.warnings).toEqual([
      'What-if "7" in scenario "s_main": its id was a number; read as text.',
      'A what-if in scenario "s_main" had no id; named it "w_1".',
      'The what-if id "bad id!" in scenario "s_main" cannot be used; renamed it "w_2".',
      'The what-if id "constructor" in scenario "s_main" cannot be used; renamed it "w_3".',
    ])
    // The same id in two scenarios is two what-ifs: ids are unique within one scenario.
    const input = full()
    const second = { ...clone(scenario(input)), id: 's_other', name: 'Another' }
    ;(at(input, 'factory').scenarios as unknown[]).push(second)
    expect(expectSound(input).warnings).toEqual([])
  })

  it('leaves out what is not a what-if, and reads a list written by id', () => {
    const mixed = withValue(list, [{ id: 'a', name: 'Kept', changes: [] }, 'fast', null, 7, ['x']])
    expect(named(mixed.value)).toEqual([['a', 'Kept']])
    expect(mixed.warnings).toEqual([
      'Ignored a what-if in scenario "s_main" that was "fast", not an object.',
      'Ignored a what-if in scenario "s_main" that was empty, not an object.',
      'Ignored a what-if in scenario "s_main" that was 7, not an object.',
      'Ignored a what-if in scenario "s_main" that was a list, not an object.',
    ])
    expect(withValue(list, 'none')).toEqual({ value: undefined, warnings: ['"whatIfs" in scenario "s_main" was "none", not a collection of what-ifs; ignored.'] })
    const byId = withValue(list, JSON.parse('{ "w_1": { "name": "One", "changes": [] }, "__proto__": { "name": "Two", "changes": [] } }'))
    expect(named(byId.value)).toEqual([['w_1', 'One']])
    expect(byId.warnings).toEqual(['What-ifs in scenario "s_main" were stored by id instead of as a list; converted.', 'Ignored the unsafe key "__proto__" in "whatIfs" in scenario "s_main".'])
    // A scenario that has none has no such list.
    expect(withValue(list, [])).toEqual({ value: undefined, warnings: [] })
    expect(({} as Raw).name).toBeUndefined()
  })

  it('keeps at most 24 what-ifs, 40 changes in each and a name of 60 characters', () => {
    const many = withValue(list, Array.from({ length: 25 }, (_, i) => ({ id: `w_${i}`, name: `What-if ${i}`, changes: [] })))
    expect(named(many.value)).toHaveLength(FACTORY_LIMITS.whatIfs)
    expect(many.warnings).toEqual(['There were 25 what-ifs in scenario "s_main", more than the 24 Superglass keeps; kept the first 24.'])

    const busy = withValue(list, [{ id: 'a', name: 'Many', changes: Array.from({ length: 41 }, () => change) }])
    expect((busy.value as Array<{ changes: unknown[] }>)[0].changes).toHaveLength(FACTORY_LIMITS.whatIfChanges)
    expect(busy.warnings).toEqual(['Scenario "s_main", what-if "a": had 41 changes; kept the first 40.'])

    const names = withValue(list, [{ id: 'a', name: 'n'.repeat(61), changes: [] }, { id: 'b', name: '', changes: [] }, { id: 'c', name: 12, changes: [] }, { id: 'd', changes: [] }])
    expect(named(names.value)).toEqual([['a', 'n'.repeat(60)], ['b', 'What-if 2'], ['c', '12'], ['d', 'What-if 4']])
    expect(names.warnings).toEqual([
      'Scenario "s_main", what-if "a": "name" was too long, shortened to 60 characters.',
      'Scenario "s_main", what-if "b": "name" was empty; used "What-if 2".',
      'Scenario "s_main", what-if "c": "name" was 12, read as text.',
      'Scenario "s_main", what-if "d": filled in the missing "name".',
    ])
  })

  it('reads the changes of a what-if as a scenario\'s are: what names nothing is dropped, a field of the other sort is named', () => {
    const { value, warnings } = withValue(list, [
      {
        id: 'a',
        name: 'Gone',
        extra: 1,
        changes: [{ target: { node: 'n_gone' }, set: { workers: 2 } }, { target: { node: 'n_a', diagram: 'g_gone' }, set: {} }, { target: { edge: 'e_ab', diagram: 'g_inside' }, set: { share: 0.5, workers: 3 } }, 'faster', change],
      },
    ])
    expect((value as Array<{ changes: unknown[] }>)[0].changes).toEqual([{ target: { edge: 'e_ab', diagram: 'g_inside' }, set: { share: 0.5 } }, change])
    expect(warnings).toEqual([
      'Scenario "s_main", what-if "a": change 1 was removed: the shape "n_gone" does not exist.',
      'Scenario "s_main", what-if "a": change 2 was removed: the diagram "g_gone" does not exist.',
      'Scenario "s_main", what-if "a", change 3: "set.workers" is a property of a shape, and what this change names is a connector; ignored.',
      'Scenario "s_main", what-if "a": change 4 was removed: it was "faster", not an object.',
      'Ignored the unknown property "extra" on a what-if.',
    ])
  })
})

/**
 * A file as a save of today writes it where nothing of the drawing changed: byte for byte, with the mark that
 * is written in the place of the mark that it says inside.
 */
function savedToday(text: string): string {
  const mark = new RegExp(`^(\\{\\s*"format":\\s*")${marksPattern('drawing')}"`)
  expect(mark.test(text)).toBe(true)
  return text.replace(mark, `$1${markWritten('drawing')}"`)
}

describe('a drawing made before the AI factory plays at the first press of P (4.8, test 16; acceptance check 4)', () => {
  const old: Array<[name: string, text: string]> = [
    ['Tiny example', OLD_TINY],
    ['Kitchen sink', OLD_KITCHEN],
    ['Delivery workflow', OLD_DELIVERY],
  ]

  it.each(old)('%s: opens with no repair, its lead reaches an end as done, and nothing is written by opening or by playing', (_name, text) => {
    const { doc, repairs, warnings } = parseDocument(text)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    const [day] = BUILT_IN_SCENARIOS
    expect(day.id).toBe('builtin:day')
    const run = simulate(readFactory(doc), day, { part: 'lead' })
    // One piece of work, the lead, and it ends as done.
    const entered = run.items.filter((item) => item.parent === null)
    expect(entered).toHaveLength(1)
    expect(run.part).toBe('lead')
    expect(run.stopped).toBe('finished')
    expect(run.totals.started).toBe(1)
    expect(run.totals.done).toBe(1)
    expect(entered[0].fate).toBe('done')
    // Playing wrote nothing: the document is byte for byte the file it came from, under the mark that is written today.
    expect(serializeDocument(doc)).toBe(savedToday(text))
    expect(doc).toEqual(JSON.parse(savedToday(text)))
  })
})

describe('files saved before there was an AI factory open exactly as before', () => {
  // Saved with the Save of the app as it was before the AI factory (three of its examples).
  const old: Array<[name: string, text: string]> = [
    ['Tiny example', OLD_TINY],
    ['Kitchen sink', OLD_KITCHEN],
    ['Delivery workflow', OLD_DELIVERY],
  ]

  it.each(old)('%s: nothing is added, nothing is repaired, and it is written back byte for byte but for the mark inside, which is the one written today', (name, text) => {
    expect(text).not.toContain('"factory"')
    const { doc, warnings, repairs } = parseDocument(text)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(doc.name).toBe(name)
    expect(doc.version).toBe(1)
    // No AI factory part anywhere: not on the document, not on a shape or a connector of any of its diagrams.
    expect(doc).not.toHaveProperty('factory')
    for (const content of [doc, ...Object.values(doc.diagrams ?? {})]) {
      for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) expect(item).not.toHaveProperty('factory')
    }
    expect(JSON.stringify(doc)).not.toContain('"factory"')
    expect(doc).toEqual(JSON.parse(savedToday(text)))
    expect(serializeDocument(doc)).toBe(savedToday(text))
    // The file says the mark of an earlier word inside: nothing else of it is written anew.
    expect(JSON.parse(text).format).toBe(marksRead('drawing').at(-1))
  })
})
