import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { constraintOf } from '../../../../factory/waits'
import { scenariosOf } from '../../../../model/factory'
import type { ArchDocument, Scenario, ScenarioChange, StationId } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { scorecard } from './score'
import { shapeToChange, thingsToTry, verdict, verdictText } from './verdict'

/**
 * Simulate's things to try on the examples as they ship, with the rule that names the bottleneck as it stands in
 * the tree (ai-factory-toc.md, T4.4 and the table of T4.1; checks 1 g, 8 and 12 of T12). Nothing is handed in
 * here: the card is asked as the app asks it, and `constraintOf` of src/factory/waits answers for itself. What
 * the things to try do with each answer of the rule is held without it, in tries.test.ts; when a test of this
 * file turns and that file is green, the rule moved on one of the six grounds of T4.1's table.
 *
 * No figure of a run is written down but the two a rule names (19 done, was 13): where a number is said,
 * it is the engine's of that run.
 */

const review = loadSample('review-bottleneck')
const reference = loadSample('agent-platform-2027')
const busyWeek = review ? scenariosOf(review).find((one) => one.name === 'One pull request in a busy week') : undefined
const monthEnd = reference ? scenariosOf(reference).find((one) => one.name === 'Month-end close' && one.starts.some((start) => (start.count ?? 1) === 40)) : undefined
const budget = reference ? scenariosOf(reference).find((one) => one.name === 'A budget runs out' && one.load === 'stream') : undefined

/** A load of an example as the runtime runs it: with one of the scenario's own what-ifs by its name, on top of changes of the scenario's own. */
function load(doc: ArchDocument, scenario: Scenario, opts: { whatIf?: string; own?: ScenarioChange[]; extra?: ScenarioChange[] } = {}) {
  const graph = readFactory(doc)
  const told: Scenario = opts.own ? { ...scenario, changes: [...scenario.changes, ...opts.own] } : scenario
  const on = opts.whatIf === undefined ? null : ((told.whatIfs ?? []).find((one) => one.name === opts.whatIf) ?? null)
  const changes = [...(on?.changes ?? []), ...(opts.extra ?? [])]
  const run = simulate(graph, told, { part: 'load', ...(on ? { whatIf: on.id } : {}), ...(changes.length > 0 ? { extra: { changes } } : {}) })
  const reader = readRun(run, graph)
  const id = (label: string): StationId => [...graph.stations.values()].find((station) => station.label === label)?.id ?? ''
  const node = (label: string) => ({ node: graph.stations.get(id(label))?.nodeId ?? '' })
  const card = scorecard({ run, graph, scenario: told, whatIf: on, compared: null, problems: [], reader, doc })
  const row = card.rows.find((one) => one.id === 'waitsMost')
  return { graph, run, reader, told, on, card, row, id, node, done: run.totals.done }
}

const ALL_HOURS = 'Try: works all hours'
const ONE_MORE = 'Try: one more at once'
const SET_AT_REVIEWERS = 'What gets done is set at Reviewers.'

