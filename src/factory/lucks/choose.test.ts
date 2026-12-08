import { describe, expect, it } from 'vitest'
import { luckChoices, luckFor } from './choose'
import { saidGroups, sayLucks } from './say'
import { bestOf, tallyOf, typicalOf, worstOf } from './tally'
import { luck, lucks } from './testkit'
import type { LuckSummary, LuckTally } from './types'

/**
 * Which luck a word names, and the list a person chooses a luck from, on
 * summaries written by hand. The shipped examples are pinned in `choose.shipped.test.ts`.
 */

const NO_EXPECTS = { expects: [] }
const name = (id: string): string => ({ inbox: 'Inbox', reviewer: 'Reviewer' })[id] ?? id

/** Forty runs: 23 keep up (the slow lead time grows with the number), 16 fall behind at Reviewer, and on run 37 most of the work fails. */
function mixed(): LuckTally {
  const summaries: LuckSummary[] = lucks(1, 40, (seed) => {
    if (seed === 37) return { kind: 'mostFails', totals: { started: 30, done: 2, failed: 20 } }
    if (seed >= 4 && seed <= 19) return { kind: 'fallsBehind', at: 'reviewer', totals: { started: 22, done: 12 - (seed % 3) } }
    return { kind: 'keepsUp', totals: { started: 24, done: 20, leadTime: { typical: 600, slow: 1200 + seed * 60 } } }
  })
  return tallyOf(summaries, NO_EXPECTS)
}

/** Forty runs on which everything is done: run 19 takes longest, run 18 the least. */
function allDone(): LuckTally {
  return tallyOf(
    lucks(1, 40, (seed) => ({ kind: 'allDone', stopped: 'finished', ended: seed === 19 ? 7.1 * 86_400 : seed === 18 ? 3.1 * 86_400 : (3.2 + seed / 100) * 86_400, totals: { started: 40, done: 40, open: 0 } })),
    NO_EXPECTS,
  )
}

describe('the luck a word names (luckFor)', () => {
  it('is the tally\'s own worst, typical one and best; the scenario\'s own; or the number said', () => {
    const tally = mixed()
    expect(luckFor(tally, 'worst', 1)).toBe(worstOf(tally))
    expect(luckFor(tally, 'worst', 1)).toBe(37)
    expect(luckFor(tally, 'typical', 1)).toBe(typicalOf(tally))
    expect(luckFor(tally, 'best', 1)).toBe(bestOf(tally))
    // The shortest slow lead time of those that keep up.
    expect(luckFor(tally, 'best', 1)).toBe(1)
    expect(luckFor(tally, 'own', 5)).toBe(5)
    expect(luckFor(tally, 12, 1)).toBe(12)
    // A luck that is not one of the forty can still be shown by its number.
    expect(luckFor(tally, 41, 1)).toBe(41)
  })

  it('is nothing while no count is in, where nothing is counted and where every luck gives the same run', () => {
    expect(luckFor(null, 'worst', 1)).toBeNull()
    expect(luckFor(null, 'own', 1)).toBeNull()
    expect(luckFor(null, 7, 1)).toBeNull()
    const none = tallyOf([], NO_EXPECTS)
    expect(none.of).toBe(0)
    expect(luckFor(none, 'best', 1)).toBeNull()
    const same = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 10 } })), NO_EXPECTS)
    expect(same.same).toBe(true)
    for (const which of ['worst', 'typical', 'best', 'own', 3] as const) expect(luckFor(same, which, 1), String(which)).toBeNull()
  })
})

