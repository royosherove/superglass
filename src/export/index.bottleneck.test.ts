import { beforeEach, describe, expect, it, vi } from 'vitest'
import { engine, factoryGraph, groundOf, openScenario, runReader, useRun } from '../factory'
import { bottleneckDocument, inLineAt, triedRows } from '../factory/bottleneck'
import { verdict } from '../factory/simulate'
import { constraintOf, heldLongest, sayHeld } from '../factory/waits'
import { hasLoad, isTour } from '../model/factory'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportText } from './index'

/*
 * The export "The bottleneck" with its real writer (ai-factory-toc.md, T8.2), on the examples as they ship: which
 * part of a scenario the text is made of. index.test.ts has the routing with the writer stood in for; here the
 * stores, the engine, the runtime and `bottleneckDocument` are the real things, so what a person reads is held.
 */

/** T6.1, "The lead alone": the one sentence a piece of work is read with. */
const ONE_PIECE = 'One piece of work shows what holds it, not what holds the factory back.'

/** What the strip and the view's card say of a lead that met no wait worth telling (T2.6). */
const NOTHING_HELD = 'Nothing held this piece of work up.'

/** Opens an example in AI factory with one of its scenarios in hand (null: its first), nothing on the stage but the lead. */
function open(sample: string, scenario: string | null): void {
  const doc = loadSample(sample)
  if (!doc) throw new Error('The example did not load')
  useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView('build')
  useDoc.getState().setDocument(doc)
  const named = scenario === null ? null : (useDoc.getState().doc.factory?.scenarios ?? []).find((one) => one.name === scenario)
  if (scenario !== null && !named) throw new Error(`The example has no scenario "${scenario}"`)
  useUI.getState().setScenario(named ? named.id : null)
  useRun.getState().setWhatIf(null)
  useRun.getState().follow(null)
}

/** The stage as the Bottleneck view sets it: it asks for the load, and the runtime plays the lead where there is none. */
async function stageAsBottleneck(): Promise<void> {
  useRun.getState().wantPart('load')
  useRun.getState().rerun()
  await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
}

/** The first and the last line of the file: a fence of three backticks, as no name of an example holds a backtick. */
const FENCE = '`'.repeat(3)

/**
 * What the writer says, read out of the file of the export: the file is that text in one fenced block of plain
 * text, and the writer's text ends in no line break (index.runTextBlocks.test.ts holds the block itself).
 */
function saidInFile(): string {
  const file = exportText('bottleneck')
  const [head, foot] = [`${FENCE}text\n`, `\n${FENCE}\n`]
  expect([file.slice(0, head.length), file.slice(-foot.length)]).toEqual([head, foot])
  return file.slice(head.length, -foot.length)
}

/** The block between the verdict and what follows it: the lines that say what holds work. */
function block(text: string): string[] {
  return text.split('\n\n')[2].split('\n')
}

