// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { keepSheetGlow } from '../../model/layerSheet'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { COMMAND_NO_GLOWING_EDGES } from '../../ui/layers/sheetGlowTurn'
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

/** What a cell of the tables says where the list is empty. */
const NO_ROW = 'no row'

/** The first row of the list for a typing, in the 3D view of the example with no layer ticked: its id, and the word greyed where it cannot run. */
function leads(state: 'B0' | 'BASIC', glows: boolean, typed: string): string {
  enter(state)
  useUI.setState({ viewMode: '3d' })
  if (glows) useDoc.getState().apply((doc) => keepSheetGlow(doc.layers[0], 0.5))
  useTicks.setState({ ids: [] })
  const row = listed(offered(), typed).at(0)
  if (!row) return NO_ROW
  return row.enabled ? row.command.id : `${row.command.id}, greyed`
}

/**
 * EVERYDAY WORDS, each with the first row of the list in four states: the whole interface while no sheet glows and while one does, then Basic the same.
 * A rule of the list that learns a new word turns no cell here.
 */
const EVERYDAY: readonly (readonly [typed: string, whole: string, wholeGlows: string, basic: string, basicGlows: string])[] = [
  ['off', 'build.role.flow, greyed', 'build.role.flow, greyed', 'suggest.switch', 'suggest.switch'],
  ['of', 'build.kinds', 'build.kinds', 'insert.concept.chief-of-staff', 'insert.concept.chief-of-staff'],
  ['take off', 'explain.remove, greyed', 'explain.remove, greyed', 'explain.remove, greyed', 'explain.remove, greyed'],
  ['turn off', 'suggest.switch', 'suggest.switch', 'suggest.switch', 'suggest.switch'],
  ['switch off', 'build.role.next, greyed', 'build.role.next, greyed', 'help.singleKeys', 'help.singleKeys'],
  ['lights off', 'observe.look.between, greyed', 'observe.look.between, greyed', 'no row', 'no row'],
  ['grid off', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow'],
  ['shadows off', 'no row', 'no row', 'no row', 'no row'],
  ['glow', 'view.stopMoving', 'view.stopMoving', 'view.stopMoving', 'view.stopMoving'],
  ['glowing', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow'],
  ['glowing edge', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow', 'layer.sheetGlow'],
  ['edge', 'arrange.alignLeft, greyed', 'arrange.alignLeft, greyed', 'arrange.alignLeft, greyed', 'arrange.alignLeft, greyed'],
  ['sheet', 'layer.sheetShape.square', 'layer.sheetShape.square', 'layer.sheetShape.square', 'layer.sheetShape.square'],
  ['layer', 'layer.addAbove', 'layer.addAbove', 'layer.toggleVisible', 'layer.toggleVisible'],
  ['layers', 'layer.tickAll', 'layer.tickAll', 'layer.tickAll', 'layer.tickAll'],
  ['light', 'view.theme', 'view.theme', 'view.theme', 'view.theme'],
  ['plain', 'factory.interface.basic', 'factory.interface.basic', 'factory.interface.basic', 'factory.interface.basic'],
  ['every', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed'],
  ['all', 'select.all', 'select.all', 'select.all', 'select.all'],
  ['remove', 'edit.delete, greyed', 'edit.delete, greyed', 'view.startView.clear, greyed', 'view.startView.clear, greyed'],
  ['clear', 'debug.breakpoints.clearAll, greyed', 'debug.breakpoints.clearAll, greyed', 'debug.breakpoints.clearAll, greyed', 'debug.breakpoints.clearAll, greyed'],
  ['reset', 'view.windowBack', 'view.windowBack', 'flow.stop', 'flow.stop'],
  ['delete', 'edit.delete, greyed', 'edit.delete, greyed', 'edit.delete, greyed', 'edit.delete, greyed'],
  ['take', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed'],
  ['take out', 'build.leaveOut, greyed', 'build.leaveOut, greyed', 'diagram.remove, greyed', 'diagram.remove, greyed'],
  ['take away', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed', 'edit.mark.clear, greyed'],
  ['hide', 'layer.hideTicked, greyed', 'layer.hideTicked, greyed', 'layer.hideTicked, greyed', 'layer.hideTicked, greyed'],
  ['neon', 'look.drawing.neon', 'look.drawing.neon', 'look.drawing.neon', 'look.drawing.neon'],
  ['border', 'style.zoneDash, greyed', 'style.zoneDash, greyed', 'style.zoneDash, greyed', 'style.zoneDash, greyed'],
]

describe.each([
  ['the whole interface, no sheet glows', 'B0', false, 0],
  ['the whole interface, a sheet glows', 'B0', true, 1],
  ['Basic, no sheet glows', 'BASIC', false, 2],
  ['Basic, a sheet glows', 'BASIC', true, 3],
] as const)('the first row of the list for an everyday word, in %s', (_where, state, glows, column) => {
  it.each(EVERYDAY)('"%s" leads with what it led with', (typed, ...led) => {
    expect(leads(state, glows, typed)).toBe(led[column])
  }, 240_000)
})

/** Typings that name the glowing edge and ask to take nothing away, each with what leads while no sheet glows. */
const NAMES_THE_EDGE: readonly (readonly [typed: string, noneGlows: string])[] = [
  ['glowing edge of the sheet', GIVE],
  ['the glowing edge of the sheet', GIVE],
  ['glowing edge of sheet', GIVE],
  ['glowing edge o', GIVE],
  ['glowing o', GIVE],
  ['glowing of', GIVE],
  ['glowing again', GIVE],
  ['glowing its', GIVE],
  ['glow of the sheet', `${TAKE_ALL}, greyed`],
]

/** Typings that ask to take the glowing edge off, by a word of taking away, by off typed whole or by the title, or that find that command alone. */
const ASKS_TO_TAKE_IT_OFF: readonly (readonly [typed: string, noneGlows: string])[] = [
  ['glow off', `${TAKE_ALL}, greyed`],
  ['glowing off', GIVE],
  ['sheet glow off', `${TAKE_ALL}, greyed`],
  ['glowing edge off', GIVE],
  ['glowing edge off every', `${TAKE_ALL}, greyed`],
  ['edge off', `${TAKE_ALL}, greyed`],
  ['sheet off', `${TAKE_ALL}, greyed`],
  ['off sheet', `${TAKE_ALL}, greyed`],
  ['take the glowing edge off', GIVE],
  ['take off the glow', `${TAKE_ALL}, greyed`],
  ['take the glowing', GIVE],
  [COMMAND_NO_GLOWING_EDGES, `${TAKE_ALL}, greyed`],
  ['remove glow', `${TAKE_ALL}, greyed`],
  ['clear glow', `${TAKE_ALL}, greyed`],
  ['reset glow', `${TAKE_ALL}, greyed`],
  ['every glow', `${TAKE_ALL}, greyed`],
  ['glow every', `${TAKE_ALL}, greyed`],
  ['plain sheet', `${TAKE_ALL}, greyed`],
  ['no glowing', `${TAKE_ALL}, greyed`],
  ['glowing edge every sheet', `${TAKE_ALL}, greyed`],
]

describe.each([
  ['the whole interface', 'B0'],
  ['Basic', 'BASIC'],
] as const)('the command that takes the glowing edge off every sheet, in %s', (_where, state) => {
  it.each(NAMES_THE_EDGE)('while a sheet glows "%s" leads with the command that gives the edge: Enter takes nothing away', (typed) => {
    expect(leads(state, true, typed)).toBe(GIVE)
  }, 240_000)

  it.each(ASKS_TO_TAKE_IT_OFF)('while a sheet glows "%s" leads with it, and it can run', (typed) => {
    expect(leads(state, true, typed)).toBe(TAKE_ALL)
  }, 240_000)

  it.each([...NAMES_THE_EDGE, ...ASKS_TO_TAKE_IT_OFF])('while no sheet glows "%s" leads with what it led with', (typed, noneGlows) => {
    expect(leads(state, false, typed)).toBe(noneGlows)
  }, 240_000)
})
