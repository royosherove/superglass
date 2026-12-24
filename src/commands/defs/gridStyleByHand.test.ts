// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRID_STYLES } from '../../model/choices'
import { BACKGROUNDS } from '../../model/defaults'
import { gridStyleOf } from '../../model/gridLook'
import { useDoc } from '../../store/docStore'
import { GRID_COLOUR_COMMAND, GRID_STYLE_DRAWS, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { commandHint } from '../meta'
import { allCommands, getCommand, holdInput, isEnabled, isHeldBack, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/*
 * The grid's style by hand: one command for each style of the grid. A style command writes what the row "Grid style" of the
 * Design tab writes, shows a hidden grid in the same step, and writes nothing where its style is drawn already.
 */

const GRID = 'view.grid'
const [LINES, DOTS, SCANLINES] = GRID_STYLES.map(gridStyleCommand)
const EVERY = [LINES, DOTS, SCANLINES]
const settings = () => doc().settings
const steps = () => useDoc.getState().past.length
const written = () => JSON.stringify(doc())
const ticked = () => EVERY.filter((id) => getCommand(id)?.checked?.() === true)
/** Lays settings as a step of the store does: no reader of a file stands before it. */
const lay = (patch: Record<string, unknown>) => useDoc.getState().updateSettings(patch as never)

/** Words that a later copy of the app, or a hand in a file, may have left as the style: none is one of the list. */
const NOT_A_STYLE: ReadonlyArray<[said: string, word: unknown]> = [
  ['a plain word', 'herringbone'],
  ['the name of a prototype', '__proto__'],
  ['81 letters', 'q'.repeat(81)],
  ['a number', 7],
]
const BLUEPRINT = BACKGROUNDS[0].color
/** Colours of a grid as a drawing may say them: one that reads, one too near the canvas to be drawn, and one that is no hex colour. */
const GRID_COLOURS: ReadonlyArray<[said: string, colour: unknown]> = [
  ['a colour that reads on the canvas', '#f4b942'],
  ['the colour of the canvas itself', BLUEPRINT],
  ['a word that is no hex colour', 'teal-ish'],
]

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
})

describe('the commands of the grid’s styles', () => {
  it('are one for each style of the grid, in the list’s order, between the canvas picture and the canvas properties', () => {
    const ids = allCommands().map((command) => command.id)
    const at = ids.indexOf('view.background.picture')
    expect(ids.slice(at + 1, at + 3 + GRID_STYLES.length)).toEqual([...GRID_STYLES.map((style) => `view.gridStyle.${style}`), GRID_COLOUR_COMMAND, 'view.canvas'])
  })

  it('are titled by the style in small letters, of the View group, and have no key', () => {
    expect(EVERY.map((id) => getCommand(id)?.title)).toEqual(['Grid: lines', 'Grid: dots', 'Grid: scanlines'])
    for (const id of EVERY) {
      expect(getCommand(id)).toMatchObject({ group: 'View' })
      expect(getCommand(id)?.keys).toBeUndefined()
    }
  })

  it.each(GRID_STYLES.map((style) => [style]))('say on their second line what %s draws: under 45 letters, a capital first and no full stop', (style) => {
    const hint = commandHint(gridStyleCommand(style))
    expect(hint).toBe(GRID_STYLE_DRAWS[style])
    expect(hint).toMatch(/^[A-Z][^.]{1,43}$/)
  })

  it('can always run where Show grid can: no rule of their own greys them', () => {
    lay({ showGrid: false })
    expect(EVERY.map((id) => isEnabled(getCommand(id)!))).toEqual([true, true, true])
  })

  it('are held exactly as Show grid is while the stage cannot be seen', () => {
    const release = holdInput('a test of the grid’s styles')
    try {
      expect([GRID, ...EVERY].map((id) => isHeldBack(getCommand(id)!))).toEqual([true, true, true, true])
      expect([GRID, ...EVERY].map((id) => isEnabled(getCommand(id)!))).toEqual([false, false, false, false])
    } finally {
      release()
    }
    expect([GRID, ...EVERY].map((id) => isEnabled(getCommand(id)!))).toEqual([true, true, true, true])
  })
})

