import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun, Scenario, ScenarioChange, StationId, WhatIf } from '../../model/types'
import { fileOf, importsOf, loadedWith } from '../../testing/imports'
import { WINDOW_PACKAGES } from '../../testing/windowPackages'
import { readFactory, readRun, simulate } from '../engine'
import type { FactoryGraph, RunReader } from '../engine'
import { batchWithInbox, lineWithReviewer } from '../engine/testcases'
import { DAY, factory, factoryDoc, scenario } from '../engine/testkit'
import * as face from './index'
import { describeChange, expandPreset, expectations, keepInScenario, notes, nothingMoreWords, numbersNobodySet, resultsText, shapeToChange, thingsToTry, tryAllHours, tryLetGo, tryOneMore, verdict, verdictText, waitedMostText, whatChanged, whatIfPlate } from './index'
import type { Expectation, Plate, PlateInput, ScoreRow, Try, Verdict } from './index'

/**
 * The contract of Simulate's pure half (docs/design/ai-factory-spec.md, 10.3, 10.5, 10.6 and 10.9): the names
 * and the signatures other modules call, that each answers for real on a run the engine makes, and that nothing
 * of React, of a stylesheet, of a store or of the interface comes with them. What each
 * says, row by row of the tables, is tested beside the code that says it (src/ui/factory/simulate/model/).
 */

type Context = { scenario: Scenario; whatIf: WhatIf | null }
type Compared = Pick<FactoryRun, 'totals' | 'stations'>

/** The signatures: an export that takes or gives anything else does not compile. */
const judge: (run: FactoryRun, graph: FactoryGraph, reader: RunReader) => Verdict = verdict
const judgeAgainst: (run: FactoryRun, graph: FactoryGraph, reader: RunReader, was?: Compared | null) => Verdict = verdict
const changed: (now: FactoryRun, was: Compared, graph: FactoryGraph, context: Context) => string | null = whatChanged
const tries: (run: FactoryRun, graph: FactoryGraph, context: Context) => Try[] = thingsToTry
// With the record's reader the things to try follow the bottleneck where one limits what gets done (ai-factory-toc.md, T9.5).
const triesWith: (run: FactoryRun, graph: FactoryGraph, context: Context, reader?: RunReader | null) => Try[] = thingsToTry
// The three rules of the things to try, each by itself, and what else the Bottleneck chapter takes from this face (T9.5).
const rules: Array<(at: StationId, line: StationId, run: FactoryRun, graph: FactoryGraph, context: Context) => Try | null> = [tryAllHours, tryLetGo, tryOneMore]
const nothingMore: (done: number, was: number) => string = nothingMoreWords
const plate: (input: PlateInput) => Plate | null = whatIfPlate
const keep: (draft: Scenario, id: string) => void = keepInScenario
const waited: (run: FactoryRun, graph: FactoryGraph) => string = waitedMostText
const under: (run: FactoryRun, graph: FactoryGraph, comparing: boolean) => string[] = notes
const toChange: (run: FactoryRun, graph: FactoryGraph, reader: RunReader) => StationId | null = shapeToChange
const inWords: (change: ScenarioChange, graph: FactoryGraph) => string = describeChange
const preset: (preset: string, graph: FactoryGraph, at?: string) => ScenarioChange[] = expandPreset
const asText: (run: FactoryRun, graph: FactoryGraph, reader: RunReader, opts?: { was?: FactoryRun | null; whatIf?: WhatIf | null; doc?: ArchDocument }) => string = resultsText
const inOneSentence: (verdict: Verdict) => string = verdictText
const expected: (run: FactoryRun, graph: FactoryGraph) => Expectation[] = expectations
const usual: (doc: ArchDocument, graph: FactoryGraph) => { taking: number; unset: number; say: string } = numbersNobodySet

