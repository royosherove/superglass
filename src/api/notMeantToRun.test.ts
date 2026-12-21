import { describe, expect, it } from 'vitest'
import { adviseFactory, findingsAtRest } from '../factory/advice'
import { readFactory } from '../factory/engine'
import { QUIET_LINE } from '../factory/picture'
import { createDocument } from '../model/defaults'
import { notMeantToRun } from '../model/notMeantToRun'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { AskedError, readFactoryAsked } from './asked'
import { factoryReport, FactoryRequestError, runScenario, withKeptRun } from './factory'
import { describeFactory, describeScenario } from './factoryText'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * A drawing in which nothing says how work runs (src/model/saysWork.ts): the findings about running it are not
 * listed, a run that is asked is answered, and the key of an older file or script decides nothing. And the
 * factory's answer asked in parts ("only", "scenario"). The drawing is an architecture drawing: ten shapes,
 * nothing starts work.
 */
const ARCHITECTURE = [
  {op: 'addShape', kind: 'roundedBox', label: 'Web app', position: {x: 0, z: 0}},
  {op: 'addShape', kind: 'roundedBox', label: 'Mobile app', position: {x: 0, z: 200}},
  {op: 'addShape', kind: 'hexagon', label: 'API gateway', position: {x: 300, z: 100}},
  {op: 'addShape', kind: 'roundedBox', label: 'Orders', position: {x: 600, z: 0}},
  {op: 'addShape', kind: 'roundedBox', label: 'Payments', position: {x: 600, z: 200}},
  {op: 'addShape', kind: 'roundedBox', label: 'Notifier', position: {x: 900, z: 400}},
  {op: 'addShape', kind: 'pipe', label: 'Events', position: {x: 600, z: 400}},
  {op: 'addShape', kind: 'cylinder', label: 'Orders DB', position: {x: 900, z: 0}},
  {op: 'addShape', kind: 'cylinder', label: 'Ledger', position: {x: 900, z: 200}},
  {op: 'addShape', kind: 'cloud', label: 'Card network', position: {x: 1200, z: 200}},
  {op: 'connect', from: 'Web app', to: 'API gateway', label: 'request'},
  {op: 'connect', from: 'API gateway', to: 'Web app', label: 'response'},
  {op: 'connect', from: 'Mobile app', to: 'API gateway', label: 'request'},
  {op: 'connect', from: 'API gateway', to: 'Mobile app', label: 'response'},
  {op: 'connect', from: 'API gateway', to: 'Orders'},
  {op: 'connect', from: 'Orders', to: 'API gateway'},
  {op: 'connect', from: 'API gateway', to: 'Payments'},
  {op: 'connect', from: 'Payments', to: 'API gateway'},
  {op: 'connect', from: 'Orders', to: 'Orders DB', label: 'owns', factory: {role: 'link'}},
  {op: 'connect', from: 'Payments', to: 'Ledger', label: 'owns', factory: {role: 'link'}},
  {op: 'connect', from: 'Ledger', to: 'Card network', label: 'settles with', factory: {role: 'link'}},
  {op: 'connect', from: 'Orders', to: 'Events', label: 'publishes to', factory: {role: 'link'}},
  {op: 'connect', from: 'Events', to: 'Notifier', label: 'feeds', factory: {role: 'link'}},
]

const drawn = (ops: readonly unknown[] = []): ArchDocument => applyOps(createDocument('Architecture'), [...ARCHITECTURE, ...ops]).doc
/** The same drawing once it says how work runs: with one kind of work of its own. */
const working = (ops: readonly unknown[] = []): ArchDocument => madeToSayWork(drawn(ops))
/** The key of an older script, which is taken and decides nothing. */
const MARK = { op: 'setFactory', picture: true }
/** What the operation answers the key of an older script with, to the letter. */
const TAKEN = 'took "picture" as an older script sends it, which changes nothing now: whether the findings about running a drawing are listed is read from what it holds'
/** A story of the drawing whose second step cannot happen: the work is at Orders then, not at Payments. */
const STORY = { op: 'setScenario', scenario: 'An order', starts: ['Web app'], steps: [{ hop: 'Web app -> API gateway' }, { hop: 'Payments -> API gateway' }] }
/** The one sentence that heads a run where nothing in the drawing says how work runs: of the lead that was taken, of a load that was asked. */
const LEAD_SAID = 'Nothing in this drawing says how work runs, so this is the scenario\'s first piece of work alone: a load is worked out only where "part": "load" asks for it.'
const LOAD_SAID = 'Nothing in this drawing says how work runs: this load rests on the usual numbers of each kind of shape, which nobody set.'
const codes = (doc: ArchDocument): string[] => factoryReport(doc).problems.map((problem) => problem.code)

