import { describe, expect, it } from 'vitest'
import { DAY, HOUR } from '../../engine/testkit'
import { asksSays, badgeSays, calloutSays, countSays, crossedSays, longLine, morePairs, namesOf, pairLines, tableCells, teamLine, waitingSays, workSays } from './runWords'
import { lineOfTwoTeams } from './testkit'
import type { BetweenInRun, PairInRun } from './types'

const { graph } = lineOfTwoTeams()
const names = namesOf(graph)
const pair = (over: Partial<PairInRun> = {}): PairInRun => ({
  from: 'platform',
  to: 'security',
  at: 'inbox',
  connectors: ['e2'],
  times: 14,
  cameBack: 0,
  typical: 2.1 * DAY,
  slow: 4 * DAY,
  waitedInAll: 29 * DAY,
  kinds: ['pull-request', 'change', 'task'],
  ...over,
})
const between = (pairs: PairInRun[], waited = 6.2 * DAY): BetweenInRun => ({ pairs, crossed: pairs.reduce((sum, one) => sum + one.times, 0), waited, light: false })

describe('the sentences of the hand-offs between teams in a run', () => {
  it('names a team by the spelling on its first shape and a shape by what is written on it', () => {
    expect([names.team('platform'), names.team('security'), names.team('nobody'), names.shape('inbox'), names.shape('gone')]).toEqual(['Platform', 'Security', 'nobody', 'Inbox', 'a shape that is no longer in the drawing'])
  })

  it('the legend’s first sentence: how often work crossed and how long it waited in all', () => {
    expect(crossedSays(between([pair({ times: 31 })]))).toBe('Work crossed between teams 31 times in this run and waited 6.2 days in all.')
    expect(crossedSays(between([pair({ times: 1 })], 30))).toBe('Work crossed between teams 1 time in this run.')
    expect(crossedSays(between([]))).toBe('No work crossed between teams in this run.')
    expect(countSays(between([pair({ times: 31 })]))).toBe('31 times, waited 6.2 days')
  })

  it('the legend’s line of a pair says the typical wait, and no wait that is too short to be news', () => {
    expect(pairLines(between([pair()]), names)).toEqual(['Platform to Security: 14 times, waits 2.1 days'])
    expect(pairLines(between([pair({ times: 1, typical: 30 })]), names)).toEqual(['Platform to Security: 1 time'])
    expect(pairLines(between([pair({ cameBack: 3 })]), names)).toEqual(['Platform to Security: 14 times, of them 3 came back, waits 2.1 days'])
  })

  it('says at which shape where the same two teams hand over at two, and a pair of calls alone last', () => {
    const lines = pairLines(between([pair(), pair({ at: 'reviewer', times: 2, typical: 0 }), pair({ from: 'security', to: 'platform', times: 0, asks: 4 })]), names)
    expect(lines).toEqual(['Platform to Security at Inbox: 14 times, waits 2.1 days', 'Platform to Security at Reviewer: 2 times', 'Security asks Platform at Inbox: 4 calls, none answered yet'])
  })

  it('the legend’s first sentence counts the calls between teams too, and says so where calls alone went between them', () => {
    const asks = pair({ from: 'security', to: 'platform', times: 0, asks: 4 })
    expect(crossedSays(between([pair({ times: 31 }), asks]))).toBe('Work crossed between teams 31 times in this run and waited 6.2 days in all, and 4 calls went between teams.')
    expect(crossedSays(between([asks], 0))).toBe('No work was handed from one team to another in this run; 4 calls went between teams.')
  })

  it('the badge: from whom, how many, the typical wait, and how many more teams hand over there', () => {
    expect(badgeSays(pair(), 0, names)).toBe('from Platform: 14 · waits 2.1 days')
    expect(badgeSays(pair(), 2, names)).toBe('from Platform: 14 · waits 2.1 days and 2 more teams')
    expect(badgeSays(pair({ typical: 0 }), 1, names)).toBe('from Platform: 14 and 1 more team')
  })

  it('a plate of the look', () => {
    expect(calloutSays(pair(), names)).toEqual({ title: 'From Platform', lines: ['14 times', 'waits 2.1 days'] })
    expect(calloutSays(pair({ times: 1, typical: 0 }), names)).toEqual({ title: 'From Platform', lines: ['1 time'] })
  })

  it('what was handed: two kinds by their names, then how many more', () => {
    expect(workSays(pair(), graph)).toBe('pull request, change and 1 more')
    expect(workSays(pair({ kinds: ['pull-request'] }), graph)).toBe('pull request')
  })

  it('a row of the table and the line under a table that is cut', () => {
    expect(tableCells(pair(), graph, names)).toEqual(['Platform', 'Security', 'pull request, change and 1 more', '14', '2.1 days', '4 days', '29 days'])
    expect(morePairs(3)).toBe('and 3 more pairs of teams')
    expect(morePairs(1)).toBe('and 1 more pair of teams')
  })

  it('the long line of the texts, which ends with the bottleneck’s own sentence where it is handed one', () => {
    const line = '- Platform to Security at Inbox: 14 times (pull request, change and 1 more), typical wait 2.1 days, slow 4 days, 29 days in all'
    expect(longLine(pair(), graph, names, null)).toBe(line)
    expect(longLine(pair(), graph, names, 'It sets the pace of this run. Bottleneck has what to try.')).toBe(`${line}. It sets the pace of this run. Bottleneck has what to try.`)
    expect(longLine(pair({ cameBack: 2, typical: 0, slow: 0, waitedInAll: 0, kinds: ['task'] }), graph, names, null)).toBe('- Platform to Security at Inbox: 14 times (task), of them 2 came back')
  })

  it('the calls from one team to another, a piece that waits now, and a team’s sums', () => {
    expect(asksSays(pair({ asks: 12, answeredIn: 120 }), names)).toBe('Platform asks Security at Inbox: 12 calls, answered in 2 min')
    expect(asksSays(pair({ asks: 1 }), names)).toBe('Platform asks Security at Inbox: 1 call, none answered yet')
    expect(waitingSays('Pull request 27', 'inbox', 'security', 3 * HOUR, names)).toBe('Pull request 27 at Inbox, for Security: 3 h so far')
    expect(teamLine({ key: 'platform', name: 'Platform', cost: 41, worked: 3.2 * DAY, waited: 12 * DAY })).toBe('- Platform: $41, worked 3.2 days, waited 12 days')
  })
})
