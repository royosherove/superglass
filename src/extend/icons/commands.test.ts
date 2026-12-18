// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme, shapeThemes } from '../../art'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { refreshThemeCommands, registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, getCommand, runCommand } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { checkExtension } from '../client'
import type { Extension } from '../format'
import { registerKind } from '../kinds'
import example from './examples/blueprint.superglass-ext.json'
import { iconsKind, iconsWork } from './kind'
import { take } from './take'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/**
 * The commands follow an added set: the set's
 * command is there the moment it is added and gone the moment it goes; every other set is as it was.
 */

/** The last of the sets that the app ships: an added set stands right after it. */
const LAST_SHIPPED = SHIPPED_SETS[SHIPPED_SETS.length - 1].id

let blueprint: Extension

beforeAll(async () => {
  registerKind(iconsKind, iconsWork)
  registerAllCommands()
  const read = await checkExtension(example)
  if (!read.ok) throw new Error(read.problems.join(' '))
  blueprint = read.extension
})

beforeEach(() => {
  resetApp(loadSample('ticket-to-pull-request')!)
})

const named = (set: string): number => Object.values(useDoc.getState().doc.nodes).filter((node) => node.art?.startsWith(`${set}/`)).length
const themeCommandIds = (): string[] => allCommands().map((command) => command.id).filter((id) => id.startsWith('theme.') && id !== 'theme.next')

describe('the command of a set that is added', () => {
  it('is there the moment the set comes, runs by its id, and puts the drawing in the set in one undo step', () => {
    expect(getCommand('theme.x-blueprint')).toBeUndefined()
    const taken = take(blueprint)
    // No palette was opened and nothing was refreshed.
    expect(getCommand('theme.x-blueprint')).toMatchObject({ title: 'Icon set: Blueprint', group: 'View' })
    const steps = useDoc.getState().past.length
    expect(runCommand('theme.x-blueprint')).toBe(true)
    expect(useDoc.getState().doc.settings.shapeTheme).toBe('x-blueprint')
    expect(named('x-blueprint')).toBe(13)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(getCommand('theme.x-blueprint')?.checked?.()).toBe(true)
    useDoc.getState().undo()
    expect(named('tiles')).toBe(13)
    taken.giveBack()
  })

  it('is listed by the palette after the shipped sets and before Classic shapes, as the registry lists the set', () => {
    const taken = take(blueprint)
    expect(shapeThemes().map((theme) => theme.id).slice(-3)).toEqual([LAST_SHIPPED, 'x-blueprint', 'classic'])
    const rows = paletteRows(allCommands(), 'shape theme blueprint').filter((row): row is PaletteItem => row.type === 'command')
    expect(rows[0]?.command.id).toBe('theme.x-blueprint')
    taken.giveBack()
  })

  it('is stepped through by "Next icon set"', () => {
    const taken = take(blueprint)
    useDoc.getState().setShapeTheme(LAST_SHIPPED)
    runCommand('theme.next')
    expect(useDoc.getState().doc.settings.shapeTheme).toBe('x-blueprint')
    runCommand('theme.next')
    expect(useDoc.getState().doc.settings.shapeTheme).toBe('classic')
    taken.giveBack()
  })

  it('is gone the moment the set goes, and made again with the set\'s new name when the set is changed', () => {
    const before = themeCommandIds()
    const taken = take(blueprint)
    expect(themeCommandIds()).toEqual([...before, 'theme.x-blueprint'])
    taken.giveBack()
    expect(getCommand('theme.x-blueprint')).toBeUndefined()
    expect(themeCommandIds()).toEqual(before)
    const again = take({ ...blueprint, name: 'Cyanotype' })
    expect(getCommand('theme.x-blueprint')?.title).toBe('Icon set: Cyanotype')
    again.giveBack()
    expect(themeCommandIds()).toEqual(before)
  })

  it('leaves every other set as it was: a theme registered late by another id gets its command when the list is refreshed', () => {
    const giveBack = registerShapeTheme({ id: 'late-for-icons', name: 'Late', description: '' }, {})
    expect(getCommand('theme.late-for-icons')).toBeUndefined()
    expect(refreshThemeCommands()).toBe(1)
    expect(getCommand('theme.late-for-icons')).toBeDefined()
    giveBack()
  })
})
