import { describe, expect, it } from 'vitest'
import { reviewBottleneck } from '../../../samples/factory/reviewBottleneck'
import { readFactory } from '../../engine'
import { waitForMachine } from '../../engine/testcases'
import { groundOf } from '../../waits'
import { contextOf, KEEPS_UP, makerFeeds, overWeekend, roomAfter, twoInARow } from './grounds'
import { after, allLead, alreadySo, bottleneckOf, feeding, keptOn, limitingOf, makerOf, nameOf, nobodySet, notLimiting, PACE_FIELDS, paceOf, seenOf, serving, visitsAt } from './reads'

/**
 * What the things to try read of a run and its drawing (ai-factory-toc.md, T5.2 and T5.3): the bottleneck, what
 * feeds it and what comes after it, the maker, a change that is in force already, and numbers nobody set.
 */

describe('what feeds a shape, what comes after it, and what serves those', () => {
  const graph = readFactory(reviewBottleneck())
  const id = (label: string): string => [...graph.stations.values()].find((one) => one.label === label)?.id ?? ''
  const names = (ids: ReadonlySet<string>): string[] => [...ids].map((one) => graph.stations.get(one)?.label ?? one).sort()

  it('follows hand-offs toward done, never a way back', () => {
    // Reviewers sends work back to Coding agents ("changed"), CI too ("failed"): neither feeds Coding agents for that.
    expect(names(feeding(graph, id('Coding agents')))).toEqual(['New ticket'])
    const feeds = names(feeding(graph, id('Reviewers')))
    expect(feeds).toEqual(expect.arrayContaining(['CI pipeline', 'Coding agents', 'New ticket', 'Risk router']))
    expect(feeds).not.toContain('Merge queue')
    expect(feeds).not.toContain('Reviewers')
  })

  it('after a shape come the shapes on its way to done, and not the shape work is sent back to', () => {
    const then = names(after(graph, id('Reviewers')))
    expect(then).toEqual(expect.arrayContaining(['Merge queue', 'Main branch']))
    expect(then).not.toContain('Coding agents')
    expect(then).not.toContain('Reviewers')
  })

  it('counts who asks a shape and who uses it as feeding it, and what a feeder uses as serving it', () => {
    const shared = contextOf(waitForMachine(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent' })
    expect([...feeding(shared.graph, 'computer')].sort()).toEqual(['agent', 'src'])
    const room = contextOf(roomAfter(), { at: 'second' })
    expect([...serving(room.graph, 'publish')]).toEqual(['boxes'])
    expect([...serving(room.graph, 'second')]).toEqual([])
    expect(feeding(room.graph, 'second').has('boxes')).toBe(false)
  })
})

describe('the bottleneck as a thing to try reads it', () => {
  it('is the shape the rule names, also where the run keeps up; it limits what gets done only where the run falls behind', () => {
    const behind = contextOf(twoInARow(), { at: 'second', second: 'first' })
    expect(bottleneckOf(behind)?.id).toBe('second')
    expect(limitingOf(behind)?.id).toBe('second')
    const keeps = contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' })
    expect(bottleneckOf(keeps)?.id).toBe('reviewer')
    expect(limitingOf(keeps)).toBeNull()
    expect(notLimiting(keeps)).toBe('This run keeps up: nothing limits what gets done.')
    expect(seenOf(keeps, bottleneckOf(keeps)!)).toBe('inbox')
    const gone = contextOf(twoInARow(), { at: 'no such shape' })
    expect(bottleneckOf(gone)).toBeNull()
    expect(notLimiting(gone)).toBe('No bottleneck is named for this run.')
    expect(nameOf(gone.graph, 'no such shape')).toBe('a shape that is gone')
  })

  it('reads what arrives where its line is seen and what leaves it, in the words of one sentence', () => {
    const ctx = contextOf(twoInARow(), { at: 'second' })
    expect(paceOf(ctx, bottleneckOf(ctx)!)).toEqual({ arrived: 72, finished: 47, arrive: '36 an hour', leave: '24 an hour' })
  })

  it('reads both where the line is seen, as the verdict does: what a waiting place handed on, the piece in hand at the end included', () => {
    // The engine's inbox on a Friday at 16:00, cut after 55 minutes: the reviewer has finished five and has the sixth in hand.
    const ground = overWeekend()
    const ctx = contextOf({ ...ground, scenario: { ...ground.scenario, clock: { day: 4, hour: 16, lasts: 55 * 60 } } }, { at: 'reviewer', seenAt: 'inbox' })
    expect([ctx.run.stations.inbox.arrived, ctx.run.stations.inbox.finished, ctx.run.stations.reviewer.finished]).toEqual([8, 6, 5])
    expect(paceOf(ctx, bottleneckOf(ctx)!)).toMatchObject({ arrived: 8, finished: 6 })
  })

  it('names the maker: the busiest shape with a limit that feeds it', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers' })
    expect(makerOf(ctx, bottleneckOf(ctx)!)?.id).toBe('agents')
    // Nothing with a limit stands before the first of two full shapes.
    const first = contextOf(twoInARow(), { at: 'first' })
    expect(makerOf(first, bottleneckOf(first)!)).toBeNull()
  })

  it('adds up all lead time, the work still open to the end of the run', () => {
    const ctx = contextOf(twoInARow(), { at: 'second' })
    let lead = 0
    for (const work of ctx.reader.cases()) lead += (work.ended ?? ctx.run.ended) - work.born
    expect(allLead(ctx)).toBe(lead)
    expect(allLead(ctx)).toBeGreaterThan(0)
  })

  it('reads the visits to one shape off the record: what was held for a machine, by the engine’s own reading of who lends it', () => {
    const ctx = contextOf(waitForMachine(), { ...KEEPS_UP, at: 'agent' })
    const visits = visitsAt(ctx, 'agent')
    // Three tasks, 100 s each on the one computer: the second is held 100 s, the third 200 s.
    expect([visits.held, visits.heldVisits, visits.lender, visits.visits, visits.spent]).toEqual([300, 2, 'computer', 3, 600])
    expect([...visits.kinds.keys()]).toEqual(['task'])
    expect(visitsAt(ctx, 'agent')).toBe(visits)
  })
})

describe('a change that is in force already, and numbers nobody set', () => {
  const two = [{ target: { node: 'agents' }, set: { workers: 2 } }]

  it('says where it is so: in the what-if on the stage, in the scenario, or in the drawing', () => {
    expect(alreadySo(contextOf(makerFeeds(), { at: 'reviewers' }), two)).toBeNull()
    expect(alreadySo(contextOf(makerFeeds(), { at: 'reviewers' }), [{ target: { node: 'agents' }, set: { workers: 3 } }])).toBe('The drawing already has this.')
    expect(alreadySo(contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: { id: 'w', name: 'Two', changes: two } }), two)).toBe('This what-if already has this.')
    expect(alreadySo(contextOf(makerFeeds(), { at: 'reviewers' }, { changes: two }), two)).toBe('This scenario already has this.')
    // One number of two that differs: not so.
    expect(alreadySo(contextOf(makerFeeds(), { at: 'reviewers' }), [{ target: { node: 'agents' }, set: { workers: 3, takes: 1 } }])).toBeNull()
  })

  it('knows a number somebody wrote on a shape from one its concept gives it', () => {
    const doc = reviewBottleneck()
    const graph = readFactory(doc)
    const ctx = { ...contextOf(twoInARow(), { at: 'second' }), doc, graph }
    const reviewers = [...graph.stations.values()].find((one) => one.label === 'Reviewers')
    const queue = [...graph.stations.values()].find((one) => one.label === 'Merge queue')
    // The example writes "2 at once" on Reviewers and nothing on the merge queue.
    expect(nobodySet(ctx, [reviewers], PACE_FIELDS)).toBe(false)
    expect(nobodySet(ctx, [reviewers], ['hours'])).toBe(true)
    expect(nobodySet(ctx, [queue], PACE_FIELDS)).toBe(true)
    // A what-if on the stage that sets it: somebody set it.
    const set = { ...ctx, whatIf: { id: 'w', name: 'All hours', changes: [{ target: { node: reviewers?.nodeId ?? '' }, set: { hours: 'always' as const } }] } }
    expect(nobodySet(set, [reviewers], ['hours'])).toBe(false)
  })
})