describe('a drawing in which nothing says how work runs', () => {
  it('lists no finding about running it: the answer opens with how many are not listed and what changes that, and "Nothing to fix." stands', () => {
    const before = working()
    expect(codes(before).length).toBeGreaterThanOrEqual(4)
    const doc = drawn()
    expect(notMeantToRun(doc)).toBe(true)
    expect(codes(doc)).toEqual([])
    expect(findingsAtRest(doc, readFactory(doc))).toBe(codes(before).length)
    const text = describeFactory(doc)
    expect(text.split('\n')[0]).toBe(
      `Nothing in this drawing says how work runs: ${codes(before).length} findings about running it are not listed, and no load is worked out unasked; what a story cannot do is still said, and check_diagram still checks how it is drawn. It says how work runs once it holds a shape that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape. One operation that does it: { "op": "addShape", "concept": "agent" }.`,
    )
    expect(text).toContain('\nNothing to fix.\n')
    expect(text).not.toContain('To fix (')
  })

  it('the key of an older file is named in no sentence, and no sentence says that the drawing is marked', () => {
    for (const doc of [drawn(), drawn([MARK])]) {
      for (const text of [describeFactory(doc), describeDocument(doc), QUIET_LINE]) expect(text).not.toMatch(/picture|marked as/i)
    }
  })

  it('a story of its own says how work runs: what it cannot do is said among every finding of the drawing', () => {
    const doc = drawn([STORY])
    expect(notMeantToRun(doc)).toBe(false)
    const problems = factoryReport(doc).problems
    expect(problems.map((problem) => problem.code)).toContain('stepCannotHappen')
    expect(problems.find((problem) => problem.code === 'stepCannotHappen')?.say).toContain('Step 2')
    expect(problems.length).toBeGreaterThan(1)
    expect(describeScenario(doc, doc.factory!.scenarios[0])).toContain('Cannot happen on the drawing as it is:')
  })

  it('a new shape with no way in raises nothing, the key of an older script changes nothing, and a kind of work brings every finding', () => {
    const quiet = drawn([{ op: 'addShape', kind: 'roundedBox', label: 'Audit log', position: { x: 1500, z: 0 } }])
    expect(codes(quiet)).toEqual([])
    for (const picture of [true, false]) {
      const sent = applyOps(quiet, [{ op: 'setFactory', picture }]).doc
      expect(notMeantToRun(sent)).toBe(true)
      expect(codes(sent)).toEqual([])
    }
    const says = madeToSayWork(quiet)
    expect(notMeantToRun(says)).toBe(false)
    expect(codes(says).length).toBeGreaterThanOrEqual(codes(working()).length)
    expect(describeFactory(says)).not.toContain('Nothing in this drawing says how work runs')
  })

  it('an end of a connector that names a shape inside that is not there is still said; one that only takes no part is not listed', () => {
    const inside = [
      { op: 'createSubDiagram', shape: 'Orders', name: 'Inside Orders' },
      { op: 'addShape', diagram: 'Inside Orders', kind: 'roundedBox', label: 'Handler', position: { x: 0, z: 0 } },
      { op: 'addShape', diagram: 'Inside Orders', kind: 'roundedBox', label: 'A remark', position: { x: 300, z: 0 }, factory: { role: 'none' } },
      { op: 'updateConnector', connector: { from: 'API gateway', to: 'Orders' }, toInside: 'A remark' },
    ]
    const noPart = drawn(inside)
    expect(notMeantToRun(noPart)).toBe(true)
    expect(adviseFactory(working(inside), readFactory(working(inside))).map((finding) => finding.code)).toContain('insideNamesNothing')
    expect(codes(noPart)).not.toContain('insideNamesNothing')
    // A file whose connector still names a shape inside that is gone: broken in the drawing, not in running it.
    const gone = structuredClone(noPart)
    const named = Object.values(gone.edges).find((one) => one.target.inside !== undefined)!.target.inside!
    delete Object.values(gone.diagrams!)[0].nodes[named]
    expect(codes(gone)).toContain('insideNamesNothing')
  })

  it('a load asked by name is worked out, the run of the same drawing once it says work, headed by one sentence that it rests on the usual numbers', () => {
    const load = runScenario(drawn(), { part: 'load' })
    expect(load.part).toBe('load')
    expect(load.text.split('\n')[0]).toBe(LOAD_SAID)
    expect({ ...load, basis: '', text: load.text.slice(LOAD_SAID.length + 1) }).toEqual({ ...runScenario(working(), { part: 'load' }), basis: '' })
  })

  it('with no part asked the first piece of work is run: one sentence says so where the scenario has a load, and nothing is said where it has none', () => {
    const day = runScenario(drawn())
    expect(runScenario(working()).part).toBe('load')
    expect(day.part).toBe('lead')
    expect(day.text.split('\n')[0]).toBe(LEAD_SAID)
    expect({ ...day, basis: '', text: day.text.slice(LEAD_SAID.length + 1) }).toEqual({ ...runScenario(working(), { part: 'lead' }), basis: '' })
    const story = runScenario(drawn([STORY, MARK]), { scenario: 'An order' })
    expect({ ...story, basis: '' }).toEqual({ ...runScenario(drawn([STORY]), { scenario: 'An order' }), basis: '' })
  })

  it('where the answer of a picture stood, a script reads the keys it read among those of a run, and no key "picture"', () => {
    const answer = runScenario(drawn([STORY, MARK]), { scenario: 'An order' })
    expect(answer).not.toHaveProperty('picture')
    expect(Object.keys(answer)).toEqual(Object.keys(runScenario(drawn([STORY]), { scenario: 'An order' })))
    expect(answer).toMatchObject({ scenario: { name: 'An order', builtIn: false }, part: 'lead', checks: [] })
    expect(answer.problems).toHaveLength(1)
    expect(answer.text).toContain(`About the scenario:\n  - ${answer.problems[0]}\n`)
    expect(runScenario(drawn([MARK]))).toMatchObject({ scenario: { id: 'builtin:day', name: 'A working day', builtIn: true }, problems: [] })
  })

  it('a keep, a moment and a comparison are done as on every drawing', () => {
    const doc = drawn([MARK])
    const kept = runScenario(doc, { keep: 'baseline' })
    expect(kept.kept).toMatchObject({ name: 'baseline' })
    expect(kept.text).toContain('Kept as "baseline": compare a later run with it')
    expect(runScenario(withKeptRun(doc, kept.kept!), { compare: 'baseline' }).comparison).toMatchObject({ with: 'baseline', what: 'kept' })
    expect(runScenario(doc, { part: 'load', at: 'worst' }).waiting).toEqual(runScenario(drawn(), { part: 'load', at: 'worst' }).waiting)
    expect(runScenario(doc, { part: 'load', at: 'worst' }).waiting).toBeDefined()
  })

  it('a comparison that names no run is refused in the words of every drawing', () => {
    const asked = { scenario: 'An order', compare: 'No such run' }
    const refused = (doc: ArchDocument): string => {
      try {
        runScenario(doc, asked)
      } catch (error) {
        if (error instanceof FactoryRequestError) return error.message
      }
      return 'not refused'
    }
    expect(refused(drawn([STORY, MARK]))).toBe(refused(drawn([STORY])))
    expect(refused(drawn([STORY, MARK]))).toContain('"compare" "No such run" is not "asDrawn", "noWhatIf", the name of a what-if of this scenario or the name of a kept run.')
  })

  it('what is refused of every drawing is refused of a picture in the same words, before the line is said', () => {
    const asked: Array<Record<string, unknown>> = [{ part: 'both' }, { speed: 2 }, { scenario: 'No such story' }, { scenario: 'An order', whatIf: 'No such what-if' }, { scenario: 'An order', phase: 'No such phase' }, { scenario: 'An order', asDrawn: true, plays: true }]
    for (const request of asked) {
      const refusal = (doc: ArchDocument): string => {
        try {
          runScenario(doc, request)
        } catch (error) {
          if (error instanceof FactoryRequestError) return error.message
        }
        return 'not refused'
      }
      expect(refusal(drawn([STORY, MARK])), JSON.stringify(request)).toBe(refusal(drawn([STORY])))
      expect(refusal(drawn([STORY, MARK])), JSON.stringify(request)).not.toBe('not refused')
    }
  })

  it('the lead asked for by name is worked out as before and gains no field, and so is every run of a drawing that is not marked', () => {
    const lead = runScenario(drawn([STORY, MARK]), { scenario: 'An order', part: 'lead' })
    const unmarked = runScenario(drawn([STORY]), { scenario: 'An order', part: 'lead' })
    expect(lead).not.toHaveProperty('picture')
    expect({ ...lead, basis: '' }).toEqual({ ...unmarked, basis: '' })
    expect(runScenario(drawn([STORY]), { scenario: 'An order' })).not.toHaveProperty('picture')
  })

  it('the key of an older script leaves the written text as it was, and the outline says the same with it and without', () => {
    const plain = drawn()
    const doc = applyOps(plain, [MARK]).doc
    const saved = serializeDocument(doc)
    expect(saved).toBe(serializeDocument(plain))
    expect(notMeantToRun(parseDocument(saved).doc)).toBe(true)
    expect(describeDocument(doc)).toContain(QUIET_LINE)
    expect(serializeDocument(drawn())).not.toContain('"picture"')
    expect(describeDocument(drawn())).toContain(QUIET_LINE)
    expect(describeDocument(working())).not.toContain('Nothing in this drawing says how work runs')
    // A drawing with no shape is told by its emptiness alone.
    expect(describeDocument(createDocument('Nothing yet'))).not.toContain('Nothing in this drawing says how work runs')
  })

  it('"setFactory" needs "office", takes the key of an older script and says that it changes nothing; a change says what the drawing came to say', () => {
    expect(() => applyOps(drawn(), [{ op: 'setFactory' }])).toThrow('"office" is required')
    expect(applyOps(drawn(), [MARK]).results[0].say).toBe(TAKEN)
    expect(applyOps(drawn(), [{ op: 'setFactory', office: { to: 18 }, picture: false }]).results[0].say).toBe(`set the office hours, and ${TAKEN}`)
    const plain = drawn()
    const sent = applyOps(plain, [MARK]).doc
    expect(describeChanges(plain, sent).join('\n')).not.toMatch(/says how work runs|marked/)
    expect(describeChanges(plain, madeToSayWork(plain)).join('\n')).toContain('the drawing now says how work runs: the findings about running it are listed')
    expect(describeChanges(madeToSayWork(plain), plain).join('\n')).toContain('nothing in the drawing says how work runs any more: the findings about running it are no longer listed')
  })
})


