// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { doc, resetApp } from '../../commands/defs/testkit'
import { factoryGraph } from '../../factory/runStore'
import { giveTeam } from '../../factory/teams'
import { NO_TEAM_YET } from '../../factory/teams/words'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { NO_TEAM_LANE, teamLanes } from './teams'
import { giveTwoTeams } from './testkit'

beforeEach(() => {
  resetApp()
  giveTwoTeams()
})

const now = () => teamLanes(doc(), factoryGraph(), '')

describe('the lanes by team', () => {
  it('are the drawing’s teams in their order, each in its colour, and a last lane for no team', () => {
    const { lanes } = now()
    expect(lanes.map((lane) => lane.title)).toEqual(['Platform', 'Security', NO_TEAM_YET])
    expect(lanes.at(-1)?.key).toBe(NO_TEAM_LANE)
    expect(new Set(lanes.map((lane) => lane.color)).size).toBe(3)
  })

  it('give a shape its team’s lane, a shape of a run with no team the last lane, and a zone only a team it has', () => {
    useDoc.getState().apply((draft) => {
      giveTeam(draft, ['c'], null)
      draft.nodes.z = createNode({ id: 'z', kind: 'zone', layerId: 'top', x: 2000, z: 2000, label: 'Zone' })
      draft.nodes.owned = createNode({ id: 'owned', kind: 'zone', layerId: 'top', x: 4000, z: 2000, label: 'Owned' })
      giveTeam(draft, ['owned'], 'Security')
    })
    const { laneOf, lanes } = now()
    const key = (id: string) => laneOf(doc().nodes[id])
    const lane = (title: string) => lanes.find((one) => one.title === title)?.key
    expect(key('a')).toBe(lane('Platform'))
    expect(key('b')).toBe(lane('Security'))
    expect(key('c')).toBe(NO_TEAM_LANE)
    expect(key('z')).toBeNull()
    expect(key('owned')).toBe(lane('Security'))
  })
})
