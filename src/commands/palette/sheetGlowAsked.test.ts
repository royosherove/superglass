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

/** The id of the first row of the list for a typing, in the 3D view of the example. */
function leads(state: 'B0' | 'BASIC', glows: boolean, ticked: number, typed: string): string | undefined {
  enter(state)
  useUI.setState({ viewMode: '3d' })
  if (glows) useDoc.getState().apply((doc) => keepSheetGlow(doc.layers[0], 0.5))
  useTicks.setState({ ids: useDoc.getState().doc.layers.slice(0, ticked).map((layer) => layer.id) })
  return listed(offered(), typed).at(0)?.command.id
}

describe.each([
  ['AI factory, no sheet glows, nothing ticked', 'B0', false, 0],
  ['AI factory, no sheet glows, two layers ticked', 'B0', false, 2],
  ['AI factory, a sheet glows, nothing ticked', 'B0', true, 0],
  ['AI factory, a sheet glows, two layers ticked', 'B0', true, 2],
  ['Basic, no sheet glows, nothing ticked', 'BASIC', false, 0],
  ['Basic, no sheet glows, two layers ticked', 'BASIC', false, 2],
  ['Basic, a sheet glows, nothing ticked', 'BASIC', true, 0],
  ['Basic, a sheet glows, two layers ticked', 'BASIC', true, 2],
] as const)('what a typing round the glowing edge leads with, in %s', (_where, state, glows, ticked) => {
  it.each([
    ['halo', 'insert.concept.human-in-the-loop'],
    ['shine', 'view.ui'],
    ['shin', 'view.ui'],
    ['rim', 'stage.menu'],
  ])('"%s" names no glowing edge: it leads with what it led with before the two commands came', (typed, led) => {
    expect(leads(state, glows, ticked, typed)).toBe(led)
  })

  it.each(['sheet glow', 'sheet glo', 'glow sheet', 'layer glow'])('"%s" leads with the command that gives the edge', (typed) => {
    expect(leads(state, glows, ticked, typed)).toBe(GIVE)
  })

  it.each([
    'glowing', 'glowing edge', 'glowing edges', 'edges glow', 'the glowing edge', 'the edge glow', 'the sheet glow', 'a glowing edge', 'edge glow', 'glow edge', 'glowing sheet', 'sheet glowing', 'sheet glowing edge', 'glowing edge sheet',
    'glow layer', 'glowing layer', 'layers glow', 'glowing layers', 'sheets glow', 'border glow', 'glow border', 'neon edge', 'neon sheet', 'sheet light', 'sheet edge', 'glow', 'edge',
    'sheet', 'light', 'border',
  ])('"%s" does not say take off or every: Enter never takes the edge off every sheet', (typed) => {
    expect(leads(state, glows, ticked, typed)).not.toBe(TAKE_ALL)
  })
})

describe.each([
  ['AI factory', 'B0'],
  ['Basic', 'BASIC'],
] as const)('a typing that asks to take the glowing edge off, while a sheet glows, in %s', (_where, state) => {
  it.each(['take the glowing edge off every sheet', 'take the glowing', 'take off the glow', 'every glow', 'glowing edge every sheet', 'remove glow'])(
    '"%s" leads with the command that takes the edge off every sheet',
    (typed) => {
      expect(leads(state, true, 0, typed)).toBe(TAKE_ALL)
    },
  )
})
