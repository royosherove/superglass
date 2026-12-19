import { describe, expect, it, vi } from 'vitest'
import type { Scenario, ScenarioChange, WhatIf } from '../../model/types'
import { summarize } from '../engine'
import { groundOf } from '../waits'
import type { Constraint, TriedRun } from '../waits'
import { AT_REVIEWER, atReviewer } from './testkit'
import { NO_WHAT_IF, triedRows } from './tried'
import type { Kept } from './types'

/**
 * The rows of the dock "Tried" (ai-factory-toc.md, T3.5 and T9.2), on a record of the product's engine: what the
 * file keeps, with the numbers the runtime's trail has; the trials that are in no file; the rounds before.
 *
 * The playbook's order is another seat's list (`PLAYS`), so here it is three entries in the order T5.3 has them.
 */
vi.mock('./plays', async (importOriginal) => {
  const real = await importOriginal<typeof import('./plays')>()
  const play = (id: string, of: 1 | 2 | 3 | 4 | 5, name: string) => ({ id, of, name, offer: () => ({ not: 'Not asked here.' }) })
  return { ...real, PLAYS: [play('allHours', 2, 'Open when work is waiting'), play('startLess', 3, 'Start no more than it finishes'), play('oneMore', 4, 'One more at once')] }
})

const fixture = atReviewer()
const MOVED: Constraint = { ...AT_REVIEWER, kind: 'hours' }

/** A row of the trail: a whole record of the load, with what it got done set so that rows can be told apart. */
function ran(whatIf: string | null, name: string, done: number, ground = '', constraint: Constraint | null = AT_REVIEWER): TriedRun {
  const summary = summarize(fixture.run, name, '2026-11-23T18:00:00.000Z')
  return { whatIf, name, ground, summary: { ...summary, totals: { ...summary.totals, done } }, constraint }
}

const whatIf = (id: string, name: string, more: Partial<WhatIf> = {}): WhatIf => ({ id, name, changes: [], ...more })
const withWhatIfs = (whatIfs: WhatIf[], changes: ScenarioChange[] = []): Scenario => ({ ...fixture.scenario, whatIfs, changes })
const OWN: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2 }, say: 'A second reviewer' }]
const SLOWER: ScenarioChange = { target: { node: 'tickets' }, set: { every: 600 } }
/** A ground as its one writer writes it: nothing for no change of its own, else the JSON of the changes, without their words. */
const ground = (changes: ScenarioChange[]): string => groundOf({ changes })
const ON_OWN = ground(OWN)

