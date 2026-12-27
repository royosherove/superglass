// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { keepSheetGlow } from '../../model/layerSheet'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTicks } from '../../ui/layers/ticks'
import { registerEveryCommand } from '../defs/everyCommand'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

const GIVE = 'layer.sheetGlow'
const TAKE_ALL = 'layer.sheetsNoGlow'

/** The ids of the first rows of the list for a typing, in the 3D view of the example, with that many layers ticked. */
function rows(state: 'B0' | 'BASIC', ticked: number, typed: string, count = 2): string[] {
  enter(state)
  useUI.setState({ viewMode: '3d' })
  useTicks.setState({ ids: useDoc.getState().doc.layers.slice(0, ticked).map((layer) => layer.id) })
  return listed(offered(), typed).slice(0, count).map((row) => row.command.id)
}

describe.each([
  ['AI factory, nothing ticked', 'B0', 0],
  ['AI factory, two layers ticked', 'B0', 2],
  ['Basic, nothing ticked', 'BASIC', 0],
  ['Basic, two layers ticked', 'BASIC', 2],
] as const)('the two commands of the glowing edge in the list of commands, in %s', (_where, state, ticked) => {
  it.each(['glowing', 'glowing edge', 'sheet glow', 'edge glow'])('"%s" leads with the command that gives the edge, the way back under it', (typed) => {
    expect(rows(state, ticked, typed)).toEqual([GIVE, TAKE_ALL])
  })

  it.each([
    ['glow', 'view.stopMoving'],
    ['glows', 'view.stopMoving'],
    ['edge', 'arrange.alignLeft'],
    ['light', 'view.theme'],
    ['take off', 'explain.remove'],
    ['this layer', 'layer.tick'],
  ])('"%s" leads with what it led with before the two came', (typed, leads) => {
    expect(rows(state, ticked, typed, 1)).toEqual([leads])
  })

  it('"glowing edge" leads with the command that gives the edge while a sheet glows too', () => {
    enter(state)
    useDoc.getState().apply((doc) => keepSheetGlow(doc.layers[0], 0.5))
    expect(listed(offered(), 'glowing edge').slice(0, 2).map((row) => [row.command.id, row.enabled])).toEqual([[GIVE, true], [TAKE_ALL, true]])
  })
})