describe('"Review becomes the bottleneck", the busy week: the things to try are for the bottleneck (T4.4, R1)', () => {
  it('as drawn the row names Reviewers already: works all hours, then one more at once, and no line above', () => {
    expect(review && busyWeek).toBeTruthy()
    if (!review || !busyWeek) return
    const { graph, run, reader, card, row, id, node } = load(review, busyWeek)
    expect(verdictText(card.verdict)).toMatch(/^Falls behind at Reviewers: /)
    expect(row).toMatchObject({ value: 'Reviewers', toChange: id('Reviewers') })
    expect(card.tries).toEqual([
      { id: 'allHours', label: ALL_HOURS, changes: [{ target: node('Reviewers'), set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: node('Reviewers'), set: { workers: 3 } }] },
    ])
    expect(shapeToChange(run, graph, reader)).toBe(id('Reviewers'))
  })

  it('with "Reviewer agents take the routine ones" (check 12): both are for Reviewers, under "What gets done is set at Reviewers."; Shift+Y and the row go where they went', () => {
    if (!review || !busyWeek) return
    const { graph, run, reader, told, on, card, row, id, node } = load(review, busyWeek, { whatIf: 'Reviewer agents take the routine ones' })
    expect(verdictText(card.verdict)).toMatch(/^Falls behind at Reviewers: /)
    expect(card.tries).toEqual([
      { id: 'allHours', label: ALL_HOURS, above: SET_AT_REVIEWERS, changes: [{ target: node('Reviewers'), set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: node('Reviewers'), set: { workers: 3 } }] },
    ])
    // The row "Waits most" is a measure and stays one: the longest line is at Coding agents, and that is where
    // a click on the row and Shift+Y go, as before this chapter.
    expect(row).toMatchObject({ value: 'Coding agents', at: id('Coding agents'), toChange: id('Coding agents') })
    expect(shapeToChange(run, graph, reader)).toBe(id('Coding agents'))
    // Asked without the record's reader, as built: one more at once where the line is longest.
    expect(thingsToTry(run, graph, { scenario: told, whatIf: on })).toEqual([{ id: 'oneMore', label: ONE_MORE, changes: [{ target: node('Coding agents'), set: { workers: 7 } }] }])
  })

  it('with "Six reviewers": one more reviewer is offered, not one more coding agent, and it is the one that gets more done (T4.4)', () => {
    if (!review || !busyWeek) return
    const six = load(review, busyWeek, { whatIf: 'Six reviewers' })
    expect(verdictText(six.card.verdict)).toMatch(/^Falls behind at Coding agents: /)
    expect(six.row).toMatchObject({ value: 'Coding agents' })
    const offered = six.card.tries
    expect(offered[0].above).toBe(SET_AT_REVIEWERS)
    const oneMore = offered.find((one) => one.id === 'oneMore')
    expect(oneMore?.changes).toEqual([{ target: six.node('Reviewers'), set: { workers: 7 } }])
    expect(offered.every((one) => one.changes.every((change) => 'node' in change.target && change.target.node === six.node('Reviewers').node))).toBe(true)
    // The trial: a seventh reviewer gets more done; a seventh coding agent, which the card offered before, does not.
    const seventhReviewer = load(review, busyWeek, { whatIf: 'Six reviewers', extra: oneMore?.changes })
    const seventhAgent = load(review, busyWeek, { whatIf: 'Six reviewers', extra: [{ target: six.node('Coding agents'), set: { workers: 7 } }] })
    expect(seventhReviewer.done).toBeGreaterThan(six.done * 1.05)
    expect(seventhAgent.done).toBeLessThanOrEqual(six.done * 1.01)
  })

  it('on the ground "Reviewers: works all hours" (the walk, step g): the first Try is for Reviewers, under the line; Shift+Y selects the shape the row names', () => {
    if (!review || !busyWeek) return
    const graph = readFactory(review)
    const reviewers = [...graph.stations.values()].find((station) => station.label === 'Reviewers')
    const kept = load(review, busyWeek, { own: [{ target: { node: reviewers?.nodeId ?? '' }, set: { hours: 'always' } }] })
    expect(verdictText(kept.card.verdict)).toMatch(/^Falls behind at Coding agents: /)
    expect(kept.card.tries).toEqual([{ id: 'oneMore', label: ONE_MORE, above: SET_AT_REVIEWERS, changes: [{ target: kept.node('Reviewers'), set: { workers: 3 } }] }])
    expect(kept.row).toMatchObject({ value: 'Coding agents', toChange: kept.id('Coding agents') })
    expect(shapeToChange(kept.run, kept.graph, kept.reader)).toBe(kept.id('Coding agents'))
  })

  it('with "Nothing goes to people first" the bottleneck is Coding agents, where the line is longest: as built', () => {
    if (!review || !busyWeek) return
    const { graph, run, reader, told, on, card, node } = load(review, busyWeek, { whatIf: 'Nothing goes to people first' })
    expect(card.tries).toEqual([{ id: 'oneMore', label: ONE_MORE, changes: [{ target: node('Coding agents'), set: { workers: 7 } }] }])
    expect(card.tries).toEqual(thingsToTry(run, graph, { scenario: told, whatIf: on }))
    expect(constraintOf(run, graph, reader, verdict(run, graph, reader))).toMatchObject({ none: null, limits: 'done' })
  })
})