describe('Simulate, the pure half: the names other modules call', () => {
  const graph = factory([], [])
  const told = scenario()
  const run = simulate(graph, told)
  const reader = readRun(run, graph)

  it('says of a factory where nothing takes part that nothing does, plainly', () => {
    const said = judge(run, graph, reader)
    expect(said.kind).toBe('nothingTakesPart')
    expect(said.tone).toBe('plain')
    expect(inOneSentence(said)).toBe('Nothing here takes part in a run.')
  })

  it('offers nothing to try where nothing waits', () => {
    expect(tries(run, graph, { scenario: told, whatIf: null })).toEqual([])
    expect(toChange(run, graph, reader)).toBeNull()
  })

  it('gives no changes for a ready-made what-if that fits nothing', () => {
    expect(preset('A second reviewer', graph)).toEqual([])
    expect(preset('Skip it', graph, 'Reviewer')).toEqual([])
  })

  it('answers each of the others with words, or with none', () => {
    expect(changed(run, run, graph, { scenario: told, whatIf: null }) ?? '').toBeTypeOf('string')
    expect(Array.isArray(under(run, graph, false))).toBe(true)
    expect(inWords({ target: { node: 'gone' }, set: { workers: 2 } }, graph)).toBeTypeOf('string')
    expect(asText(run, graph, reader, { was: null, whatIf: null })).toBeTypeOf('string')
  })

  it('has every name it publishes, each a function', () => {
    const names = [
      // The seven of the contract (14.1), and the shape to change (10.3).
      'verdict', 'whatChanged', 'thingsToTry', 'notes', 'describeChange', 'expandPreset', 'resultsText', 'shapeToChange',
      // Beside them, for the card, the chat, the command line and the exports.
      'verdictText', 'keepLoadOffered', 'scorecard', 'headline', 'expectations', 'numbersNobodySet',
      'whatIfName', 'whatIfLines', 'whatIfsOf', 'whatIfOf', 'inForce', 'skipSet', 'adoptPatches', 'offersFor', 'offerOf', 'expand', 'describeChangeHere', 'workWords',
      // What the Bottleneck chapter takes from here (ai-factory-toc.md, T9.5).
      'tryAllHours', 'tryLetGo', 'tryOneMore', 'nothingMoreWords', 'whatIfPlate', 'keepInScenario', 'pushSentence', 'waitedMostText',
      // How a shape is named in a verdict, for the count over many lucks.
      'shapeName',
    ]
    expect(face.shapeName(graph, 'gone')).toBe('a shape that is gone')
    for (const name of names) expect((face as Record<string, unknown>)[name], name).toBeTypeOf('function')
    // The ready-made what-ifs for the whole factory lead with the five of 10.6, in its order.
    expect(face.FACTORY_PRESETS.slice(0, 5).map((preset) => preset.name)).toEqual(['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people'])
  })

  it('publishes nothing that only stands in: no name answers with a function that takes nothing and says nothing', () => {
    const text = readFileSync(fileURLToPath(new URL('./index.ts', import.meta.url)), 'utf8')
    // Every function of the face is one of the model folder's: this file declares none of its own.
    expect(text).not.toMatch(/^export function /m)
    expect(text).not.toMatch(/stand-in until|A stand-in/)
  })
})

