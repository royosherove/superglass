import { describe, expect, it } from 'vitest'
import { bottleneckText, PLAYS, playsFor, shownBy } from '../factory/bottleneck'
import type { Tried } from '../factory/bottleneck'
import { readRun, simulate } from '../factory/engine'
import { findingsOf } from '../factory/findings'
import { numbersNobodySet, verdict } from '../factory/simulate'
import { constraintOf, sayConstraint, waitingAt, waitingText } from '../factory/waits'
import { lineAtReviewer } from '../factory/waits/testkit'
import type { ArchDocument, WhatIf } from '../model/types'
import { scenariosOf } from '../model/factory'
import { loadSample } from '../samples'
import { FactoryRequestError, readRunRequest, runScenario } from './factory'
import type { RunPlay, RunReport, RunRequest } from './factory'
import { applyOps } from './ops'
import type { SetScenarioOp } from './ops'
import { FACTORY_VIEW_IDS } from './view'
import type { UiFactoryView, ViewState } from './view'

/*
 * What the requests gain for "What work waits for, and the view Bottleneck" (ai-factory-toc.md, T8.2, T9.5 and
 * T9.8, item 10): a run request's "plays", "at" and "prove" and what the answer gains by them, said by the readers
 * of src/factory/waits and src/factory/bottleneck as they stand (how the answer is put together from them is held
 * in factory.bottleneck.test.ts, on readers that say something known); "addWhatIf" of the operation setScenario;
 * the fifth view's id.
 */

const NOW = '2026-11-23T12:00:00.000Z'

/** Why a request is refused, as the reader says it. */
function refused(input: unknown): string {
  try {
    readRunRequest(input)
  } catch (error) {
    expect(error).toBeInstanceOf(FactoryRequestError)
    return (error as Error).message
  }
  throw new Error('not refused')
}

