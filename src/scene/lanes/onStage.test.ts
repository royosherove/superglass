// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { doc, resetApp } from '../../commands/defs/testkit'
import { applyLanes, placesOf, planLanes } from '../../lanes'
import { createLayer } from '../../model/defaults'
import { factoryGraph } from '../../factory/runStore'
import { useDoc } from '../../store/docStore'
import { memoryId, remember } from '../../ui/lanes/memory'
import { teamLanes } from '../../ui/lanes/teams'
import { giveTwoTeams } from '../../ui/lanes/testkit'
import { lanesOnStage } from './onStage'

/**
 * The drawing of the commands' test kit, with two teams, in lanes. `pressedHere`: this browser keeps the places
 * from before, as after the press; without it the drawing only stands in lanes (a file from another computer,
 * or teams that happen to stand in rows).
 */
function inLanes(pressedHere = true): void {
  const before = doc()
  const { lanes, laneOf } = teamLanes(doc(), factoryGraph(), '')
  const plan = planLanes(doc(), laneOf, lanes, { movable: new Set(Object.keys(doc().nodes)), reach: new Set(), grid: doc().settings.gridSize })
  if (!plan.ok) throw new Error(plan.why)
  useDoc.getState().apply((draft) => applyLanes(draft, plan))
  if (pressedHere) remember(memoryId(before, ''), placesOf(before, doc()))
}

beforeEach(() => {
  localStorage.clear()
  resetApp()
  giveTwoTeams()
})

describe('the lanes of the drawing on the stage', () => {
  it('are none while the shapes do not stand in lanes', () => {
    expect(lanesOnStage(doc(), null)).toEqual([])
  })

  it('are none on a drawing that only looks like lanes: its strips stand apart and this browser keeps no places of a press', () => {
    inLanes(false)
    expect(lanesOnStage(doc(), null)).toEqual([])
  })

  it('are a title a team once the press laid them here, and none again when a shape is dragged into another strip', () => {
    inLanes()
    expect(lanesOnStage(doc(), null).map((lane) => lane.title)).toEqual(['Platform', 'Security'])
    useDoc.getState().apply((draft) => {
      draft.nodes.a.position = { ...draft.nodes.b.position }
    })
    expect(lanesOnStage(doc(), null)).toEqual([])
  })

  it('stand each title on the sheet that holds most of its lane’s shapes, not on the lowest', () => {
    inLanes()
    const lowest = doc().layers[0].id
    expect(lanesOnStage(doc(), null).map((lane) => lane.sheet)).toEqual([lowest, lowest])
    useDoc.getState().apply((draft) => {
      draft.layers.push(createLayer('Up', 1, 'up'))
      for (const node of Object.values(draft.nodes)) node.layerId = 'up'
    })
    expect(lanesOnStage(doc(), null).map((lane) => lane.sheet)).toEqual(['up', 'up'])
  })

  it('do not count a locked shape, a shape on a layer whose eye is closed, or one that “Show only” takes off the stage', () => {
    inLanes()
    const astray = (change: (draft: ReturnType<typeof doc>) => void) => {
      useDoc.getState().apply((draft) => {
        draft.nodes.a.position = { ...draft.nodes.b.position }
        change(draft)
      })
    }
    astray((draft) => {
      draft.nodes.a.locked = true
    })
    expect(lanesOnStage(doc(), null)).toHaveLength(2)
    useDoc.getState().undo()
    astray(() => {})
    expect(lanesOnStage(doc(), ['b', 'c', 'm'])).toHaveLength(2)
    expect(lanesOnStage(doc(), null)).toHaveLength(0)
  })
})
