import { describe, expect, it } from 'vitest'
import { drawing, recorded, sample } from '../../traces/testkit'
import { TEAM_FACT } from '../team'
import { betweenOfRun } from './inRun'
import { crossedSays } from './runWords'

// The sample is MADE UP (src/factory/traces/fixtures/MADE-UP.txt): no system wrote it.
const HAND_OFF = 'two-agents-hand-off.otlp.jsonl'

/**
 * The drawing of that sample (as src/factory/traces/record.test.ts draws it): Triage agent calls Billing agent;
 * each asks Bedrock; Billing agent calls its tool. Here Triage agent is of Support, Billing agent and its tool of
 * Finance, Bedrock of no team.
 */
function twoAgentsOfTwoTeams() {
  const doc = drawing({
    without: ['agent', 'search', 'send'],
    more: [
      ['triage', 'Triage agent', 'ephemeral-agent'],
      ['billing', 'Billing agent', 'ephemeral-agent'],
      ['lookup', 'lookup_invoice', 'mcp-server'],
    ],
    ways: [
      ['t1', 'triage', 'bedrock', 'call'],
      ['t2', 'triage', 'billing', 'call'],
      ['b1', 'billing', 'bedrock', 'call'],
      ['b2', 'billing', 'lookup', 'call'],
    ],
  })
  for (const [id, team] of [['triage', 'Support'], ['billing', 'Finance'], ['lookup', 'Finance']]) {
    const node = doc.nodes[id]
    node.factory = { ...node.factory, facts: { ...node.factory?.facts, [TEAM_FACT]: team } }
  }
  return doc
}

describe('a recorded run on a drawing with teams', () => {
  const { graph, reading } = recorded(sample(HAND_OFF), HAND_OFF, twoAgentsOfTwoTeams())
  const between = betweenOfRun(reading.run, graph)

  it('counts the one call the trace took from one team to another, with the time to its answer, and none inside a team', () => {
    // By hand from the record: the call on t2 went out at 5 s and its answer came back at 30.5 s.
    expect(between.pairs.map((pair) => [pair.from, pair.to, pair.at, pair.connectors, pair.times, pair.asks, pair.answeredIn])).toEqual([['support', 'finance', 'billing', ['t2'], 0, 1, 25.5]])
  })

  it('says it in the legend’s first sentence', () => {
    expect(crossedSays(between)).toBe('No work was handed from one team to another in this run; 1 call went between teams.')
  })
})