describe('the lucks to choose from (luckChoices)', () => {
  it('lists the worst, the typical one and the best with what each came to, one luck of each other group the sentence names, the next and the scenario\'s own', () => {
    const tally = mixed()
    expect(sayLucks(tally, name, 1)).toBe('Over 40 runs: keeps up on 23, falls behind at Reviewer on 16, most of the work fails on 1 (run 37).')
    const rows = luckChoices(tally, 1, 1, name)
    expect(rows.map((row) => row.say)).toEqual([
      'The worst: run 37, most of the work fails, 2 of 30 done',
      `The typical one: run ${typicalOf(tally)}, keeps up, 20 of 24 done`,
      'The best: run 1, keeps up, 20 of 24 done',
      // The worst is the one luck on which most of the work fails: the 16 that fall behind need their row.
      'One of the 16: run 4, falls behind at Reviewer, 11 of 22 done',
      'The next: run 2',
      "The scenario's own: run 1",
    ])
    expect(rows.map((row) => row.id)).toEqual(['worst', 'typical', 'best', 'group:fallsBehind', 'next', 'own'])
    expect(rows.map((row) => row.which)).toEqual(['worst', 'typical', 'best', 4, 'next', 'own'])
    expect(rows.map((row) => row.seed)).toEqual([37, typicalOf(tally), 1, 4, 2, 1])
    // A row is its head and, in quieter ink, what that luck came to; the two make the sentence.
    for (const row of rows) expect(row.say, row.id).toBe(row.note === null ? row.label : `${row.label}, ${row.note}`)
    expect(rows.find((row) => row.id === 'worst')).toMatchObject({ label: 'The worst: run 37', note: 'most of the work fails, 2 of 30 done' })
    // The luck on the stage is ticked wherever it stands: here it is the best and the scenario's own.
    expect(rows.filter((row) => row.onStage).map((row) => row.id)).toEqual(['best', 'own'])
  })

  it('offers a group of the sentence only where neither the worst nor the best is of it, by its first luck', () => {
    const tally = mixed()
    const said = saidGroups(tally)
    expect(said.map((group) => `${group.id} ${group.seeds.length}`)).toEqual(['keepsUp 23', 'fallsBehind 16', 'mostFails 1'])
    const groups = luckChoices(tally, 1, 1, name).filter((row) => row.id.startsWith('group:'))
    // "most of the work fails" is the worst's own group, "keeps up" the first and the best's: one row is left.
    expect(groups.map((row) => row.id)).toEqual(['group:fallsBehind'])
    expect(groups[0].seed).toBe(said[1].seeds[0])
    // Where everything is done on every luck there is one group and no such row.
    expect(luckChoices(allDone(), 1, 1, name).map((row) => row.id)).toEqual(['worst', 'typical', 'best', 'next', 'own'])
  })

  it('a group of one luck that is neither the worst nor the best reads "The one"', () => {
    // 30 fall behind, 9 keep up, and run 40 is too short to tell: neither the worst (a luck that falls behind) nor the best.
    const tally = tallyOf(
      lucks(1, 40, (seed) => (seed === 40 ? { kind: 'tooShort' } : seed <= 30 ? { kind: 'fallsBehind', at: 'inbox', totals: { started: 36, done: seed } } : { kind: 'keepsUp', totals: { leadTime: { typical: 600, slow: 1000 + seed } } })),
      NO_EXPECTS,
    )
    const rows = luckChoices(tally, 2, 1, name)
    expect(rows.map((row) => row.say)).toEqual([
      'The worst: run 1, falls behind at Inbox, 1 of 36 done',
      `The typical one: run 20, falls behind at Inbox, 20 of 36 done`,
      'The best: run 31, keeps up, 10 of 20 done',
      'The one: run 40, is too short to tell, 10 of 20 done',
      'The next: run 3',
      "The scenario's own: run 1",
    ])
    expect(rows.filter((row) => row.onStage)).toEqual([])
  })

  it('says how long a luck takes where everything is done, and the next luck after the one on the stage', () => {
    const tally = allDone()
    const rows = luckChoices(tally, 19, 1, name)
    expect(rows[0].say).toBe('The worst: run 19, all 40 done in 7.1 days')
    expect(rows[2].say).toBe('The best: run 18, all 40 done in 3.1 days')
    expect(rows.find((row) => row.id === 'next')?.say).toBe('The next: run 20')
    expect(rows.filter((row) => row.onStage).map((row) => row.id)).toEqual(['worst'])
    // Past the fortieth "the next" goes on, with no end; the scenario's own brings it back.
    const past = luckChoices(tally, 41, 1, name)
    expect(past.find((row) => row.id === 'next')?.say).toBe('The next: run 42')
    expect(past.filter((row) => row.onStage)).toEqual([])
    // With no run on the stage yet the next is the one after the scenario's own.
    expect(luckChoices(tally, null, 1, name).find((row) => row.id === 'next')?.seed).toBe(2)
  })

  it('is empty where there is nothing to choose', () => {
    expect(luckChoices(null, 1, 1, name)).toEqual([])
    expect(luckChoices(tallyOf([], NO_EXPECTS), 1, 1, name)).toEqual([])
    expect(luckChoices(tallyOf([luck(1, { kind: 'keepsUp', totals: { cost: 1 } }), luck(2, { kind: 'keepsUp', totals: { cost: 1 } })], NO_EXPECTS), 1, 1, name)).toEqual([])
  })
})
