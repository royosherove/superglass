import { describe, expect, it } from 'vitest'
import type { ScenarioChange } from '../../../model/types'
import { groundOf } from '../../waits'
import { PLAYS } from '../plays'
import type { Offer, Play, PlayContext, Tried } from '../types'
import { AGAIN } from './again'
import { contextOf, makerFeeds, twoInARow } from './grounds'
import { ALREADY_IN_WHAT_IF } from './reads'

/**
 * "5 Look again" (ai-factory-toc.md, T5.3, rows 29 and 30): for each thing to try a test that it fits on a record
 * the engine makes, with its why, its watch, its button and what it makes, and a test that it does not fit and
 * says why.
 */

const play = (id: string): Play => AGAIN.find((one) => one.id === id) as Play
const offer = (id: string, ctx: PlayContext): Offer => {
  const answer = play(id).offer(ctx)
  if ('not' in answer) throw new Error(`${id} does not fit: ${answer.not}`)
  return answer
}
const not = (id: string, ctx: PlayContext): string | null => {
  const answer = play(id).offer(ctx)
  return 'not' in answer ? answer.not : null
}

/** What "Keep this change and look for the next bottleneck" left of "Start no more than it finishes": two coding agents at once, where three are drawn. */
const KEPT: ScenarioChange[] = [{ target: { node: 'agents' }, set: { workers: 2 } }]
/** What the view's store notes of that keep: the thing to try, the bottleneck it was kept for, and the fingerprint of the own changes it left. */
const NOTED = { play: 'startLess', for: 'reviewers', ground: groundOf({ changes: KEPT }) }

describe('the things to try under "5 Look again"', () => {
  it('are the two of T5.3, rows 29 and 30, in its order, by the names of its table', () => {
    expect(AGAIN.map((one) => [one.id, one.name])).toEqual([
      ['oldRules', 'Take back the old rules'],
      ['guard', 'Guard the gain'],
    ])
    expect(Object.isFrozen(AGAIN)).toBe(true)
  })

  it('each stands under the fifth of the five, has an id of its own, a name of six words at most, and is in the playbook', () => {
    for (const one of AGAIN) {
      expect(one.of, one.id).toBe(5)
      expect(PLAYS, one.id).toContain(one)
      expect(one.name.split(/\s+/).length, one.name).toBeLessThanOrEqual(6)
    }
    expect(new Set(AGAIN.map((one) => one.id)).size).toBe(AGAIN.length)
  })
})