describe('a run request: "plays", "at" and "prove"', () => {
  it('are read and kept as they are', () => {
    expect(readRunRequest({ part: 'load', plays: true, at: 431_100, prove: true })).toEqual({ part: 'load', plays: true, at: 431_100, prove: true })
    expect(readRunRequest({ plays: false, prove: false, at: 0 })).toEqual({ plays: false, prove: false, at: 0 })
    expect(readRunRequest({ at: 'worst' })).toEqual({ at: 'worst' })
    expect(readRunRequest({ at: ' Worst ' })).toEqual({ at: 'worst' })
    expect(readRunRequest({ at: 12.5 })).toEqual({ at: 12.5 })
    // Not said, or said as nothing: not there.
    expect(readRunRequest({ plays: null, at: null, prove: undefined })).toEqual({})
  })

  it('are refused, each by name, when they are not what they can be', () => {
    expect(refused({ plays: 'yes' })).toBe('"plays" must be true or false, not "yes".')
    expect(refused({ prove: 1 })).toBe('"prove" must be true or false, not 1.')
    expect(refused({ at: 'now' })).toBe('"at" must be a moment of the run in seconds (0 or more) or "worst", not "now".')
    expect(refused({ at: -1 })).toBe('"at" must be a moment of the run in seconds (0 or more) or "worst", not -1.')
    expect(refused({ at: '120' })).toContain('"at" must be a moment of the run in seconds')
    expect(refused({ at: Number.NaN })).toContain('"at" must be a moment of the run in seconds')
    expect(refused({ at: true })).toContain('"at" must be a moment of the run in seconds')
    // The three stand with the eight in the list a refusal names.
    expect(refused({ play: true })).toBe('Unknown field "play". Fields here: "scenario", "seed", "asDrawn", "part", "whatIf", "compare", "keep", "trace", "plays", "at", "prove", "lucks", "import", "phase".')
  })

  it('a run that is not asked for them has none of the three as data, and one that is asked has each, also when it is empty', () => {
    const { doc } = lineAtReviewer()
    const plain = runScenario(doc, { part: 'load' }, NOW)
    // A line grows in front of the one reviewer in this run: there is a bottleneck to name.
    expect(Math.max(...Object.values(plain.stations).map((totals) => totals.longestLine))).toBeGreaterThan(10)
    for (const key of ['plays', 'waiting', 'trials'] as const) expect(key in plain, key).toBe(false)
    const asked = runScenario(doc, { part: 'load', plays: true, at: 'worst', prove: true }, NOW)
    for (const key of ['plays', 'waiting', 'trials'] as const) expect(Array.isArray(asked[key]), key).toBe(true)
    // The run itself is the same run.
    expect({ ...asked, text: '', plays: undefined, waiting: undefined, trials: undefined, bottleneck: undefined }).toEqual({ ...plain, text: '', bottleneck: undefined })
  })

  it('says of the bottleneck what its own readers say, as data and in the text: nothing of its own', () => {
    const { doc, graph } = lineAtReviewer()
    const asked = runScenario(doc, { part: 'load', plays: true, at: 'worst', prove: true }, NOW)
    const scenario = scenariosOf(doc).find((one) => one.id === asked.scenario.id)!
    const run = simulate(graph, scenario, { part: 'load' })
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader)
    const constraint = constraintOf(run, graph, reader, said)
    // The sentence: the one `sayConstraint` says with what the trials have shown; where it says nothing, nothing is named.
    const say = sayConstraint(constraint, run, graph, shownBy(constraint, asked.trials ?? []))
    if (say === '') expect('bottleneck' in asked).toBe(false)
    else expect(asked.bottleneck).toEqual({ at: constraint.none === null && constraint.at !== null ? graph.stations.get(constraint.at)?.label : null, kind: constraint.kind, say, moment: constraint.moment })
    // The block: every line of `bottleneckText` for the agent, asked with the same things, stands in the run's text in order.
    // The text's last line says how many shapes run on usual numbers, so the block is told that it is said.
    const usualSaid = numbersNobodySet(doc, graph).unset > 0
    const block = bottleneckText(run, graph, reader, said, { doc, scenario, for: 'agent', plays: true, at: 'worst', trials: asked.trials ?? [], usualSaid })
    if (usualSaid) expect(asked.text.split(numbersNobodySet(doc, graph).say).length - 1).toBe(1)
    const lines = asked.text.split('\n')
    // What waits at that moment, as its one writer lists it: in the run's text those lines stand at the margin,
    // as the block's other lists do (T8.1), where their writer gives them stepped in.
    const waiting = waitingText(waitingAt(run, graph, reader, constraint.moment), { run, graph, reader }, { for: 'agent' })
    const listed = new Set(waiting.split('\n').slice(1))
    expect([...listed].some((line) => line !== line.trimStart())).toBe(true)
    let from = 0
    for (const written of block.split('\n').filter((one) => one.trim() !== '')) {
      const line = listed.has(written) ? written.trimStart() : written
      const at = lines.indexOf(line, from)
      expect(at, line).toBeGreaterThanOrEqual(from)
      from = at + 1
    }
    // What waits, as data: the lines of `waitingText` at that moment, without their heading.
    expect(asked.waiting).toEqual(waiting.split('\n').filter((one) => one.trim() !== '').slice(1).map((line) => line.trim().replace(/^[-•]\s+/, '')))
    // The things to try: the rows of `playsFor`, by id, in its order.
    const rows = playsFor({ run, graph, reader, doc, scenario, whatIf: null, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried: asked.trials ?? [], kept: [], adopted: null })
    expect((asked.plays ?? []).map((row) => [row.id, row.of, row.name, row.not])).toEqual(rows.map((row) => [row.play.id, row.play.of, row.play.name, row.not]))
    // The last line is still the one that says it is simulated.
    expect(asked.text.trimEnd().split('\n').pop()).toMatch(/^Simulated in Superglass, run/)
  })

  it('says how many shapes run on usual numbers once in a load’s text: in its last line, and not in the block above it', () => {
    const example = loadSample('review-bottleneck')!
    const text = runScenario(example, { scenario: 'One pull request in a busy week' }, NOW).text
    const lines = text.trimEnd().split('\n')
    const count = /\d+ of \d+ shapes run on usual numbers\./
    expect(lines[lines.length - 1]).toMatch(/^Simulated in Superglass, run 1\. \d+ of \d+ shapes run on usual numbers\.$/)
    expect(lines.filter((line) => count.test(line))).toHaveLength(1)
    // The block is there, and what it cannot say begins with something else.
    expect(lines.some((line) => line.startsWith('The bottleneck: Reviewers.'))).toBe(true)
    const cannot = lines.find((line) => line.startsWith('Cannot say:'))
    if (cannot !== undefined) expect(cannot).not.toMatch(count)
  })

  it('has the four fields of the answer as types, each optional', () => {
    const row: Tried = { whatIf: null, name: 'Works all hours', play: 'allHours', by: null, totals: null, constraint: null, before: null, trial: true }
    const play: RunPlay = { id: 'allHours', of: 2, name: 'Open when work is waiting', offer: null, not: 'Reviewers is open at all hours', tried: row }
    const more: Pick<RunReport, 'bottleneck' | 'plays' | 'waiting' | 'trials'> = {}
    const said: Required<Pick<RunReport, 'bottleneck' | 'plays' | 'waiting' | 'trials'>> = {
      bottleneck: { at: 'Reviewers', kind: 'hours', say: 'The bottleneck: Reviewers.', moment: 431_100 },
      plays: [play],
      waiting: ['Reviewers holds up 403: closed until Mon 09:00.'],
      trials: [row],
    }
    const none: NonNullable<RunReport['bottleneck']> = { at: null, kind: null, say: 'No bottleneck: it finishes what arrives.', moment: 0 }
    const request: RunRequest = { plays: true, at: 'worst', prove: true }
    expect([Object.keys(more), Object.keys(said), none.at, request.at]).toEqual([[], ['bottleneck', 'plays', 'waiting', 'trials'], null, 'worst'])
  })
})