describe('the factory\'s answer in parts ("only", "scenario")', () => {
  const OTHER = { op: 'setScenario', scenario: 'A payment', starts: ['Mobile app'], steps: [{ hop: 'Mobile app -> API gateway' }, { hop: 'Orders -> API gateway' }] }
  const doc = drawn([STORY, OTHER])
  const whole = describeFactory(doc)

  it('with nothing asked the text is the whole, and "only": "findings" is its list alone', () => {
    expect(factoryReport(doc, {}).text).toBe(whole)
    const findings = factoryReport(doc, { only: 'findings' })
    expect(findings.text.startsWith('To fix (')).toBe(true)
    expect(whole).toContain(findings.text.trimEnd())
    expect(findings.text).not.toMatch(/^(Parts|Scenarios)$/m)
    expect(findings.text.split('\n').length).toBeLessThan(whole.split('\n').length / 2)
    expect(findings.problems).toEqual(factoryReport(doc).problems)
    expect(Object.keys(findings).sort()).toEqual(['problems', 'text'])
  })

  it('THE OWNER\'S PAIR, "only": "findings" with "scenario": the drawing\'s findings and that scenario\'s, none of another\'s', () => {
    const pair = factoryReport(doc, { only: 'findings', scenario: 'An order' })
    expect(pair.text).toContain('scenario "An order", step 2')
    expect(pair.text).not.toContain('A payment')
    expect(pair.problems.filter((problem) => 'scenario' in problem.at).map((problem) => problem.at)).toEqual([{ scenario: doc.factory!.scenarios[0].id, step: doc.factory!.scenarios[0].steps[1].id }])
    expect(pair.problems.some((problem) => !('scenario' in problem.at))).toBe(true)
    expect(pair.scenarios?.map((scenario) => scenario.name)).toEqual(['An order'])
  })

  it('"only": "scenarios" with "scenario" tells that scenario whole and nothing else; without it, the scenarios by name', () => {
    expect(factoryReport(doc, { only: 'scenarios', scenario: 'An order' }).text).toBe(describeScenario(doc, doc.factory!.scenarios[0]))
    const names = factoryReport(doc, { only: 'scenarios' })
    expect(names.text.split('\n')[0]).toBe('Scenarios')
    expect(names.text).toContain('"An order"')
    expect(names.text).toContain('"A payment"')
    // The data form holds the scenarios the text lists.
    const held = names.scenarios?.map((scenario) => scenario.name) ?? []
    expect(held).toEqual(expect.arrayContaining(['An order', 'A payment']))
    for (const name of held) expect(names.text).toContain(JSON.stringify(name))
    expect(names.problems).toEqual([])
  })

  it('"scenario" alone tells it whole in the whole answer, leaves out the findings of the others and ends with the line that names "only"', () => {
    const text = factoryReport(doc, { scenario: 'An order' }).text
    expect(text).toContain('\nParts\n')
    expect(text).toContain(describeScenario(doc, doc.factory!.scenarios[0]).trimEnd())
    expect(text).not.toContain('scenario "A payment", step 2')
    expect(text.trimEnd().split('\n').at(-1)).toBe('For less: "only": "findings" or "only": "scenarios".')
    expect(whole).not.toContain('For less')
  })

  it('a drawing with nothing to fix says so in one line', () => {
    const clean = applyOps(createDocument('Two'), [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 }, factory: { role: 'source' } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 300, z: 0 } },
      { op: 'connect', from: 'A', to: 'B' },
    ]).doc
    expect(factoryReport(madeToSayWork(clean), { only: 'findings' }).text.split('\n')[0]).toBe('Nothing to fix.')
  })

  it('a word that is none is refused with the read, the word and what is accepted; a scenario that is none, with the names', () => {
    expect(() => readFactoryAsked({ onyl: 'findings' })).toThrow(new AskedError('The factory\'s answer takes "only", "scenario" and nothing else: "onyl" is not known. Leave it out for the whole answer.'))
    expect(() => readFactoryAsked({ only: 'finding' })).toThrow('The factory\'s "only" must be "findings", "scenarios" or "movies", not "finding". Leave it out for the whole answer.')
    expect(() => readFactoryAsked(new URLSearchParams('only=findings&only=scenarios'))).toThrow('The factory\'s answer takes "only", "scenario" once: "only" is given more than once.')
    expect(readFactoryAsked(new URLSearchParams('only=findings&scenario=s3'))).toEqual({ only: 'findings', scenario: 's3' })
    expect(() => factoryReport(doc, { scenario: 'No such story' })).toThrow(/An order/)
  })
})