describe('29 Take back the old rules', () => {
  it('fits where a change of the scenario’s own lowers a number at this round’s bottleneck: that number back to what is drawn', () => {
    // The ground after the keep: the line stands in front of the two coding agents now.
    const ctx = contextOf(makerFeeds(), { at: 'agents', second: 'reviewers' }, { changes: KEPT })
    expect(offer('oldRules', ctx)).toEqual({
      why: 'Coding agents: 2 at once is a change of this scenario, where the factory is held back now.',
      watch: 'One at a time, or nobody knows which one mattered.',
      usual: false,
      at: { node: 'agents' },
      makes: 'whatIf',
      button: 'Try: Coding agents back to 3 at once',
      changes: [{ target: { node: 'agents' }, set: { workers: 3 } }],
    })
  })

  it('says what it was set for, with what the view’s store knows, when that is another shape now', () => {
    const ctx = contextOf(makerFeeds(), { at: 'agents', second: 'reviewers' }, { changes: KEPT })
    const kept = { ...ctx, kept: [NOTED] }
    expect(offer('oldRules', kept).why).toBe('Coding agents: 2 at once was set for Reviewers, which no longer holds the factory back.')
  })

  it('reads the store by the ground each keep left: an entry the scenario no longer stands on says nothing', () => {
    const ctx = contextOf(makerFeeds(), { at: 'agents', second: 'reviewers' }, { changes: KEPT })
    // Kept once, undone, and another change made by hand since: the store's entry is of a ground that is gone.
    const stale = { ...ctx, kept: [{ play: 'startLess', for: 'reviewers', ground: groundOf({ changes: [{ target: { node: 'agents' }, set: { workers: 1 } }] }) }] }
    expect(offer('oldRules', stale).why).toBe('Coding agents: 2 at once is a change of this scenario, where the factory is held back now.')
    // A keep for which no bottleneck was named: the store does not know what it was kept for.
    expect(offer('oldRules', { ...ctx, kept: [{ ...NOTED, for: null }] }).why).toBe('Coding agents: 2 at once is a change of this scenario, where the factory is held back now.')
  })

  it('says of each change the bottleneck of the keep that left it, not of another keep', () => {
    // Two keeps: fewer agents at once, kept for Reviewers; then a source that sends less often, kept for Coding agents.
    const two: ScenarioChange[] = [...KEPT, { target: { node: 'src' }, set: { every: 120 } }]
    const ctx = contextOf(makerFeeds(), { at: 'agents', second: 'reviewers' }, { changes: two })
    const kept = [NOTED, { play: 'takeIn', for: 'agents', ground: groundOf({ changes: two }) }]
    const first = offer('oldRules', { ...ctx, kept })
    expect(first.why).toBe('Coding agents: 2 at once was set for Reviewers, which no longer holds the factory back.')
    // The second was kept for the bottleneck of this round: it is no old rule, and it is not offered once the first is back.
    const back = { id: 'w', name: 'Coding agents: 3 at once', changes: [{ target: { node: 'agents' }, set: { workers: 3 } }] }
    const staged = contextOf(makerFeeds(), { at: 'agents' }, { changes: two, whatIf: back })
    expect(not('oldRules', { ...staged, kept })).toBe(ALREADY_IN_WHAT_IF)
    expect(not('oldRules', { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: [two[1]] }), kept: [{ play: 'takeIn', for: 'agents', ground: groundOf({ changes: [two[1]] }) }] })).toBe(
      'Tickets: starts work every 2 min was set for Coding agents, which still holds the factory back.',
    )
  })

  it('fits for a change at a shape that feeds the bottleneck, and is not offered while the bottleneck it was kept for is the same shape', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers' }, { changes: KEPT })
    expect(offer('oldRules', ctx).changes).toEqual([{ target: { node: 'agents' }, set: { workers: 3 } }])
    const same = { ...ctx, kept: [NOTED] }
    expect(not('oldRules', same)).toBe('Coding agents: 2 at once was set for Reviewers, which still holds the factory back.')
  })

  it('takes them back one at a time: the first, then the next once the first is back in the what-if on the stage', () => {
    // Two keeps for Reviewers: fewer agents at once, then a source that sends less often.
    const two: ScenarioChange[] = [...KEPT, { target: { node: 'src' }, set: { every: 120 } }]
    const kept = [NOTED, { play: 'takeIn', for: 'reviewers', ground: groundOf({ changes: two }) }]
    const ctx = { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: two }), kept }
    expect(offer('oldRules', ctx).changes).toEqual([{ target: { node: 'agents' }, set: { workers: 3 } }])
    const back = { id: 'w', name: 'Coding agents: 3 at once', changes: [{ target: { node: 'agents' }, set: { workers: 3 } }] }
    const next = offer('oldRules', { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: two, whatIf: back }), kept })
    expect(next.why).toBe('Tickets: starts work every 2 min was set for Reviewers, which no longer holds the factory back.')
    expect([next.button, next.changes]).toEqual(['Try: Tickets back to every minute', [{ target: { node: 'src' }, set: { every: 60 } }]])
    // With every one of them back in the what-if on the stage there is nothing left to take back.
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'agents' }, { changes: KEPT, whatIf: back }))).toBe(ALREADY_IN_WHAT_IF)
  })

  it('is not said of a source the scenario itself made silent or slower: what is taken in is an old rule only where a keep left it', () => {
    const reason = 'No change of this scenario lowers a number where the factory is held back now.'
    // A second source, drawn to send every hour, that sends only when asked in this scenario ("Nobody writes today").
    const ground = makerFeeds()
    const partner = {
      ...ground,
      shapes: [...ground.shapes, { id: 'partner', label: 'Partner', role: 'source' as const, by: 'system' as const, makes: 'task', every: 3600, z: 200 }],
      connectors: [...ground.connectors, { id: 'p', from: 'partner', to: 'agents' }],
    }
    const silent: ScenarioChange[] = [{ target: { node: 'partner' }, set: { every: 0 } }]
    const ctx = contextOf(partner, { at: 'reviewers' }, { changes: silent })
    expect(ctx.verdict.kind).toBe('fallsBehind')
    // Nothing of it in the view's store: it is the scenario's situation, and sending the bottleneck more takes nothing back.
    expect(not('oldRules', ctx)).toBe(reason)
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'reviewers' }, { changes: [{ target: { node: 'src' }, set: { every: 120 } }] }))).toBe(reason)
    // The same change where the view kept it for another shape: an old rule, by the first sentence.
    const kept = [{ play: null, for: 'agents', ground: groundOf({ changes: silent }) }]
    expect(offer('oldRules', { ...ctx, kept })).toMatchObject({
      why: 'Partner: starts work only when asked was set for Coding agents, which no longer holds the factory back.',
      button: 'Try: Partner back to every hour',
      changes: [{ target: { node: 'partner' }, set: { every: 3600 } }],
    })
    // A number of a shape beside it in the same scenario is found as before, with nothing in the store.
    const both: ScenarioChange[] = [...silent, ...KEPT]
    expect(offer('oldRules', contextOf(partner, { at: 'reviewers' }, { changes: both })).why).toBe('Coding agents: 2 at once is a change of this scenario, where the factory is held back now.')
  })

  it('does not fit where the scenario has no change of its own that lowers a number there, nor for a fault that holds for a while', () => {
    const reason = 'No change of this scenario lowers a number where the factory is held back now.'
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'reviewers' }))).toBe(reason)
    // More at once is no rule that holds a shape back; a fault from one moment to another is part of the situation.
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'reviewers' }, { changes: [{ target: { node: 'agents' }, set: { workers: 5 } }] }))).toBe(reason)
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'reviewers' }, { changes: [{ target: { node: 'agents' }, set: { workers: 2 }, from: 600, until: 1200 }] }))).toBe(reason)
    // A change after the bottleneck, at a shape that does not feed it.
    expect(not('oldRules', contextOf(makerFeeds(), { at: 'agents' }, { changes: [{ target: { node: 'reviewers' }, set: { holds: 5 } }] }))).toBe(reason)
    expect(not('oldRules', contextOf(makerFeeds(), { none: 'unknown', at: null, kind: null, limits: 'leadTime' }, { changes: KEPT }))).toBe('No bottleneck is named for this run.')
    // Where the factory finishes what arrives nothing holds it back: there is no old rule to say that of.
    expect(not('oldRules', contextOf(makerFeeds(), { none: 'keepsUp', at: 'agents', limits: 'leadTime' }, { changes: KEPT }))).toBe('This run keeps up: nothing limits what gets done.')
  })
})