describe('the export "The bottleneck" of a scenario that sends one piece of work (T3.3 "No load", T4.1 row 1, T4.3)', () => {
  beforeEach(() => {
    useRun.getState().wantPart('keep')
  })

  it('says what held the one piece of work, as the view\'s card does, and never a bottleneck or a thing to try', async () => {
    open('agent-platform-2027', 'An approval that waits over a weekend')
    expect(hasLoad(openScenario())).toBe(false)
    await stageAsBottleneck()
    const run = useRun.getState().run
    const reader = runReader()
    if (!run || !reader) throw new Error('No run on the stage')
    // The runtime plays the lead of a scenario with no load, whatever the view asked for.
    expect(run.part).toBe('lead')

    const text = saidInFile()
    const graph = factoryGraph()
    // The stage's own record, by the one writer, to the letter.
    expect(text).toBe(bottleneckDocument(run, graph, reader, verdict(run, graph, reader, null), { doc: useDoc.getState().doc, scenario: openScenario(), trials: triedRows(openScenario(), useRun.getState().tried) }))

    const blocks = text.split('\n\n')
    expect(blocks[0]).toBe('Scenario: An approval that waits over a weekend, one piece of work\nNo what-if')
    expect(blocks[1]).toMatch(/^Done in /)
    // The card's two parts for "No load": the sentence, then what held the lead, the longest first.
    const lead = reader.cases().find((one) => one.lead)
    if (!lead) throw new Error('The run has no lead')
    const held = heldLongest(run, graph, reader, lead.case, 3).map((wait) => sayHeld(wait, { run, graph, reader }))
    expect(held.length).toBeGreaterThan(0)
    expect(block(text)).toEqual([ONE_PIECE, ...held])
    expect(held[0]).toMatch(/^Held at Lead agent for an answer: .+\.$/)

    // Never said of one piece of work (T4.3): a bottleneck, where most of the waiting is, how sure, a worst
    // moment, the five and their things to try.
    for (const never of ['No bottleneck', 'The bottleneck', 'Most of the waiting', 'Not tried yet', 'Worst moment', ' of 5', 'Does not fit', 'Prove it', 'Watch:']) expect(text, never).not.toContain(never)
    expect(text.endsWith('Simulated in Superglass, run 1.')).toBe(true)
  })

  it('is the same text with no run on the stage, and from Build, which plays the lead too: the lead is worked out here', async () => {
    open('agent-platform-2027', 'An approval that waits over a weekend')
    await stageAsBottleneck()
    const staged = saidInFile()
    useRun.setState({ run: null, status: 'none' })
    const none = saidInFile()
    expect(none).toBe(staged)
    expect(block(none)[0]).toBe(ONE_PIECE)
  })

  it('reads the lead with the what-if that is on the stage, compared with the lead without it', async () => {
    open('agent-platform-2027', 'An approval that waits over a weekend')
    const whatIf = openScenario().whatIfs?.find((one) => one.name === 'Free its place while it waits')
    if (!whatIf) throw new Error('The scenario has no "Free its place while it waits"')
    useRun.getState().setWhatIf(whatIf.id)
    const text = saidInFile()
    const graph = factoryGraph()
    const run = engine.simulate(graph, openScenario(), { part: 'lead', whatIf: whatIf.id })
    const reader = engine.readRun(run, graph)
    const was = engine.simulate(graph, openScenario(), { part: 'lead' })
    expect(text).toBe(bottleneckDocument(run, graph, reader, verdict(run, graph, reader, was), { doc: useDoc.getState().doc, scenario: openScenario(), trials: triedRows(openScenario(), useRun.getState().tried) }))
    expect(text.split('\n\n')[0].split('\n').slice(0, 2)).toEqual(['Scenario: An approval that waits over a weekend, one piece of work', 'What if: Free its place while it waits'])
    expect(block(text)[0]).toBe(ONE_PIECE)
    expect(text).not.toContain(' of 5')
    expect(text).not.toContain('No bottleneck')
  })

  it('names no wait and no bottleneck where nothing held the one piece of work: the sentence, and under it at the most what the strip says there', () => {
    open('agent-platform-2027', 'What people see, what the agents did')
    expect(hasLoad(openScenario())).toBe(false)
    const text = saidInFile()
    expect(block(text)[0]).toBe(ONE_PIECE)
    // No wait is named. The one line that may stand under the sentence is what the strip and the view's card say
    // of such a lead, by the document's own writer once it says it: this file holds
    // which part of the scenario the text is made of, and stands in the way of neither wording.
    expect(block(text).slice(1).filter((line) => line !== NOTHING_HELD)).toEqual([])
    expect(text).not.toContain('Held at')
    expect(text).not.toContain('No bottleneck')
    expect(text).not.toContain('Spend less where there is room')
  })
})