describe('setScenario: "addWhatIf"', () => {
  /** The scenario "A working day" of the fixture as a document's own, with the what-ifs given; and its what-ifs after operations. */
  function withWhatIfs(whatIfs: unknown[] = []) {
    const { doc } = lineAtReviewer()
    return applyOps(doc, [{ op: 'setScenario', scenario: 'A working day', load: 'stream', ...(whatIfs.length > 0 ? { whatIfs } : {}) }]).doc
  }
  const whatIfsOf = (doc: ArchDocument): WhatIf[] => scenariosOf(doc).find((scenario) => scenario.name === 'A working day')?.whatIfs ?? []
  const add = (doc: ArchDocument, addWhatIf: unknown) => applyOps(doc, [{ op: 'setScenario', scenario: 'A working day', addWhatIf }])
  const SECOND = { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }

  it('is in the operation’s type, whole and as one change with the play beside it', () => {
    const op: SetScenarioOp = { op: 'setScenario', scenario: 'A working day', addWhatIf: { name: 'A second reviewer', about: 'One more at once.', play: 'oneMore', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } }
    const short: SetScenarioOp = { op: 'setScenario', scenario: 'A working day', addWhatIf: { preset: 'Works all hours', at: 'Reviewers', play: 'allHours' } }
    expect([op.addWhatIf?.play, short.addWhatIf?.play]).toEqual(['oneMore', 'allHours'])
  })

  it('adds one what-if and leaves the others as they are: last in the list, with a fresh id, its play, and marked as made by an agent', () => {
    const doc = withWhatIfs([{ name: 'Mine', about: 'What I tried.', changes: [{ shape: 'Reviewer', set: { takes: 900 } }] }, { name: 'Also mine', changes: [] }])
    const mine = whatIfsOf(doc)
    const made = add(doc, { ...SECOND, about: 'One more at once.', play: 'oneMore' })
    const after = whatIfsOf(made.doc)
    expect(after.slice(0, 2)).toEqual(mine)
    expect(after).toHaveLength(3)
    expect(after[2]).toEqual({ id: after[2].id, name: 'A second reviewer', about: 'One more at once.', play: 'oneMore', by: 'agent', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    expect(mine.map((one) => one.id)).not.toContain(after[2].id)
    // The person's own are not marked, and the document passed in is as it was.
    for (const one of after.slice(0, 2)) expect(one).not.toHaveProperty('by')
    expect(whatIfsOf(doc)).toEqual(mine)
    expect(made.warnings).toEqual([])
    // What the validator reads back is what was written: no repair.
    expect(whatIfsOf(JSON.parse(JSON.stringify(made.doc)) as ArchDocument)[2]).toEqual(after[2])
  })

  it('changes the one of that name, by its name: its changes, and its why and its play where they are said; it keeps its id, its place and who made it', () => {
    const doc = withWhatIfs([{ name: 'Mine', about: 'What I tried.', changes: [{ shape: 'Reviewer', set: { takes: 900 } }] }, { name: 'Also mine', changes: [] }])
    const [first, second] = whatIfsOf(doc)
    const changed = whatIfsOf(add(doc, { name: '  mine ', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] }).doc)
    expect(changed).toEqual([{ ...first, changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }] }, second])
    expect(changed[0]).not.toHaveProperty('by')
    const again = whatIfsOf(add(doc, { name: 'Mine', about: 'Three at once.', play: 'oneMore', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] }).doc)
    expect(again[0]).toMatchObject({ id: first.id, name: 'Mine', about: 'Three at once.', play: 'oneMore' })
    expect(again[0]).not.toHaveProperty('by')
    // One an agent added stays an agent's when it is changed, and stays one what-if.
    const twice = add(add(doc, { ...SECOND, play: 'oneMore' }).doc, { ...SECOND, changes: [{ shape: 'Reviewer', set: { workers: 4 } }] }).doc
    expect(whatIfsOf(twice)).toHaveLength(3)
    expect(whatIfsOf(twice)[2]).toMatchObject({ name: 'A second reviewer', play: 'oneMore', by: 'agent', changes: [{ set: { workers: 4 } }] })
  })

  it('by its id it is changed and may be renamed; a name another what-if has is refused', () => {
    const doc = withWhatIfs([{ name: 'Mine', changes: [] }, { name: 'Also mine', changes: [] }])
    const [first, second] = whatIfsOf(doc)
    const renamed = whatIfsOf(add(doc, { id: first.id, name: 'Two at once', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }).doc)
    expect(renamed.map((one) => [one.id, one.name])).toEqual([[first.id, 'Two at once'], [second.id, 'Also mine']])
    expect(() => add(doc, { id: first.id, name: 'Also mine', changes: [] })).toThrow(/"addWhatIf\.name" "Also mine" is also the name of another what-if of "A working day" \(.*\): .*Leave "id" out to change the one of that name\./)
    // An id nobody has makes a new one of that id.
    expect(whatIfsOf(add(doc, { id: 'w-agent', name: 'New', changes: [] }).doc)[2]).toMatchObject({ id: 'w-agent', name: 'New', by: 'agent' })
  })

  it('at 24 what-ifs one more is refused in the words of a list that is too long, and nothing is dropped; one of the 24 can still be changed', () => {
    const full = withWhatIfs(Array.from({ length: 24 }, (_, index) => ({ name: `Tried ${index + 1}`, changes: [] })))
    const before = JSON.stringify(full)
    expect(() => add(full, SECOND)).toThrow(/"addWhatIf" would bring "A working day" \(.*\) to 25 what-ifs; a scenario takes 24 at most\. Nothing was added and nothing was dropped: say that it is full\. To change one it has, send "addWhatIf" with its name: "Tried 1", .*"Tried 24"\./)
    expect(JSON.stringify(full)).toBe(before)
    // The whole list is refused in the same words when it is too long.
    expect(() => applyOps(full, [{ op: 'setScenario', scenario: 'A working day', whatIfs: Array.from({ length: 25 }, (_, index) => ({ name: `T${index}`, changes: [] })) }])).toThrow(/"whatIfs" holds 25 what-ifs; a scenario takes 24 at most\./)
    const changed = whatIfsOf(add(full, { name: 'Tried 7', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }).doc)
    expect(changed).toHaveLength(24)
    expect(changed[6]).toMatchObject({ name: 'Tried 7', changes: [{ set: { workers: 2 } }] })
  })

  it('is taken as the text of a run gives a thing to try: one change with "play" beside it', () => {
    const doc = withWhatIfs([{ name: 'Mine', changes: [] }])
    // A ready-made change brings its name; the play is kept with it.
    // A ready-made change brings its name, where the playbook has no thing to try of that id to name it; the play is kept with it.
    const ready = whatIfsOf(add(doc, { preset: 'Skip it', at: 'Reviewer', play: 'not.in.the.playbook' }).doc)
    expect(ready).toHaveLength(2)
    expect(ready[1]).toMatchObject({ name: 'Skip it', play: 'not.in.the.playbook', by: 'agent', changes: [{ target: { node: 'reviewer' } }] })
    // The same what-if, written whole, is the same what-if.
    const whole = whatIfsOf(add(doc, { play: 'not.in.the.playbook', changes: [{ preset: 'Skip it', at: 'Reviewer' }] }).doc)
    expect({ ...whole[1], id: '' }).toEqual({ ...ready[1], id: '' })
    // One made by a thing to try of the playbook goes by that thing's name, as the view's own Try names it: tried
    // by a person and by an agent, it is one what-if. A name that is written wins.
    for (const play of PLAYS.slice(0, 3)) {
      const made = add(doc, { preset: 'Skip it', at: 'Reviewer', play: play.id })
      expect(whatIfsOf(made.doc)[1]).toMatchObject({ name: play.name, play: play.id })
      expect(made.warnings).toEqual([])
      expect(whatIfsOf(add(made.doc, { shape: 'Reviewer', set: { takes: 600 }, play: play.id }).doc)).toHaveLength(2)
      expect(whatIfsOf(add(doc, { preset: 'Skip it', at: 'Reviewer', play: play.id, name: 'My own name' }).doc)[1].name).toBe('My own name')
    }
    // One the playbook does not have is kept, and the answer says where it will stand.
    if (PLAYS.length > 0) expect(add(doc, { preset: 'Skip it', at: 'Reviewer', play: 'not.in.the.playbook' }).warnings.join(' ')).toMatch(/"addWhatIf\.play" "not\.in\.the\.playbook" is not a thing to try of this build's playbook.*: the what-if is kept, and the tab Bottleneck lists it under "Other what-ifs"\./)
    // A change written out needs a name, since nothing brings one.
    const written = whatIfsOf(add(doc, { shape: 'Reviewer', set: { takes: 600 }, play: 'not.in.the.playbook', name: 'Ten minutes each', about: 'A third of the time.' }).doc)
    expect(written[1]).toEqual({ id: written[1].id, name: 'Ten minutes each', about: 'A third of the time.', play: 'not.in.the.playbook', by: 'agent', changes: [{ target: { node: 'reviewer' }, set: { takes: 600 } }] })
    expect(() => add(doc, { shape: 'Reviewer', set: { takes: 600 }, play: 'not.in.the.playbook' })).toThrow(/"addWhatIf\.name" is required: what the what-if is called/)
    // What is wrong inside it is said where it is.
    expect(() => add(doc, { preset: 'Skip itt', at: 'Reviewer', play: 'takeOut' })).toThrow(/"addWhatIf\.changes\[0\]\.preset" "Skip itt" is not a ready-made change for "Reviewer"/)
    expect(() => add(doc, { shape: 'Reviewer', set: { takes: 600 }, name: 'Ten', zzProbe: 1 })).toThrow(/unknown field "addWhatIf\.changes\[0\]\.zzProbe"/)
  })

  it('refuses what it cannot read, each by name: not an object, no changes, a play that is no id, an unknown field, and the whole list beside it', () => {
    const doc = withWhatIfs()
    expect(() => add(doc, 'A second reviewer')).toThrow(/"addWhatIf" must be one what-if like \{ "name": "A second reviewer", "play": "oneMore", "changes": .*, or one change with "play" beside it as the text of a run gives it, not "A second reviewer"\./)
    expect(() => add(doc, { name: 'No changes' })).toThrow(/"addWhatIf\.changes" is required: the list of changes to try/)
    expect(() => add(doc, { ...SECOND, play: 'one more' })).toThrow(/"addWhatIf\.play" "one more" cannot be used: it is the id of the thing to try that made the what-if/)
    expect(() => add(doc, { ...SECOND, zzProbe: 1 })).toThrow(/unknown field "addWhatIf\.zzProbe"\..*Fields here: "changes", "play", "name", "about", "id"\./)
    expect(() => applyOps(doc, [{ op: 'setScenario', scenario: 'A working day', whatIfs: [SECOND], addWhatIf: { name: 'Other', changes: [] } }])).toThrow(/"addWhatIf" adds one what-if and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two\./)
    // Said as nothing, it is not there; and the list of the operation's fields names it.
    expect(whatIfsOf(add(doc, null).doc)).toEqual([])
    expect(() => applyOps(doc, [{ op: 'setScenario', scenario: 'A working day', zzProbe: 1 }])).toThrow(/Fields here: .*"whatIfs", "addWhatIf", "clock", "index"\./)
  })

  it('makes a scenario with its first what-if, and copies a built-in scenario into the document for it', () => {
    const { doc } = lineAtReviewer()
    const made = add(doc, SECOND)
    expect(made.results[0]).toMatchObject({ op: 'setScenario', created: true })
    expect(whatIfsOf(made.doc)).toMatchObject([{ name: 'A second reviewer', by: 'agent' }])
  })

  it('the whole list given anew keeps, for a what-if whose name stays, the play that made it and who made it', () => {
    const doc = add(withWhatIfs([{ name: 'Mine', changes: [] }]), { ...SECOND, play: 'oneMore' }).doc
    const [mine, agents] = whatIfsOf(doc)
    const anew = applyOps(doc, [{ op: 'setScenario', scenario: 'A working day', whatIfs: [{ name: 'Mine', changes: [] }, { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] }, { name: 'New in the list', changes: [] }] }]).doc
    const [a, b, c] = whatIfsOf(anew)
    expect(a).toEqual(mine)
    expect(b).toMatchObject({ id: agents.id, play: 'oneMore', by: 'agent', changes: [{ set: { workers: 3 } }] })
    // One the list brings new is as the list always made it: no play, nobody marked.
    expect(c).not.toHaveProperty('play')
    expect(c).not.toHaveProperty('by')
  })
})

describe('the view’s state', () => {
  it('knows the fifth view by its id, and has "bottleneck" and "waiting" as sentences that may be absent', () => {
    expect(FACTORY_VIEW_IDS).toEqual(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])
    const view: UiFactoryView = 'bottleneck'
    const absent: Pick<ViewState, 'bottleneck' | 'waiting'> = {}
    const said: Required<Pick<ViewState, 'bottleneck' | 'waiting'>> = { bottleneck: 'The bottleneck: Reviewers. Its hours first.', waiting: 'Reviewers sets the pace: closed until Mon 09:00.' }
    expect([view, Object.keys(absent), Object.keys(said)]).toEqual(['bottleneck', [], ['bottleneck', 'waiting']])
  })
})