describe('a style command', () => {
  it.each([
    [DOTS, 'dots'],
    [SCANLINES, 'scanlines'],
  ])('%s writes its word into the drawing in one step', (id, word) => {
    const before = steps()
    runCommand(id)
    expect(settings().gridStyle).toBe(word)
    expect(steps()).toBe(before + 1)
  })

  it('“Grid: lines” leaves the drawing with no style at all: lines are the usual grid', () => {
    runCommand(DOTS)
    const before = steps()
    runCommand(LINES)
    expect('gridStyle' in settings()).toBe(false)
    expect(steps()).toBe(before + 1)
  })

  it.each(EVERY.map((id) => [id]))('one Undo after %s brings the drawing back byte for byte', (id) => {
    runCommand(id === SCANLINES ? DOTS : SCANLINES)
    const before = written()
    runCommand(id)
    expect(written()).not.toBe(before)
    useDoc.getState().undo()
    expect(written()).toBe(before)
  })

  it('is ticked by the style the drawing says, and the tick follows an Undo', () => {
    expect(ticked()).toEqual([LINES])
    runCommand(SCANLINES)
    expect(ticked()).toEqual([SCANLINES])
    runCommand(DOTS)
    expect(ticked()).toEqual([DOTS])
    useDoc.getState().undo()
    expect(ticked()).toEqual([SCANLINES])
    useDoc.getState().undo()
    expect(ticked()).toEqual([LINES])
  })

  it('is ticked by the style of the drawing whether or not the grid shows', () => {
    lay({ gridStyle: 'dots', showGrid: false })
    expect(ticked()).toEqual([DOTS])
  })

  it.each(EVERY.map((id, at) => [id, GRID_STYLES[at]] as const))('with the grid hidden %s shows it and draws %s, in ONE step', (id, style) => {
    lay({ showGrid: false })
    const before = steps()
    runCommand(id)
    expect([settings().showGrid, gridStyleOf(settings().gridStyle)]).toEqual([true, style])
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(settings().showGrid).toBe(false)
  })

  it.each(EVERY.map((id, at) => [id, GRID_STYLES[at]] as const))('%s writes nothing where the shown grid is drawn in %s already: 0 steps', (id, style) => {
    lay({ showGrid: true, gridStyle: style === 'lines' ? undefined : style })
    const before = [steps(), written()]
    runCommand(id)
    expect([steps(), written()]).toEqual(before)
  })

  it('works inside the diagram of a shape as Show grid does: that diagram’s grid is drawn in dots', () => {
    useDoc.getState().createSubDiagram('a')
    useDoc.getState().enterDiagram('a')
    runCommand(GRID)
    expect(settings().showGrid).toBe(false)
    runCommand(DOTS)
    expect([settings().showGrid, settings().gridStyle]).toEqual([true, 'dots'])
    expect(ticked()).toEqual([DOTS])
  })
})

describe('a drawing that says a style this copy does not know', () => {
  it.each(NOT_A_STYLE)('draws lines and ticks “Grid: lines” for %s, and no command throws', (_said, word) => {
    lay({ gridStyle: word })
    expect(gridStyleOf(settings().gridStyle)).toBe('lines')
    expect(ticked()).toEqual([LINES])
    expect(EVERY.map((id) => isEnabled(getCommand(id)!))).toEqual([true, true, true])
  })

  it.each(NOT_A_STYLE)('keeps %s through “Grid: lines”, on a shown grid in 0 steps and on a hidden one in the step that shows it', (_said, word) => {
    lay({ gridStyle: word })
    const before = steps()
    runCommand(LINES)
    expect([settings().gridStyle, steps()]).toEqual([word, before])
    lay({ showGrid: false })
    runCommand(LINES)
    expect([settings().gridStyle, settings().showGrid, steps()]).toEqual([word, true, before + 2])
  })

  it.each(NOT_A_STYLE)('loses %s when a person chooses another style, and gets it back by one Undo', (_said, word) => {
    lay({ gridStyle: word })
    runCommand(DOTS)
    expect(settings().gridStyle).toBe('dots')
    useDoc.getState().undo()
    expect(settings().gridStyle).toBe(word)
  })
})

describe('the colour of the grid', () => {
  it.each(GRID_COLOURS)('stays byte for byte through every style command: %s', (_said, colour) => {
    lay({ gridColor: colour })
    for (const id of [DOTS, SCANLINES, LINES, DOTS]) {
      runCommand(id)
      expect(settings().gridColor).toBe(colour)
    }
  })

  it('is not laid by a style command where the drawing says none', () => {
    for (const id of [DOTS, LINES]) runCommand(id)
    expect('gridColor' in settings()).toBe(false)
  })
})