describe('the export "The bottleneck" with a what-if on the stage: one text from whichever view it is asked (T8.2)', () => {
  beforeEach(() => {
    useRun.getState().wantPart('keep')
  })

  it('says where the line moved with both counts, and lists the what-if among what was tried, also where the load was never played in this session', () => {
    open('review-bottleneck', null)
    const scenario = openScenario()
    const whatIf = scenario.whatIfs?.find((one) => one.name === 'Two agents at once')
    if (!whatIf) throw new Error('The scenario has no "Two agents at once"')
    useRun.getState().setWhatIf(whatIf.id)
    // As from Build, Story or Observe on the lead: the runtime has no row of this load, with or without the what-if.
    expect(useRun.getState().tried).toEqual([])

    const text = saidInFile()
    const graph = factoryGraph()
    const run = engine.simulate(graph, scenario, { part: 'load', whatIf: whatIf.id })
    const was = engine.simulate(graph, scenario, { part: 'load' })
    const longest = run.totals.bottleneck
    if (longest === null) throw new Error('The run has no line')
    const now = inLineAt(run, graph, engine.readRun(run, graph), longest, run.ended)
    const before = inLineAt(was, graph, engine.readRun(was, graph), longest, was.ended)
    expect(run.totals.done).toBeLessThan(was.totals.done)
    expect(now).toBeGreaterThan(before)

    // The card's sentence of part 5 (T6.1, `sayAfter`), as the file made in the
    // Bottleneck view has it; under it the second line is named without its count (one count once).
    expect(block(text).slice(0, 2)).toEqual([
      `Less gets done: ${run.totals.done}, was ${was.totals.done}. The line moved to Coding agents: ${now} in line, was ${before}.`,
      'Not tried yet. A second line: Coding agents.',
    ])
    expect(block(text)).toContain(`Tried so far: Two agents at once: ${run.totals.done} done, was ${was.totals.done}.`)
    // Nothing is written into the runtime's trail by an export.
    expect(useRun.getState().tried).toEqual([])
  })

  it('leaves the rows the runtime has whole as they are: the text is the writer\'s of the runtime\'s own trail', () => {
    open('review-bottleneck', null)
    const scenario = openScenario()
    const whatIf = scenario.whatIfs?.find((one) => one.name === 'Two agents at once')
    if (!whatIf) throw new Error('The scenario has no "Two agents at once"')
    useRun.getState().setWhatIf(whatIf.id)
    const graph = factoryGraph()
    const run = engine.simulate(graph, scenario, { part: 'load', whatIf: whatIf.id })
    const reader = engine.readRun(run, graph)
    const was = engine.simulate(graph, scenario, { part: 'load' })
    const read = (record: typeof run) => constraintOf(record, graph, engine.readRun(record, graph), verdict(record, graph, engine.readRun(record, graph)))
    const longest = run.totals.bottleneck
    if (longest === null) throw new Error('The run has no line')
    // The trail as the runtime writes it once both records have stood whole and their bottlenecks were read, with a
    // mark in each row's summary that no row made anywhere else carries.
    const ground = groundOf(scenario)
    const row = (record: typeof run, id: string | null, name: string) => ({ whatIf: id, name, ground, summary: { ...engine.summarize(record, name, 'the runtime wrote this'), name: `${name} (the runtime's)` }, constraint: read(record) })
    const trail = [row(was, null, 'No what-if'), row(run, whatIf.id, whatIf.name)]
    useRun.setState({ tried: trail })
    try {
      const lines = { now: inLineAt(run, graph, reader, longest, run.ended), was: inLineAt(was, graph, engine.readRun(was, graph), longest, was.ended) }
      expect(saidInFile()).toBe(bottleneckDocument(run, graph, reader, verdict(run, graph, reader, was), { doc: useDoc.getState().doc, scenario, trials: triedRows(scenario, trail), lines }))
      expect(useRun.getState().tried).toBe(trail)
    } finally {
      useRun.setState({ tried: [] })
    }
  })
})