describe('"Review becomes the bottleneck", a working day: too few at once at the bottleneck', () => {
  const workingDay = review ? scenariosOf(review).find((one) => one.name === 'A working day') : undefined

  it('offers "Try: one more at once" at Reviewers, under the line, though Reviewers is busy under 85% of the whole day; and it is the one that gets more done', () => {
    expect(review && workingDay).toBeTruthy()
    if (!review || !workingDay) return
    const day = load(review, workingDay)
    expect(verdictText(day.card.verdict)).toMatch(/^Falls behind at Coding agents: /)
    // The rule names Reviewers, too few at once: its busy is counted from the moment work first reached it.
    expect(constraintOf(day.run, day.graph, day.reader, verdict(day.run, day.graph, day.reader))).toMatchObject({ none: null, at: day.id('Reviewers'), kind: 'tooFew' })
    expect(day.run.stations[day.id('Reviewers')].busy).toBeLessThan(0.85)
    expect(day.card.tries).toEqual([{ id: 'oneMore', label: ONE_MORE, above: SET_AT_REVIEWERS, changes: [{ target: day.node('Reviewers'), set: { workers: 3 } }] }])
    // Shift+Y and the row stay with the longest line.
    expect(day.row).toMatchObject({ value: 'Coding agents', toChange: day.id('Coding agents') })
    expect(shapeToChange(day.run, day.graph, day.reader)).toBe(day.id('Coding agents'))
    // The figures the rule names: 19 done with a third reviewer, was 13; a seventh coding agent gets no more done.
    const third = load(review, workingDay, { extra: day.card.tries[0].changes })
    const seventh = load(review, workingDay, { extra: [{ target: day.node('Coding agents'), set: { workers: 7 } }] })
    expect([day.done, third.done]).toEqual([13, 19])
    expect(seventh.done).toBeLessThanOrEqual(day.done)
  })
})

describe('the reference: where no bottleneck limits what gets done, the card is as built (T4.4; check 8 and the end of check 12)', () => {
  it('"Month-end close" keeps "Try: works all hours", for the reviewer who takes what waits in Inbox; Shift+Y goes to Reviewer', () => {
    expect(reference && monthEnd).toBeTruthy()
    if (!reference || !monthEnd) return
    const { graph, run, reader, card, row, id, node } = load(reference, monthEnd)
    expect(verdictText(card.verdict)).toMatch(/^All 40 done in /)
    expect(card.tries).toEqual([{ id: 'allHours', label: ALL_HOURS, above: 'Reviewer takes what waits in Inbox.', changes: [{ target: node('Reviewer'), set: { hours: 'always' } }] }])
    expect(card.tries).toEqual(thingsToTry(run, graph, { scenario: monthEnd, whatIf: null }))
    expect(row).toMatchObject({ value: 'Inbox, for Reviewer', toChange: id('Reviewer') })
    expect(shapeToChange(run, graph, reader)).toBe(id('Reviewer'))
    // The rule names no bottleneck here: the factory finishes what is listed.
    expect(constraintOf(run, graph, reader, verdict(run, graph, reader)).none).toBe('keepsUp')
  })

  it('"A budget runs out": most of the work fails, the things to try are as built and Shift+Y goes to the shape the verdict names', () => {
    expect(reference && budget).toBeTruthy()
    if (!reference || !budget) return
    const { graph, run, reader, card, id } = load(reference, budget)
    expect(card.verdict).toMatchObject({ kind: 'mostFails', at: id('Mail stream') })
    expect(card.tries).toEqual(thingsToTry(run, graph, { scenario: budget, whatIf: null }))
    expect(shapeToChange(run, graph, reader)).toBe(id('Mail stream'))
  })
})