describe('the rows of what was tried (T3.5, `triedRows`)', () => {
  it('begin with "No what-if", which has no numbers until the trail has its run', () => {
    expect(triedRows(fixture.scenario, [])).toEqual([{ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false }])
    const [first] = triedRows(fixture.scenario, [ran(null, 'No what-if', 8)])
    expect(first).toMatchObject({ whatIf: null, name: NO_WHAT_IF, totals: { done: 8 }, constraint: AT_REVIEWER, before: null, trial: false })
  })

  it('say what the run of a row outgrew, where it ended too big, and nothing of that of a run that was whole', () => {
    const cut: TriedRun = { ...ran(null, 'No what-if', 8), summary: { ...ran(null, 'No what-if', 8).summary, outgrew: 'alive' } }
    expect(triedRows(fixture.scenario, [cut])[0]).toMatchObject({ totals: { done: 8 }, outgrew: 'alive' })
    expect(triedRows(fixture.scenario, [ran(null, 'No what-if', 8)])[0]).not.toHaveProperty('outgrew')
  })

  it('list every what-if of the file: those of the playbook first, in its order, then the others as the file has them', () => {
    const scenario = withWhatIfs([
      whatIf('w1', 'Nothing goes to people first'),
      whatIf('w2', 'Six reviewers', { play: 'oneMore' }),
      whatIf('w3', 'Two agents at once', { play: 'startLess' }),
      whatIf('w4', 'An entry this build does not know', { play: 'fromLater' }),
      whatIf('w5', 'Open when work is waiting', { play: 'allHours', by: 'agent' }),
      whatIf('w6', 'A second reviewer', { play: 'oneMore' }),
    ])
    const rows = triedRows(scenario, [])
    expect(rows.map((row) => row.name)).toEqual([
      'No what-if',
      'Open when work is waiting',
      'Two agents at once',
      'Six reviewers',
      'A second reviewer',
      'Nothing goes to people first',
      'An entry this build does not know',
    ])
    expect(rows.map((row) => row.play)).toEqual([null, 'allHours', 'startLess', 'oneMore', 'oneMore', null, 'fromLater'])
    expect(rows.map((row) => row.by)).toEqual([null, 'agent', null, null, null, null, null])
    expect(rows.every((row) => row.totals === null && row.constraint === null && row.before === null && !row.trial)).toBe(true)
    expect(rows.slice(1).map((row) => row.whatIf)).toEqual(['w5', 'w3', 'w2', 'w6', 'w1', 'w4'])
  })

  it('give each row the numbers of the newest whole record the trail has for it; a row with none has none', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' }), whatIf('w2', 'Two agents at once', { play: 'startLess' })])
    const rows = triedRows(scenario, [ran(null, 'No what-if', 8), ran('w1', 'Six reviewers', 20), ran(null, 'No what-if', 9), ran('w1', 'Six reviewers', 21, '', MOVED)])
    expect(rows.map((row) => [row.name, row.totals?.done ?? null])).toEqual([
      ['No what-if', 9],
      ['Two agents at once', null],
      ['Six reviewers', 21],
    ])
    expect(rows[2].constraint).toBe(MOVED)
  })

  it('list the trials of "Prove it" that are in no file after the what-ifs, the newest of each, and leave a deleted what-if out', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Open when work is waiting', { play: 'allHours' })])
    const rows = triedRows(scenario, [
      ran(null, 'No what-if', 8),
      ran('w1', 'Open when work is waiting', 30),
      ran('t1', 'Trial: Reviewer 2 at once', 14),
      ran('gone', 'A what-if a person deleted', 99),
      ran('t2', 'Trial: Tickets 2 at once', 8),
      ran('t3', 'Trial: Reviewer 2 at once', 15),
    ])
    expect(rows.map((row) => [row.name, row.whatIf, row.trial, row.totals?.done ?? null])).toEqual([
      ['No what-if', null, false, 8],
      ['Open when work is waiting', 'w1', false, 30],
      ['Trial: Tickets 2 at once', null, true, 8],
      ['Trial: Reviewer 2 at once', null, true, 15],
    ])
    expect(rows.every((row) => row.before === null)).toBe(true)
  })

  it('keep the rows of the round before under "Before, as drawn:", once the scenario has changes of its own', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' })], OWN)
    const trail = [ran(null, 'No what-if', 8), ran('w1', 'Six reviewers', 20), ran('t1', 'Trial: Reviewer 2 at once', 14), ran(null, 'No what-if', 14, ON_OWN), ran('w1', 'Six reviewers', 22, ON_OWN)]
    expect(triedRows(scenario, trail).map((row) => [row.name, row.totals?.done ?? null, row.before, row.trial])).toEqual([
      ['No what-if', 14, null, false],
      ['Six reviewers', 22, null, false],
      ['No what-if', 8, 'Before, as drawn:', false],
      ['Six reviewers', 20, 'Before, as drawn:', false],
      ['Trial: Reviewer 2 at once', 14, 'Before, as drawn:', true],
    ])
  })

  it('keep the row of the what-if that was kept with the round it was run on, under the name and the id it had', () => {
    // "Keep this change and look for the next bottleneck" made the what-if's changes the scenario's own and took the what-if out of the scenario.
    const left = [whatIf('w2', 'Six reviewers', { play: 'oneMore' })]
    const trail = [ran('w1', 'Open when work is waiting', 30), ran('t1', 'Trial: Reviewer 2 at once', 14), ran(null, 'No what-if', 8), ran(null, 'No what-if', 30, ON_OWN)]
    const rows = triedRows(withWhatIfs(left, OWN), trail, [{ play: 'allHours', for: 'reviewer', ground: ON_OWN }])
    expect(rows.map((row) => [row.name, row.whatIf, row.totals?.done ?? null, row.before, row.trial])).toEqual([
      ['No what-if', null, 30, null, false],
      ['Six reviewers', 'w2', null, null, false],
      ['No what-if', null, 8, 'Before, as drawn:', false],
      ['Open when work is waiting', 'w1', 30, 'Before, as drawn:', false],
      ['Trial: Reviewer 2 at once', null, 14, 'Before, as drawn:', true],
    ])
    // The first row of a round with no what-if and no trial is that round's "No what-if": what the dock compares with.
    expect(rows.filter((row) => row.before !== null && row.whatIf === null && !row.trial).map((row) => row.name)).toEqual(['No what-if'])
    // Taken back, that ground is the round in hand again, and a what-if the scenario no longer has is not in it.
    // The round that was undone is no "Before": the scenario no longer stands on its ground.
    expect(triedRows(withWhatIfs(left), trail).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', 8, null],
      ['Six reviewers', null, null],
      ['Trial: Reviewer 2 at once', 14, null],
    ])
  })

  it('name a round before by what was kept to make it, looked up by its ground, and never print the ground', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' })], [...OWN, SLOWER])
    const both = ground([...OWN, SLOWER])
    const trail = [ran('w1', 'Six reviewers', 20), ran(null, 'No what-if', 8), ran(null, 'No what-if', 14, ON_OWN), ran(null, 'No what-if', 12, both)]
    const kept: Kept[] = [
      { play: 'allHours', for: 'reviewer', ground: ON_OWN },
      { play: 'startLess', for: 'reviewer', ground: both },
    ]
    expect(triedRows(scenario, trail, kept).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', 12, null],
      ['Six reviewers', null, null],
      ['No what-if', 14, 'Before, on top of Open when work is waiting:'],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 20, 'Before, as drawn:'],
    ])
    // A round that stood on two keeps names both, in the order they were kept. The what-if that was run as drawn
    // is no longer in this scenario: its row stays with its round.
    const third = withWhatIfs([], [...OWN, SLOWER, { target: { node: 'reviewer' }, set: { takes: 900 } }])
    expect(triedRows(third, trail, kept).filter((row) => row.before !== null).map((row) => [row.name, row.before])).toEqual([
      ['No what-if', 'Before, on top of Open when work is waiting · Start no more than it finishes:'],
      ['No what-if', 'Before, on top of Open when work is waiting:'],
      ['No what-if', 'Before, as drawn:'],
      ['Six reviewers', 'Before, as drawn:'],
    ])
    for (const row of triedRows(third, trail, kept)) expect(row.before ?? '').not.toMatch(/[[{"]/)
  })

  it('say a ground no keep made by how many changes it stood on, and leave out one that cannot be read as changes', () => {
    const scenario = withWhatIfs([], [...OWN, SLOWER, { target: { node: 'reviewer' }, set: { takes: 900 } }])
    // The last ground is no list of changes: the scenario's own changes are not known to stand on it.
    const trail = [ran(null, 'No what-if', 14, ON_OWN), ran(null, 'No what-if', 12, ground([...OWN, SLOWER])), ran(null, 'No what-if', 3, 'a1b2c3')]
    expect(triedRows(scenario, trail).map((row) => [row.totals?.done ?? null, row.before])).toEqual([
      [null, null],
      [12, 'Before, on top of 2 changes of this scenario:'],
      [14, 'Before, on top of 1 change of this scenario:'],
    ])
    // A keep of a what-if that is no thing to try's has no name to say; nor has a keep that left another ground.
    const kept: Kept[] = [
      { play: null, for: null, ground: ON_OWN },
      { play: 'allHours', for: 'reviewer', ground: ground([SLOWER]) },
    ]
    expect(triedRows(scenario, trail, kept).map((row) => row.before)).toEqual([null, 'Before, on top of 2 changes of this scenario:', 'Before, on top of 1 change of this scenario:'])
  })

  it('have no numbers for this round until a record was made on the changes that were just kept', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' })], OWN)
    expect(triedRows(scenario, [ran(null, 'No what-if', 8), ran('w1', 'Six reviewers', 20)]).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', null, null],
      ['Six reviewers', null, null],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 20, 'Before, as drawn:'],
    ])
  })

  it('take the round with no change again when the change is taken back: a round that was undone is no "Before"', () => {
    // Keep this change and look for the next bottleneck, then Mod+Z twice: the what-if is back, the scenario has no change of its own.
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' })])
    const trail = [ran(null, 'No what-if', 8), ran('w1', 'Six reviewers', 20), ran(null, 'No what-if', 14, ON_OWN), ran('w1', 'Six reviewers', 22, ON_OWN)]
    const kept: Kept[] = [{ play: 'oneMore', for: 'reviewer', ground: ON_OWN }]
    // One round: "No what-if" and the thing tried. The rows of the undone round stay in the trail and are not listed.
    expect(triedRows(scenario, trail, kept).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', 8, null],
      ['Six reviewers', 20, null],
    ])
    // Done again (Mod+Shift+Z), the scenario stands on that ground: it is the round in hand, and the first is before it.
    expect(triedRows(withWhatIfs([], OWN), trail, kept).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', 14, null],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 20, 'Before, as drawn:'],
    ])
    // A round stays "Before" only while every change of its ground is still one of the scenario's own, in their order.
    const further = withWhatIfs([], [SLOWER])
    expect(triedRows(further, [...trail, ran(null, 'No what-if', 5, ground([SLOWER]))], kept).map((row) => [row.name, row.totals?.done ?? null, row.before])).toEqual([
      ['No what-if', 5, null],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 20, 'Before, as drawn:'],
    ])
  })

  it('keep a round whose change a later keep took the place of: the same number of the same shape, another value', () => {
    // A second reviewer kept, then one more kept in its place, then one more: the scenario holds ONE change all along.
    const three: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 3 } }]
    const four: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 4 } }]
    const trail = [
      ran(null, 'No what-if', 8),
      ran('w1', 'Six reviewers', 14),
      ran(null, 'No what-if', 14, ON_OWN),
      ran('w2', 'One more at once', 20, ON_OWN),
      ran(null, 'No what-if', 20, ground(three)),
      ran('w3', 'One more at once', 24, ground(three)),
      ran(null, 'No what-if', 24, ground(four)),
    ]
    const listed = (scenario: Scenario, graph?: typeof fixture.graph) => triedRows(scenario, trail, [], graph).map((row) => [row.name, row.totals?.done ?? null, row.before])
    const one = 'Before, on top of 1 change of this scenario:'
    expect(listed(withWhatIfs([], four))).toEqual([
      ['No what-if', 24, null],
      ['No what-if', 20, one],
      ['One more at once', 24, one],
      ['No what-if', 14, one],
      ['One more at once', 20, one],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 14, 'Before, as drawn:'],
    ])
    // With the drawing in hand each of those rounds is named by what it stood on, so the two are told apart.
    expect([...new Set(listed(withWhatIfs([], four), fixture.graph).map(([, , before]) => before))]).toEqual([null, 'Before, on top of Reviewer: 3 at once:', 'Before, on top of Reviewer: 2 at once:', 'Before, as drawn:'])
    // The last keep undone: the round on four at once was begun after the one in hand, and is no "Before".
    expect(listed(withWhatIfs([whatIf('w3', 'One more at once', { play: 'oneMore' })], three))).toEqual([
      ['No what-if', 20, null],
      ['One more at once', 24, null],
      ['No what-if', 14, one],
      ['One more at once', 20, one],
      ['No what-if', 8, 'Before, as drawn:'],
      ['Six reviewers', 14, 'Before, as drawn:'],
    ])
    // A change for a while is nobody's place to take: such a ground is stood on only by that very change.
    const forAWhile: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 3 }, from: 0, until: 600 }]
    expect(triedRows(withWhatIfs([], four), [ran(null, 'No what-if', 9, ground(forAWhile)), ran(null, 'No what-if', 24, ground(four))]).map((row) => row.before)).toEqual([null])
  })

  it('name a round before by its changes in words when the drawing is handed in (T3.5)', () => {
    const hours: ScenarioChange = { target: { node: 'reviewer' }, set: { hours: 'always' } }
    const two: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
    const both = [hours, two, SLOWER]
    const trail = [ran(null, 'No what-if', 8), ran(null, 'No what-if', 14, ground([hours])), ran(null, 'No what-if', 20, ground([hours, two])), ran(null, 'No what-if', 22, ground(both))]
    const kept: Kept[] = [{ play: 'allHours', for: 'reviewer', ground: ground([hours]) }]
    const lines = (graph?: typeof fixture.graph) => triedRows(withWhatIfs([], both), trail, kept, graph).map((row) => row.before)
    expect(lines(fixture.graph)).toEqual([null, 'Before, on top of Reviewer: works all hours · Reviewer: 2 at once:', 'Before, on top of Reviewer: works all hours:', 'Before, as drawn:'])
    // Without it: by the thing to try that was kept, and a ground no keep made by how many changes it stood on.
    expect(lines()).toEqual([null, 'Before, on top of 2 changes of this scenario:', 'Before, on top of Open when work is waiting:', 'Before, as drawn:'])
    // Over three changes the first three are said and the rest counted.
    const many: ScenarioChange[] = [hours, two, SLOWER, { target: { node: 'reviewer' }, set: { takes: 300 } }, { target: { node: 'tickets' }, set: { takes: 5 } }]
    const before = triedRows(withWhatIfs([], [...many, { target: { node: 'reviewer' }, set: { catches: 0.5 } }]), [ran(null, 'No what-if', 3, ground(many)), ran(null, 'No what-if', 4, ground([...many, { target: { node: 'reviewer' }, set: { catches: 0.5 } }]))], [], fixture.graph)[1].before
    expect(before).toMatch(/^Before, on top of Reviewer: works all hours · Reviewer: 2 at once · .+ and 2 more:$/)
  })

  it('pass on the one shape a row of the trail says it changed', () => {
    const scenario = withWhatIfs([whatIf('w1', 'Six reviewers', { play: 'oneMore' })])
    const rows = triedRows(scenario, [ran(null, 'No what-if', 8), { ...ran('w1', 'Six reviewers', 20), at: 'reviewer' }, { ...ran('t1', 'Trial: Tickets 2 at once', 8), at: 'tickets' }, ran('t2', 'Trial: Reviewer 2 at once', 14)])
    expect(rows.map((row) => [row.name, row.at])).toEqual([
      ['No what-if', undefined],
      ['Six reviewers', 'reviewer'],
      ['Trial: Tickets 2 at once', 'tickets'],
      ['Trial: Reviewer 2 at once', undefined],
    ])
    expect('at' in rows[0]).toBe(false)
  })

  it('read a ground by the changes it stands on, however it is written', () => {
    // No change of its own: nothing, and the JSON of no changes. With changes: their keys in any order.
    expect(triedRows(fixture.scenario, [ran(null, 'No what-if', 8, '[]')])[0].totals?.done).toBe(8)
    expect(triedRows(fixture.scenario, [ran(null, 'No what-if', 8, '[]'), ran(null, 'No what-if', 9, '')]).map((row) => row.totals?.done)).toEqual([9])
    const scenario = withWhatIfs([], OWN)
    expect(triedRows(scenario, [ran(null, 'No what-if', 14, '[{"target":{"node":"reviewer"},"set":{"workers":2}}]')])[0].totals?.done).toBe(14)
    expect(triedRows(scenario, [ran(null, 'No what-if', 14, '[{"set":{"workers":2},"target":{"node":"reviewer"}}]')])[0].totals?.done).toBe(14)
    // Another number of the same shape is another ground. One the trail heard of AFTER the round in hand was made by
    // a keep that was undone: it is no round before.
    const three = '[{"set":{"workers":3},"target":{"node":"reviewer"}}]'
    expect(triedRows(scenario, [ran(null, 'No what-if', 12, ON_OWN), ran(null, 'No what-if', 14, three)]).map((row) => [row.totals?.done ?? null, row.before])).toEqual([[12, null]])
    // Heard of before it, it is the round a later keep of that number was made from.
    expect(triedRows(scenario, [ran(null, 'No what-if', 14, three), ran(null, 'No what-if', 12, ON_OWN)]).map((row) => [row.totals?.done ?? null, row.before])).toEqual([
      [12, null],
      [14, 'Before, on top of 1 change of this scenario:'],
    ])
    // Another shape's number is not one the scenario sets: no round before, whenever it was heard of.
    expect(triedRows(scenario, [ran(null, 'No what-if', 14, '[{"set":{"every":600},"target":{"node":"tickets"}}]')]).map((row) => [row.totals?.done ?? null, row.before])).toEqual([[null, null]])
  })
})
