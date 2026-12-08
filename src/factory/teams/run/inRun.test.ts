import { describe, expect, it } from 'vitest'
import { recordOf } from '../../observe/looks'
import { betweenInRun } from './index'
import { betweenOfCase, betweenOfRun, crossingsOf, waitedBy, waitsAt } from './inRun'
import { batchThatCrosses, callAcrossTeams, doorway, lapThatComesBack, lineOfTwoTeams, noTeamAnywhere, splitThatCrosses, twoWaysIn, withTeam } from './testkit'
import type { Ran } from './testkit'

const whole = ({ run, graph }: Ran) => betweenOfRun(run, graph)

describe('a team changed while a run stands', () => {
  const line = lineOfTwoTeams()
  const moved = withTeam(line, 'agent', 'Security')
  const pairs = (ran: Ran) => whole(ran).pairs.map((pair) => [pair.from, pair.to, pair.at, pair.times])
  const movesOn = (link: string) => line.run.spans.filter((span) => span.kind === 'move' && span.at === link).length

  it('is the same run on the same basis, counted anew with the teams as the drawing has them now', () => {
    expect(moved.graph.basis).toBe(line.graph.basis)
    expect(pairs(line)).toEqual([['platform', 'security', 'inbox', movesOn('e2')]])
    expect(pairs(moved)).toEqual([['platform', 'security', 'agent', movesOn('e1')]])
  })

  it('keeps the count of the drawing before: asked again after the other, it is not counted a second time', () => {
    const first = whole(line)
    whole(moved)
    expect(whole(line)).toBe(first)
  })
})
const pairOf = (ran: Ran, from: string, to: string) => {
  const pair = whole(ran).pairs.find((one) => one.from === from && one.to === to)
  if (!pair) throw new Error(`no pair ${from} to ${to}`)
  return pair
}

describe('a line of four shapes of two teams, an inbox before a person', () => {
  const line = lineOfTwoTeams()

  it('counts each arrival at the inbox, which is of the team it keeps work for, and never the hand-off inside that team', () => {
    expect(whole(line).pairs).toHaveLength(1)
    expect(pairOf(line, 'platform', 'security')).toMatchObject({ at: 'inbox', connectors: ['e2'], times: 7, cameBack: 0, kinds: ['task'], asks: 0 })
    expect(whole(line)).toMatchObject({ crossed: 7, waited: 9600, light: false })
  })

  it('the wait is the whole stay in the waiting place until the person begins: worked out by hand from the spans', () => {
    // Arrivals at 5, 5, 15, 25, 35, 45, 55 min; a review takes 30 min, one at a time: the first begins at once, the
    // second at 35 min (30 min waited), the rest stand until the run ends at 61 min: 46, 36, 26, 16 and 6 min.
    const waits = [0, 1800, 2760, 2160, 1560, 960, 360]
    expect(crossingsOf(line.run, line.graph).arrivals.map((arrival) => waitedBy(arrival, Infinity))).toEqual(waits)
    expect(pairOf(line, 'platform', 'security')).toMatchObject({ typical: 1560, slow: 2760, waitedInAll: 9600 })
  })

  it('agrees with the stays Observe’s record has at the inbox', () => {
    const record = recordOf(line.run, line.graph)
    const stays = (record.at.get('inbox')?.visits ?? []).map((place) => record.visits[place].inLine)
    expect(stays.reduce((sum, stay) => sum + stay, 0)).toBe(pairOf(line, 'platform', 'security').waitedInAll)
  })

  it('up to a third of the run counts fewer than the whole, and a wait under way is counted up to that moment', () => {
    const third = betweenOfRun(line.run, line.graph, 1220)
    expect(third.pairs[0]).toMatchObject({ times: 3, typical: 320, waitedInAll: 1240 })
    expect(third.crossed).toBeLessThan(whole(line).crossed)
  })

  it('says which pieces wait for the other team at a moment', () => {
    const waiting = (moment: number) => crossingsOf(line.run, line.graph).arrivals.filter((arrival) => waitsAt(arrival, moment)).map((arrival) => arrival.case)
    expect(waiting(200)).toEqual([])
    expect(waiting(1000)).toEqual([1, 2])
    // The second piece was begun at 35 min.
    expect(waiting(2200)).toEqual([2, 3, 4])
  })

  it('counts one piece of work alone', () => {
    expect(betweenOfCase(line.run, line.graph, 2, Infinity)).toMatchObject({ crossed: 1, waited: 2760 })
  })

  it('is worked out once for a run and a moment, and again for another moment', () => {
    expect(betweenOfRun(line.run, line.graph, 1220)).toBe(betweenOfRun(line.run, line.graph, 1220))
    expect(betweenOfRun(line.run, line.graph, 1220)).not.toBe(betweenOfRun(line.run, line.graph, 1221))
    expect(crossingsOf(line.run, line.graph)).toBe(crossingsOf(line.run, line.graph))
  })
})

