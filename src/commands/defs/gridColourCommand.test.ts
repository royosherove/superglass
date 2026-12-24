// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRID_STYLES } from '../../model/choices'
import { bridge } from '../../scene/bridge'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeColourPanels, useCanvasColour, useGridColour } from '../../ui/canvas/colourPanel'
import { GRID_COLOUR, GRID_COLOUR_COMMAND, GRID_COLOUR_OFFERS, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { commandHint } from '../meta'
import { allCommands, getCommand, holdInput, isEnabled, isHeldBack, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/*
 * The colour of the grid by hand: one command that opens the panel of the colour and writes nothing itself.
 * What the panel offers and writes is held beside the panel (src/ui/canvas).
 */

const CANVAS_COLOUR = 'view.background.custom'
/** The sign of a command that asks before it does anything: one character, by its number. */
const ELLIPSIS = String.fromCodePoint(8230)
const command = () => getCommand(GRID_COLOUR_COMMAND)!
const enabled = (id: string) => isEnabled(getCommand(id)!)
const steps = () => useDoc.getState().past.length
const written = () => JSON.stringify(doc())

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  closeColourPanels()
})

afterEach(() => {
  bridge.store = null
})

describe('the command of the grid’s colour', () => {
  it('stands right after the styles of the grid and before the canvas properties', () => {
    const ids = allCommands().map((each) => each.id)
    const at = ids.indexOf(GRID_COLOUR_COMMAND)
    expect([ids[at - 1], ids[at + 1]]).toEqual([gridStyleCommand(GRID_STYLES[GRID_STYLES.length - 1]), 'view.canvas'])
  })

  it('is titled Grid colour with the one sign of a command that asks first, of the View group, and has no key', () => {
    expect(command().title).toBe(`${GRID_COLOUR}${ELLIPSIS}`)
    expect(command()).toMatchObject({ group: 'View' })
    expect(command().keys).toBeUndefined()
  })

  it('says on its second line what the panel offers: under 45 letters, a capital first and no full stop', () => {
    const hint = commandHint(GRID_COLOUR_COMMAND)
    expect(hint).toBe(GRID_COLOUR_OFFERS)
    expect(hint).toMatch(/^[A-Z][^.]{1,43}$/)
  })

  it('opens the panel at the middle of the stage and writes nothing itself', () => {
    mountFakeStage()
    const before = [steps(), written()]
    expect(runCommand(GRID_COLOUR_COMMAND)).toBe(true)
    expect(useGridColour.getState().at).toEqual({ x: 400, y: 300 })
    expect([steps(), written()]).toEqual(before)
  })

  it('closes the panel of the canvas colour as it opens, and that command closes this panel', () => {
    mountFakeStage()
    runCommand(CANVAS_COLOUR)
    runCommand(GRID_COLOUR_COMMAND)
    expect([useCanvasColour.getState().at, useGridColour.getState().at]).toEqual([null, { x: 400, y: 300 }])
    runCommand(CANVAS_COLOUR)
    expect([useCanvasColour.getState().at, useGridColour.getState().at]).toEqual([{ x: 400, y: 300 }, null])
  })

  it('can run wherever “Choose a canvas colour…” can, in both interfaces, and is greyed with it while the stage is starting', () => {
    expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map(enabled)).toEqual([true, true])
    useUI.setState({ appMode: 'basic' })
    expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map(enabled)).toEqual([true, true])
    bridge.camera = null
    expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map(enabled)).toEqual([false, false])
  })

  it('is held exactly as “Choose a canvas colour…” is while the stage cannot be seen', () => {
    const release = holdInput('a test of the grid’s colour')
    try {
      expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map((id) => isHeldBack(getCommand(id)!))).toEqual([true, true])
      expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map(enabled)).toEqual([false, false])
    } finally {
      release()
    }
    expect([CANVAS_COLOUR, GRID_COLOUR_COMMAND].map(enabled)).toEqual([true, true])
  })

  it.each([
    ['a plain word', 'teal-ish'],
    ['the name of a prototype', '__proto__'],
    ['81 letters', 'k'.repeat(81)],
    ['a number', 7],
  ])('runs on a drawing whose grid colour is %s, and leaves that word in the drawing', (_said, word) => {
    mountFakeStage()
    useDoc.getState().updateSettings({ gridColor: word } as never)
    const before = written()
    expect(enabled(GRID_COLOUR_COMMAND)).toBe(true)
    expect(runCommand(GRID_COLOUR_COMMAND)).toBe(true)
    expect(written()).toBe(before)
  })
})