describe('what was kept on the ground the scenario stands on', () => {
  it('is the entry of the view’s store for that thing whose ground is the scenario’s own changes from the first to some place among them', () => {
    const first = { target: { node: 'reviewers' }, set: { hours: 'always' as const } }
    const second = { target: { node: 'agents' }, set: { workers: 4 } }
    const hours = { play: 'allHours', for: 'reviewers', ground: groundOf({ changes: [first] }) }
    const more = { play: 'oneMore', for: 'agents', ground: groundOf({ changes: [first, second] }) }
    const kept = [more, hours]
    const ctx = { ...contextOf(makerFeeds(), { at: 'reviewers' }, { changes: [first, second] }), kept }
    expect(keptOn(ctx, 'allHours')).toBe(hours)
    expect(keptOn(ctx, 'oneMore')).toBe(more)
    // A thing nothing was kept of.
    expect(keptOn(ctx, 'sooner')).toBeUndefined()
    // Undone or taken back since: the scenario no longer stands on what that keep left (the store keeps the entry for this browser).
    expect(keptOn({ ...contextOf(makerFeeds(), { at: 'reviewers' }, { changes: [second] }), kept }, 'allHours')).toBeUndefined()
    expect(keptOn({ ...contextOf(makerFeeds(), { at: 'reviewers' }), kept }, 'allHours')).toBeUndefined()
  })
})