describe('what counts as a crossing', () => {
  it('each copy of a split counts, though a copy is a new item with no stay before', () => {
    const split = splitThatCrosses()
    expect(pairOf(split, 'platform', 'operations')).toMatchObject({ at: 'ship', connectors: ['e3'], times: 3 })
    expect(pairOf(split, 'platform', 'security')).toMatchObject({ at: 'scan', connectors: ['e2'], times: 3, waitedInAll: 600 })
  })

  it('a batch counts the pieces it stands for', () => {
    const batch = batchThatCrosses()
    expect(crossingsOf(batch.run, batch.graph).arrivals).toHaveLength(1)
    expect(pairOf(batch, 'platform', 'security')).toMatchObject({ at: 'audit', times: 3 })
  })

  it('a piece that comes the same way again counts again and came back', () => {
    const lap = lapThatComesBack()
    expect(pairOf(lap, 'platform', 'security')).toMatchObject({ at: 'review', times: 14, cameBack: 8 })
    expect(pairOf(lap, 'security', 'platform')).toMatchObject({ at: 'agent', connectors: ['e3'], times: 9, cameBack: 4 })
  })

  it('a call between teams is counted apart, with the time to its answer, and is no crossing', () => {
    const asked = whole(callAcrossTeams('full'))
    expect(asked.pairs).toEqual([expect.objectContaining({ from: 'platform', to: 'security', at: 'gate', connectors: ['c1'], times: 0, asks: 2, answeredIn: 120 })])
    expect(asked.crossed).toBe(0)
  })

  it('a run that keeps no calls says so and leaves the calls out', () => {
    const light = whole(callAcrossTeams('light'))
    expect(light).toEqual({ pairs: [], crossed: 0, waited: 0, light: true })
  })

  it('a doorway of one team is crossed once, and the wait is the wait inside it', () => {
    const one = doorway(false)
    expect(whole(one).pairs).toHaveLength(1)
    // Three pieces arrive; Check inside takes one at a time: the second stands 11 min, the third 1 min.
    expect(pairOf(one, 'platform', 'security')).toMatchObject({ at: 'holder', connectors: ['e1'], times: 3, typical: 60, slow: 660, waitedInAll: 720 })
  })

  it('a shape inside that is of another team than its holder is a crossing of its own, with no connector', () => {
    const third = doorway(true)
    expect(pairOf(third, 'platform', 'security')).toMatchObject({ at: 'holder', times: 3, waitedInAll: 0 })
    expect(pairOf(third, 'security', 'legal')).toMatchObject({ at: 'holder/check', connectors: [], times: 3, waitedInAll: 720 })
    expect(whole(third).crossed).toBe(6)
  })

  it('the wait of a pair is not what waited at the receiving shape, where its own team hands it work too', () => {
    const two = twoWaysIn()
    const pair = pairOf(two, 'platform', 'security')
    expect(pair.at).toBe('reviewer')
    expect(pair.waitedInAll).toBeGreaterThan(0)
    expect(pair.waitedInAll).toBeLessThan(two.run.stations.reviewer.waited)
  })

  it('no team anywhere: nothing crossed', () => {
    expect(whole(noTeamAnywhere())).toEqual({ pairs: [], crossed: 0, waited: 0, light: false })
  })
})

describe('betweenInRun', () => {
  it('answers null with no run, and the count of the whole run with one', () => {
    const line = lineOfTwoTeams()
    expect(betweenInRun(null, line.graph)).toBeNull()
    expect(betweenInRun(line.run, line.graph)).toBe(betweenOfRun(line.run, line.graph))
    expect(betweenInRun(line.run, line.graph, 1220)?.crossed).toBe(3)
  })
})