describe('"setFactory" with the key of an older script', () => {
  /** The drawing with a factory part of its own: its office hours were set. */
  const withPart = (): ArchDocument => drawn([{ op: 'setFactory', office: { from: 6, to: 14 } }])

  it.each([
    ['true, on a drawing with no factory part', drawn, true],
    ['false, on a drawing with no factory part', drawn, false],
    ['true, on a drawing with a factory part', withPart, true],
    ['false, on a drawing with a factory part', withPart, false],
  ] as const)('%s: the written text is as it was to the byte, no factory part is made, and the answer is the one sentence', (_name, make, picture) => {
    const before = make()
    const text = serializeDocument(before)
    const sent = applyOps(before, [{ op: 'setFactory', picture }])
    expect(serializeDocument(sent.doc)).toBe(text)
    expect(sent.doc.factory === undefined).toBe(before.factory === undefined)
    expect(sent.results[0].say).toBe(TAKEN)
  })

  it.each([true, false])('%s beside office hours: the hours are set and no key is written', (picture) => {
    const hours = { op: 'setFactory', office: { to: 19 } }
    const before = withPart()
    const sent = applyOps(before, [{ ...hours, picture }])
    expect(sent.doc.factory?.office).toEqual({ from: 6, to: 19, weekends: false })
    expect(serializeDocument(sent.doc)).toBe(serializeDocument(applyOps(before, [hours]).doc))
    expect(serializeDocument(sent.doc)).not.toContain('"picture"')
    expect(sent.results[0].say).toBe(`set the office hours, and ${TAKEN}`)
  })
})