describe('Simulate, the pure half: each name answers for real, on runs the engine makes', () => {
  const week = scenario({ name: 'A working week', load: 'stream', clock: { lasts: 5 * DAY } })
  const lineSpec = lineWithReviewer()
  const line = factory(lineSpec.shapes, lineSpec.connectors)
  const lineRun = simulate(line, week)
  const lineReader = readRun(lineRun, line)
  const batchSpec = batchWithInbox()
  const batch = factory(batchSpec.shapes, batchSpec.connectors)

  it('the verdict of a line whose reviewer reads a third of what arrives, and "Still" against the run it is compared with', () => {
    const said = judge(lineRun, line, lineReader)
    expect(said).toMatchObject({ kind: 'fallsBehind', tone: 'warn', at: 'reviewer', say: 'Falls behind at Reviewer' })
    expect(inOneSentence(said)).toMatch(/^Falls behind at Reviewer: [\d.]+ a day arrive there, [\d.]+ a day leave\.$/)
    const second: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2 } }]
    const withTwo = simulate(line, week, { extra: { changes: second } })
    expect(judgeAgainst(withTwo, line, readRun(withTwo, line), lineRun).say).toBe('Still falls behind at Reviewer')
    expect(judgeAgainst(withTwo, line, readRun(withTwo, line), null).say).toBe('Falls behind at Reviewer')
  })

  it('what changed, the notes and a change in words', () => {
    const second: WhatIf = { id: 'w', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const withTwo = simulate(line, week, { extra: { changes: second.changes } })
    expect(changed(withTwo, lineRun, line, { scenario: week, whatIf: second })).toMatch(/^(Done|Lead time|Lead time of the slow ones|People's time|Cost for each one done) .+, was .+\.$/)
    expect(under(lineRun, line, false)).toEqual([expect.stringMatching(/^\d+ still open at the end, the oldest for .+\.$/), `Lead time counts only the ${lineRun.totals.done} that finished.`])
    expect(inWords(second.changes[0], line)).toBe('Reviewer: 2 at once (drawn: 1)')
  })

  it('the shape to change and the things to try: the reviewer, also when the line is seen in the inbox', () => {
    expect(toChange(lineRun, line, lineReader)).toBe('reviewer')
    const offered = tries(lineRun, line, { scenario: week, whatIf: null })
    expect(offered[0]).toEqual({ id: 'oneMore', label: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    expect(offered.length).toBeLessThanOrEqual(2)
    for (const one of offered) expect(one.changes.length).toBeGreaterThan(0)
    // The call lets go: the line stands in the inbox, and one more at once belongs to the reviewer who serves it.
    const letsGo = simulate(batch, week, { extra: { changes: [{ target: { edge: 'ask' }, set: { parks: true } }] } })
    expect(letsGo.totals.bottleneck).toBe('inbox')
    expect(toChange(letsGo, batch, readRun(letsGo, batch))).toBe('reviewer')
  })

  it('what the Bottleneck chapter takes from this face answers for real (T9.5): the three rules, the plate of a what-if, a what-if kept, two sentences', () => {
    const context = { scenario: week, whatIf: null }
    // The line falls behind at its reviewer: one more at once and all hours fit there, and nobody asks anybody.
    expect(rules.map((rule) => rule('reviewer', 'reviewer', lineRun, line, context)?.id ?? null)).toEqual(['allHours', null, 'oneMore'])
    expect(triesWith(lineRun, line, context, null)).toEqual(tries(lineRun, line, context))
    expect(triesWith(lineRun, line, context, lineReader).every((one) => one.changes.every((change) => 'node' in change.target && change.target.node === 'reviewer'))).toBe(true)
    expect(nothingMore(108, 108)).toBe('Nothing more gets done: 108, was 108.')
    expect(waited(lineRun, line)).toContain('Reviewer')
    // The plate of a what-if: "What if" over its change in words, on the shape it changes.
    const second: WhatIf = { id: 'w', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const withTwo = simulate(line, week, { extra: { changes: second.changes } })
    expect(plate({ run: withTwo, graph: line, whatIf: second, compared: lineRun, scope: '', waitsMost: null })).toEqual({ id: 'simulate.whatIf.reviewer', at: { node: 'reviewer' }, title: 'What if', text: '2 at once (drawn: 1)', tone: 'plain' })
    expect(plate({ run: lineRun, graph: line, whatIf: null, compared: null, scope: '', waitsMost: null })).toBeNull()
    // "Keep its changes in this scenario": the what-if's changes become the scenario's own, and the what-if is gone.
    const draft: Scenario = { ...week, changes: [], whatIfs: [second] }
    keep(draft, 'w')
    expect(draft.changes).toEqual(second.changes)
    expect(draft.whatIfs ?? []).toEqual([])
  })

  it('the card as data passes on, as a field of the row "Lead time", whether its "was" is the slow time (`ScoreRow.wasIsSlow`): nobody reads it off the words', () => {
    const rowsOf = (changes: ScenarioChange[] | null): ScoreRow[] => {
      const run = changes ? simulate(line, week, { extra: { changes } }) : lineRun
      const whatIf: WhatIf | null = changes ? { id: 'w', name: 'Another reviewer', changes } : null
      return face.scorecard({ run, graph: line, scenario: week, whatIf, compared: changes ? { totals: lineRun.totals, stations: lineRun.stations, name: 'No what-if' } : null, problems: [] }).rows
    }
    const lead = (rows: ScoreRow[]): ScoreRow => {
      const row = rows.find((one) => one.id === 'leadTime')
      if (!row) throw new Error('the card has no row "Lead time"')
      return row
    }
    // A reviewer who takes twenty-one minutes for twenty: the typical times read the same, so "was" is the slow one.
    const slow = lead(rowsOf([{ target: { node: 'reviewer' }, set: { takes: 1260 } }]))
    const isSlow: ScoreRow['wasIsSlow'] = slow.wasIsSlow
    expect(isSlow).toBe(true)
    expect(slow.was).toMatch(/ slow$/)
    expect(slow.detail).toMatch(/ slow$/)
    // A second reviewer moves the typical time: "was" is that one, and the row has no such field.
    const typical = lead(rowsOf([{ target: { node: 'reviewer' }, set: { workers: 2 } }]))
    expect(typical.was).toBeDefined()
    expect(typical.was).not.toMatch(/ slow$/)
    expect('wasIsSlow' in typical).toBe(false)
    // No other row ever carries it, and with nothing compared none does.
    for (const changes of [[{ target: { node: 'reviewer' }, set: { takes: 1260 } }], [{ target: { node: 'reviewer' }, set: { workers: 2 } }], null] as Array<ScenarioChange[] | null>) {
      for (const row of rowsOf(changes)) if (row.id !== 'leadTime' || changes === null) expect('wasIsSlow' in row, `${row.id}`).toBe(false)
    }
    // Beside a run that finished nothing (here a kept summary with no lead time) "was" is "none": no slow time, so no such field.
    const none = lead(face.scorecard({ run: lineRun, graph: line, scenario: week, whatIf: null, compared: { totals: { ...lineRun.totals, leadTime: null }, stations: lineRun.stations, name: 'Nothing finished' }, problems: [] }).rows)
    expect(none.was).toBe('none')
    expect(none.better).toBeNull()
    expect('wasIsSlow' in none).toBe(false)
  })

  it('a ready-made what-if by its name: for the whole factory, and "Skip it" for one shape', () => {
    // Every call that ends at a waiting place lets go: on the batch that is the step's ask of the inbox.
    expect(preset('Free their place while waiting for people', batch)).toEqual([{ target: { edge: 'ask' }, set: { parks: true } }])
    // Twice the work: the source sends twice as often (every 20 minutes as drawn).
    expect(preset('Twice the work', line)).toEqual([{ target: { node: 'tickets' }, set: { every: 600 } }])
    // "Skip it" at a shape, by what is written on it and by its id: the changes of 10.6, rule 9.
    const skipped = preset('Skip it', line, 'Reviewer')
    expect(skipped).toEqual(preset('Skip it', line, 'reviewer'))
    expect(skipped).toHaveLength(1)
    expect(skipped[0].target).toEqual({ node: 'reviewer' })
    expect(skipped[0].set).toMatchObject({ by: 'code', workers: 0, takes: 0, hours: 'always', outcomes: { approved: 1 }, catches: 0 })
    // A name no row has, and a row that fits nothing here, give no changes.
    expect(preset('No such what-if', line)).toEqual([])
    expect(preset('Skip it', line, 'Nobody')).toEqual([])
  })

  it('the results as text: the scenario, the verdict as the card says it, and the last line', () => {
    const text = asText(lineRun, line, lineReader)
    const lines = text.split('\n')
    expect(lines[0]).toMatch(/^Scenario: A working week/)
    expect(lines).toContain(inOneSentence(judge(lineRun, line, lineReader)))
    expect(lines.filter(Boolean).at(-1)).toMatch(/^Simulated in Superglass, run 1\./)
    // With a what-if and the run it is compared with: the what-if by its name, its change in words, and "was".
    const second: WhatIf = { id: 'w', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const withTwo = simulate(line, week, { extra: { changes: second.changes } })
    const compared = asText(withTwo, line, readRun(withTwo, line), { was: lineRun, whatIf: second })
    expect(compared).toContain('A second reviewer')
    expect(compared).toContain(inWords(second.changes[0], line))
    expect(compared).toContain(`Still falls behind at Reviewer`)
    expect(compared).toMatch(/was /)
  })

  it('the expectations of a scenario with their answers, and how many shapes run on usual numbers', () => {
    const asked = scenario({ name: 'A working week', load: 'stream', clock: { lasts: 5 * DAY }, expects: [{ measure: 'done', is: 'over', value: 1 }, { measure: 'leadTimeSlow', is: 'under', value: 60 }] })
    const run = simulate(line, asked)
    const answers = expected(run, line)
    expect(answers).toHaveLength(2)
    expect(answers.map((one) => one.met)).toEqual([true, false])
    for (const one of answers) {
      expect(one.say).toBeTypeOf('string')
      expect(one.say.length).toBeGreaterThan(0)
      expect(one.answer.length).toBeGreaterThan(0)
    }
    // Every number of the fixture is spelled out on its shapes: none of them runs on usual numbers.
    const doc = factoryDoc(lineSpec.shapes, lineSpec.connectors)
    const said = usual(doc, readFactory(doc))
    expect(said.unset).toBe(0)
    expect(said.taking).toBe(lineSpec.shapes.length)
    expect(said.say).toBeTypeOf('string')
  })
})

describe('Simulate, the pure half: what comes with it', () => {
  const model = 'src/ui/factory/simulate/model/'
  const loaded = loadedWith('src/factory/simulate/index.ts')

  it('is the code of the model folder, published under these names', () => {
    const fromModel = loaded.files.filter((file) => file.startsWith(model))
    expect(fromModel).toContain(`${model}verdict.ts`)
    expect(fromModel).toContain(`${model}words.ts`)
    expect(fromModel).toContain(`${model}whatIf.ts`)
  })

  it('brings no React, no three.js, no stylesheet and no store', () => {
    for (const [name, importer] of [...loaded.packages, ...loaded.others]) {
      expect(WINDOW_PACKAGES.some((begins) => name.startsWith(begins)), `${importer} imports ${name}`).toBe(false)
      expect(/\.(css|svg|png)(\?.*)?$/.test(name), `${importer} imports ${name}`).toBe(false)
    }
    for (const file of loaded.files) {
      expect(file.endsWith('.tsx'), `${file} is a component`).toBe(false)
      expect(file.startsWith('src/store/'), `${file} is a store`).toBe(false)
      expect(['src/factory/runStore.ts', 'src/factory/stage.ts', 'src/factory/playback.ts', 'src/factory/index.ts'].includes(file), `${file} is the runtime`).toBe(false)
    }
  })

  it('brings no file of the interface but the model folder, and nothing of the scene', () => {
    for (const file of loaded.files) {
      expect(file.startsWith('src/ui/') && !file.startsWith(model), `${file} is the interface's`).toBe(false)
      expect(file.startsWith('src/scene/') || file.startsWith('src/commands/') || file.startsWith('src/app/'), `${file} is the app's`).toBe(false)
    }
  })

  it('the model files it publishes import the model, the engine, the words, the findings and what work waits for, and no more: types too', () => {
    // `src/factory/waits/` is the one reader of what work waits for and of the bottleneck (ai-factory-toc.md, T9.1):
    // a pure folder that is no view's and stands below this one, so that the things to try may ask it (T4.4).
    // `src/factory/teams/` is the one reader of teams and of the hand-offs between them in a run: pure, no view's,
    // and asked for the two blocks the results' text gains in a drawing with teams.
    const allowed = ['src/model/', 'src/factory/engine/', 'src/factory/words/', 'src/factory/findings/', 'src/factory/waits/', 'src/factory/teams/', 'src/factory/simulate/types.ts', model]
    const published = loaded.files.filter((file) => file.startsWith(model))
    expect(published.length).toBeGreaterThan(5)
    for (const file of published) {
      for (const { from } of importsOf(file)) {
        const target = fileOf(from, file)
        expect(target, `${file} imports the package ${from}`).not.toBeNull()
        if (target === null) continue
        expect(allowed.some((place) => target.startsWith(place)), `${file} imports ${target}`).toBe(true)
      }
    }
  })
})
