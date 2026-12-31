// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { doc, position, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../commands/registry'
import { factoryGraph } from '../../factory/runStore'
import { giveTeam } from '../../factory/teams'
import { betweenOf, pairsOf } from '../../factory/teams/between'
import { NO_TEAM_ANYWHERE } from '../../factory/teams/words'
import { lanesOf } from '../../lanes'
import { arrangedSays, BACK_GONE, BACK_HINT, BACK_NOT_HERE, BACK_NOTHING, IN_LANES_ALREADY, LANES_HINT, NO_SHAPES, NOTHING_MOVES, oneLane, putBackSays, standsInLanes, VIEWS_STAY } from '../../lanes/words'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { arrangedFacts } from '../connectors/arrange/sentences'
import { LANES_BACK_ID, LANES_TEAM_ID } from './ids'
import { LANES_KEY } from './memory'
import { sayLanesOnOpen } from './onOpen'
import { teamLanes } from './teams'
import { giveTwoTeams } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let stopHotkeys: () => void

beforeAll(() => {
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
  stopHotkeys = installHotkeys()
})
afterAll(() => stopHotkeys())
beforeEach(() => {
  localStorage.clear()
  resetApp()
  giveTwoTeams()
})

const enabled = (id: string) => isEnabled(getCommand(id)!)
const press = () => runCommand(LANES_TEAM_ID)
const back = () => runCommand(LANES_BACK_ID)
const undo = () => useDoc.getState().undo()
const apply = useDoc.getState().apply
const standing = () => {
  const { lanes, laneOf } = teamLanes(doc(), factoryGraph(), '')
  return lanesOf(doc(), laneOf, lanes)
}
const undoKey = () => shortcutLabel('edit.undo') ?? ''
const handOffs = () => pairsOf(betweenOf(factoryGraph())).reduce((sum, pair) => sum + pair.handOffs, 0)

describe('the two commands of the lanes', () => {
  it('are commands of the group Factory with no key, found by the words a person would type, each with its hint', () => {
    expect(getCommand(LANES_TEAM_ID)).toMatchObject({ title: 'Arrange in lanes by team', group: 'Factory', keywords: 'swimlane swimlanes lanes team teams rows ownership' })
    expect(getCommand(LANES_BACK_ID)).toMatchObject({ title: 'Put the shapes back as before the lanes', group: 'Factory', keywords: 'undo lanes back restore my drawing' })
    expect([getCommand(LANES_TEAM_ID)!.keys ?? [], getCommand(LANES_BACK_ID)!.keys ?? []]).toEqual([[], []])
    expect([commandHint(LANES_TEAM_ID), commandHint(LANES_BACK_ID)]).toEqual([LANES_HINT, BACK_HINT])
  })

  it('are greyed in Basic with the sentence of the interface', () => {
    useUI.setState({ appMode: 'basic' })
    expect([enabled(LANES_TEAM_ID), enabled(LANES_BACK_ID)]).toEqual([false, false])
    expect([commandUnavailable(LANES_TEAM_ID), commandUnavailable(LANES_BACK_ID)]).toEqual([FACTORY_ONLY, FACTORY_ONLY])
  })

  it('“Arrange in lanes by team” is greyed on a diagram with no shape', () => {
    apply((draft) => {
      draft.nodes = {}
      draft.edges = {}
    })
    expect(enabled(LANES_TEAM_ID)).toBe(false)
    expect(commandUnavailable(LANES_TEAM_ID)).toBe(NO_SHAPES)
  })
})