describe('the export "The bottleneck" after rounds that were kept (T3.5)', () => {
  beforeEach(() => {
    useRun.getState().wantPart('keep')
  })

  it('names each round before by its changes in words: the drawing is handed to the rows\' writer', () => {
    const doc = loadSample('review-bottleneck')
    if (!doc) throw new Error('The example did not load')
    // Two keeps: the scenario's own changes are now what two of its what-ifs set, the first kept before the second.
    const first = doc.factory?.scenarios?.[0]
    const kept = ['Six reviewers', 'Two agents at once'].map((name) => first?.whatIfs?.find((one) => one.name === name)?.changes[0])
    if (!first || !kept[0] || !kept[1]) throw new Error('The example has no such what-ifs')
    const [six, two] = [kept[0], kept[1]]
    first.changes = [six, two]
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(doc)
    useUI.getState().setScenario(null)
    useRun.getState().setWhatIf(null)
    const scenario = openScenario()
    expect(scenario.changes).toEqual([six, two])

    // The trail as the runtime leaves it: the run with no what-if of each round, the oldest ground first.
    const graph = factoryGraph()
    const run = engine.simulate(graph, scenario, { part: 'load' })
    const reader = engine.readRun(run, graph)
    const constraint = constraintOf(run, graph, reader, verdict(run, graph, reader))
    const row = (changes: typeof scenario.changes) => ({ whatIf: null, name: 'No what-if', ground: groundOf({ changes }), summary: engine.summarize(run, 'No what-if', 'then'), constraint })
    const trail = [row([]), row([six]), row([six, two])]
    useRun.setState({ tried: trail })
    try {
      const text = saidInFile()
      // What the rows' writer calls the two rounds before when it is handed the drawing, each a line of the file.
      const named = [...new Set(triedRows(scenario, trail, undefined, graph).map((one) => one.before))].filter((line) => line !== null)
      expect(named).toHaveLength(2)
      expect(named[0]).toMatch(/^Before, on top of Reviewers: /)
      for (const line of named) expect(text.split('\n')).toContain(line)
      // Never by a count of changes: that is what a caller with no drawing gets.
      expect(text).not.toMatch(/Before, on top of \d+ changes? of this scenario/)
    } finally {
      useRun.setState({ tried: [] })
    }
  })
})

describe('the export "The bottleneck" of the other scenarios: as it was', () => {
  beforeEach(() => {
    useRun.getState().wantPart('keep')
  })

  it('is of the load where the scenario has one, also while the stage plays its lead: the bottleneck and the five', () => {
    open('review-bottleneck', null)
    expect(hasLoad(openScenario())).toBe(true)
    const text = saidInFile()
    const graph = factoryGraph()
    const run = engine.simulate(graph, openScenario(), { part: 'load' })
    const reader = engine.readRun(run, graph)
    expect(text).toBe(bottleneckDocument(run, graph, reader, verdict(run, graph, reader, null), { doc: useDoc.getState().doc, scenario: openScenario(), trials: triedRows(openScenario(), useRun.getState().tried) }))
    expect(block(text)[0]).toMatch(/^The bottleneck: Reviewers\./)
    expect(text).toContain('2 of 5, get the most out of it:')
    expect(text).not.toContain(ONE_PIECE)
  })

  it('keeps a tour as the verdict has it: nothing arrives, and a tour has no lead to read', () => {
    open('agent-platform-2027', 'The platform, part by part')
    expect(isTour(openScenario())).toBe(true)
    const text = saidInFile()
    const graph = factoryGraph()
    const run = engine.simulate(graph, openScenario(), { part: 'load' })
    const reader = engine.readRun(run, graph)
    expect(text).toBe(bottleneckDocument(run, graph, reader, verdict(run, graph, reader, null), { doc: useDoc.getState().doc, scenario: openScenario(), trials: triedRows(openScenario(), useRun.getState().tried) }))
    expect(text.split('\n\n').slice(0, 2)).toEqual(['Scenario: The platform, part by part, a tour\nNo what-if', 'Nothing arrives in this scenario.'])
    // T4.1, row 2: the verdict's own sentence, then this one.
    expect(block(text)[0]).toBe('The scenario sets the limit, not the factory.')
    expect(text).not.toContain(ONE_PIECE)
  })
})