describe('30 Guard the gain', () => {
  it('fits once the view kept something on this ground and the scenario expects nothing of Done: nine tenths of what this run gets done', () => {
    const ctx = { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: KEPT }), kept: [NOTED] }
    expect(ctx.run.totals.done).toBe(46)
    expect(offer('guard', ctx)).toEqual({
      why: 'Keep it, and expect it: this fails if the factory slips back.',
      watch: 'An expectation is asked at the end of a run only.',
      usual: false,
      at: { node: 'agents' },
      makes: 'expectation',
      button: 'Expect it',
      check: { measure: 'done', is: 'over', value: 41 },
    })
  })

  it('with a what-if on the stage it guards what was kept: nine tenths of the run with no what-if, which the kept scenario meets', () => {
    const ground = { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: KEPT }), kept: [NOTED] }
    // A second reviewer on the stage gets more done than the ground that was kept.
    const whatIf = { id: 'w', name: 'One more at once', play: 'oneMore', changes: [{ target: { node: 'reviewers' }, set: { workers: 2 } }] }
    const staged = { ...contextOf(makerFeeds(), { at: 'agents' }, { changes: KEPT, whatIf }), kept: [NOTED] }
    expect([ground.run.totals.done, staged.run.totals.done]).toEqual([46, 82])
    const row = (over: Partial<Tried>): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals: ground.run.totals, constraint: null, before: null, trial: false, ...over })
    // The trail has the run the what-if is compared with: 41, nine tenths of its 46, and never 73, nine tenths of the what-if's 82.
    const tried = [row({ whatIf: 'w', name: 'One more at once', play: 'oneMore', totals: staged.run.totals }), row({})]
    expect(offer('guard', { ...staged, tried }).check).toEqual({ measure: 'done', is: 'over', value: 41 })
    expect(Math.floor(staged.run.totals.done * 0.9)).toBe(73)
    // With no such run in the trail there is nothing of what was kept to read: a round before, a trial and a row with no numbers are not it.
    const reason = 'The run with no what-if has no numbers yet: what is guarded is what the scenario gets done without this what-if.'
    expect(not('guard', staged)).toBe(reason)
    expect(not('guard', { ...staged, tried: [tried[0], row({ before: 'Before, as drawn:' }), row({ trial: true, name: 'Trial: Reviewers 2 at once' }), row({ totals: null })] })).toBe(reason)
    // With "No what-if" on the stage the run itself is what was kept, whatever the trail has.
    expect(offer('guard', { ...ground, tried: [row({ totals: staged.run.totals })] }).check).toEqual({ measure: 'done', is: 'over', value: 41 })
  })

  it('fits once something was made the drawing’s own in this session', () => {
    const ctx = { ...contextOf(twoInARow(), { at: 'second' }), adopted: 'oneMore' }
    expect(offer('guard', ctx).check).toEqual({ measure: 'done', is: 'over', value: 42 })
  })

  it('does not fit where the scenario already expects something of Done, and says what', () => {
    const expects = [{ measure: 'done' as const, is: 'over' as const, value: 300 }]
    expect(not('guard', contextOf(twoInARow(), { at: 'second' }, { expects }))).toBe('This scenario already expects Done over 300.')
    expect(not('guard', { ...contextOf(twoInARow(), { at: 'second' }, { expects }), adopted: 'oneMore' })).toBe('This scenario already expects Done over 300.')
  })

  it('does not fit while nothing was kept or written into the drawing', () => {
    expect(not('guard', contextOf(twoInARow(), { at: 'second' }))).toBe('Nothing was kept or written into the drawing yet: there is no gain to guard.')
    // A change the scenario has of its own, with nothing of it in the view's store (it ships so, or was made by hand): no gain of this session.
    expect(not('guard', contextOf(makerFeeds(), { at: 'agents' }, { changes: KEPT }))).toBe('Nothing was kept or written into the drawing yet: there is no gain to guard.')
  })

  it('does not take a keep that was undone for something kept: the store’s entry is of a ground the scenario no longer stands on', () => {
    // After "Keep this change and look for the next bottleneck" and Mod+Z the scenario has no change of its own, and the store still has its entry.
    const undone = { ...contextOf(twoInARow(), { at: 'second' }), kept: [{ play: 'oneMore', for: 'second', ground: groundOf({ changes: [{ target: { node: 'second' }, set: { workers: 2 } }] }) }] }
    expect(not('guard', undone)).toBe('Nothing was kept or written into the drawing yet: there is no gain to guard.')
    // A keep whose changes hold for a part of the run only is something kept all the same: the store says so.
    const part: ScenarioChange[] = [{ target: { node: 'second' }, set: { workers: 2 }, from: 600, until: 1200 }]
    const ctx = contextOf(twoInARow(), { at: 'second' }, { changes: part })
    expect(not('guard', ctx)).toBe('Nothing was kept or written into the drawing yet: there is no gain to guard.')
    expect(offer('guard', { ...ctx, kept: [{ play: null, for: 'second', ground: groundOf({ changes: part }) }] }).button).toBe('Expect it')
    // And an entry of another ground beside such a change is still nothing kept.
    expect(not('guard', { ...ctx, kept: undone.kept })).toBe('Nothing was kept or written into the drawing yet: there is no gain to guard.')
  })
})