describe('“Arrange in lanes by team”', () => {
  it('moves the shapes into one strip a team, in the teams’ order, turns the lens to Teams and says what it did', () => {
    expect(standing().apart).toBe(false)
    press()
    expect(standing()).toMatchObject({ apart: true, lanes: [{ title: 'Platform' }, { title: 'Security' }] })
    expect(ui().lens.build).toBe('teams')
    expect(handOffs()).toBe(1)
    // Client and Cache are of one rank on two layers: they stand under each other, and Client's connector to Route passes Cache in the flat view.
    expect(toasts()).toEqual([arrangedSays({ shapes: 4, lanes: 2, handOffs: 1, shows: 'Shapes show: Teams', undo: undoKey(), kept: 'computer', views: false }), arrangedFacts({ handMade: 0, through: 1, stayed: 0 })])
  })

  it('does not say what the shapes show where they showed the teams already', () => {
    ui().setLens('teams')
    press()
    expect(toasts()[0]).not.toContain('Shapes show')
  })

  it('says that saved views keep looking where they looked, only where the drawing has one', () => {
    press()
    expect(toasts()[0]).not.toContain(VIEWS_STAY)
    useDoc.getState().undo()
    apply((draft) => {
      draft.views.push({ id: 'view', name: 'From the side', pose: { position: [0, 800, 800], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
    })
    press()
    expect(toasts()[0]).toContain(VIEWS_STAY)
  })

  it('is ONE step: Undo gives the drawing back deep-equal, and takes what it said off the page', () => {
    const before = doc()
    press()
    expect(doc()).not.toEqual(before)
    undo()
    expect(doc()).toEqual(before)
    expect(toasts()).toEqual([])
  })

  it('keeps every connector’s ends, label and what is set for a run', () => {
    const before = doc()
    press()
    for (const [id, edge] of Object.entries(doc().edges)) {
      const was = before.edges[id]
      expect({ ...edge, waypoints: undefined, source: edge.source.nodeId, target: edge.target.nodeId }).toEqual({ ...was, waypoints: undefined, source: was.source.nodeId, target: was.target.nodeId })
    }
  })

  it('a second press says the shapes stand in their lanes already and changes nothing', () => {
    press()
    const inLanes = doc()
    press()
    expect(doc()).toBe(inLanes)
    expect(toasts().at(-1)).toBe(IN_LANES_ALREADY)
  })

  it('with no team in the drawing changes nothing, says the model’s sentence and leaves the lens', () => {
    apply((draft) => giveTeam(draft, ['a', 'b', 'c', 'm'], null))
    const before = doc()
    press()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([NO_TEAM_ANYWHERE])
    expect(ui().lens.build).toBe('none')
  })

  it('with one team for every shape says there is one lane', () => {
    apply((draft) => giveTeam(draft, ['a', 'b', 'c', 'm'], 'Platform'))
    const before = doc()
    press()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([oneLane('Platform')])
    expect(ui().lens.build).toBe('none')
  })

  it('where every shape is locked says that nothing can move', () => {
    apply((draft) => {
      for (const node of Object.values(draft.nodes)) node.locked = true
    })
    press()
    expect(toasts()).toEqual([NOTHING_MOVES])
  })

  it('leaves a locked shape where it is and says that it stayed', () => {
    apply((draft) => {
      draft.nodes.c.locked = true
    })
    const was = position('c')
    press()
    expect(position('c')).toEqual(was)
    expect(toasts()).toContain(arrangedFacts({ handMade: 0, through: 0, stayed: 1 }))
  })

  it('counts the shapes that stayed and not the zone that stayed with them', () => {
    apply((draft) => {
      const held = draft.nodes.c
      draft.nodes.zone = createNode({ id: 'zone', kind: 'zone', layerId: held.layerId, x: held.position.x, z: held.position.z, label: 'Zone', size: { width: held.size.width + 40, depth: held.size.depth + 40 } })
      held.locked = true
    })
    const was = position('zone')
    press()
    expect(position('zone')).toEqual(was)
    expect(toasts()).toContain(arrangedFacts({ handMade: 0, through: 0, stayed: 1 }))
  })
})

describe('“Put the shapes back as before the lanes”', () => {
  it('is greyed where nothing was arranged in lanes', () => {
    expect(enabled(LANES_BACK_ID)).toBe(false)
    expect(commandUnavailable(LANES_BACK_ID)).toBe(BACK_NOTHING)
  })

  it('after three edits puts every shape where it stood; a renamed shape keeps its name, a shape made since stays; ONE Undo undoes it', () => {
    const before = doc()
    press()
    apply((draft) => {
      draft.nodes.a.label = 'Renamed'
      draft.nodes.made = createNode({ id: 'made', layerId: 'base', x: 4000, z: 4000, label: 'Made since' })
      draft.nodes.b.position = { x: draft.nodes.b.position.x + 40, z: draft.nodes.b.position.z }
    })
    const edited = doc()
    expect(enabled(LANES_BACK_ID)).toBe(true)
    back()
    for (const id of ['a', 'b', 'c', 'm']) expect(position(id), id).toEqual(before.nodes[id].position)
    expect(doc().nodes.a.label).toBe('Renamed')
    expect(position('made')).toEqual({ x: 4000, z: 4000 })
    expect(doc().edges).toEqual(before.edges)
    expect(toasts().at(-1)).toBe(putBackSays(4, undoKey()))
    undo()
    expect(doc()).toEqual(edited)
    expect(toasts()).not.toContain(putBackSays(4, undoKey()))
  })

  it('once the shapes are back is greyed and says so; Undo of it brings the lanes and the way back again', () => {
    press()
    back()
    expect(commandUnavailable(LANES_BACK_ID)).toBe(BACK_GONE)
    undo()
    expect(enabled(LANES_BACK_ID)).toBe(true)
  })

  it('NEVER LOSES WORK: press, Undo, two shapes moved by hand, press, back: the two stand where the hand put them', () => {
    press()
    undo()
    expect(enabled(LANES_BACK_ID)).toBe(false)
    expect(commandUnavailable(LANES_BACK_ID)).toBe(BACK_GONE)
    apply((draft) => {
      draft.nodes.a.position = { x: -600, z: 300 }
      draft.nodes.c.position = { x: 900, z: -300 }
    })
    const byHand = doc()
    press()
    back()
    expect(position('a')).toEqual({ x: -600, z: 300 })
    expect(position('c')).toEqual({ x: 900, z: -300 })
    expect(doc().nodes).toEqual(byHand.nodes)
  })

  it('a press on a drawing that still stands in lanes keeps the first places', () => {
    const before = doc()
    press()
    apply((draft) => {
      draft.nodes.a.position = { x: draft.nodes.a.position.x, z: draft.nodes.a.position.z + 2000 }
    })
    press()
    back()
    for (const id of ['a', 'b', 'c', 'm']) expect(position(id), id).toEqual(before.nodes[id].position)
  })

  it('a page that has only just opened reads the places from the browser', async () => {
    press()
    const kept = localStorage.getItem(LANES_KEY)
    expect(kept).not.toBeNull()
    vi.resetModules()
    const fresh = await import('./memory')
    expect(fresh.placesFor(fresh.memoryId(doc(), ''))).toEqual(JSON.parse(kept as string)[0].places)
  })

  it('on a drawing that stands in lanes with no places kept here (a file from another computer, or teams that happen to stand in rows) is greyed and claims no lanes made elsewhere', () => {
    press()
    localStorage.clear()
    expect(enabled(LANES_BACK_ID)).toBe(false)
    expect(commandUnavailable(LANES_BACK_ID)).toBe(BACK_NOT_HERE)
  })

  it('where the browser refuses to keep them, the page holds the places and the message says until when', () => {
    const before = doc()
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    try {
      press()
      expect(toasts()[0]).toMatch(/the places from before are kept until this page is closed\.$/)
      expect(localStorage.getItem(LANES_KEY)).toBeNull()
      back()
      expect(doc().nodes).toEqual(before.nodes)
    } finally {
      refuse.mockRestore()
      // The next write goes to the browser again, and the page holds nothing itself.
      undo()
      undo()
      press()
      expect(localStorage.getItem(LANES_KEY)).not.toBeNull()
    }
  })
})

describe('a drawing that opens in the lanes a press of this browser left it in', () => {
  /** As after a reload: the drawing in lanes, the view on the lens it starts with, no message up. */
  const inLanesAfterReload = () => {
    press()
    ui().setLens('none')
    useUI.setState({ toasts: [] })
  }
  const said = () => standsInLanes(shortcutLabel(FIND_A_COMMAND) ?? '')

  it('says so in ONE passing message with the way back, the lens being off', () => {
    inLanesAfterReload()
    sayLanesOnOpen()
    sayLanesOnOpen()
    expect(toasts()).toEqual([said()])
  })

  it('says nothing where the titles say it (the lens is Teams), before a room, or in Basic', () => {
    inLanesAfterReload()
    ui().setLens('teams')
    sayLanesOnOpen()
    ui().setLens('none')
    useUI.setState({ presenting: true })
    sayLanesOnOpen()
    useUI.setState({ presenting: false, appMode: 'basic' })
    sayLanesOnOpen()
    useUI.setState({ appMode: 'factory' })
    expect(toasts()).toEqual([])
  })

  it('says nothing of a drawing that was not laid in lanes here: never pressed, the press undone, or in lanes with no places kept', () => {
    sayLanesOnOpen()
    inLanesAfterReload()
    undo()
    sayLanesOnOpen()
    useDoc.getState().redo()
    localStorage.clear()
    sayLanesOnOpen()
    expect(toasts()).toEqual([])
  })
})
