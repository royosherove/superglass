// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, ui } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { TURN_INTO } from './commands'
import { HINT, TITLE } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The command "Change shape…" on the commands' small document: a (a rounded box), b (a diamond) and c (a
 * cylinder) on the base layer, m on the layer above.
 */

const enabled = () => isEnabled(getCommand(TURN_INTO)!)
/** The titles the list of commands answers with for these words, the first row first. */
const found = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))
const add = (kind: 'zone' | 'text' | 'note' | 'image') => useDoc.getState().addNode({ id: kind, layerId: 'base', kind, x: 0, z: 400 })

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

describe('"Change shape…" in the list of commands', () => {
  it('is one command of the group Style, with its words, its hint and the key Alt+T', () => {
    expect(getCommand(TURN_INTO)).toMatchObject({ title: TITLE, group: 'Style', keys: ['Alt+T'] })
    expect(commandHint(TURN_INTO)).toBe(HINT)
  })

  it.each([
    ['one shape', ['a']],
    ['several shapes of several sorts', ['a', 'b', 'c']],
  ])('can run with %s selected, and opens the list of every shape', (_, nodeIds) => {
    select(nodeIds)
    expect(enabled()).toBe(true)
    runCommand(TURN_INTO)
    expect(ui().dialog).toBe('turnInto')
  })

  it('is there and can run in Basic too', () => {
    ui().setAppMode('basic')
    select(['b'])
    expect(enabled()).toBe(true)
  })

  it('is greyed with nothing selected, and says to select a shape', () => {
    expect(enabled()).toBe(false)
    expect(commandUnavailable(TURN_INTO)).toBe('Select a shape first')
    runCommand(TURN_INTO)
    expect(ui().dialog).toBeNull()
  })

  it.each(['zone', 'text', 'note', 'image'] as const)('can run for a %s, alone and beside a shape, as "Change shape to …" can', (kind) => {
    add(kind)
    for (const nodeIds of [[kind], ['a', kind]]) {
      select(nodeIds)
      expect(enabled(), nodeIds.join()).toBe(true)
      expect(commandUnavailable(TURN_INTO)).toBe(commandUnavailable('style.shape.box'))
    }
  })

  it('is greyed for a locked shape in the words of "Change shape to …", and not where another selected shape may change', () => {
    useDoc.getState().updateNodes(['a'], { locked: true })
    select(['a'])
    expect(enabled()).toBe(false)
    expect(commandUnavailable(TURN_INTO)).toBe(commandUnavailable('style.shape.diamond'))
    expect(commandUnavailable(TURN_INTO)).toMatch(/^The selected shape is locked/)
    select(['a', 'b'])
    expect(enabled()).toBe(true)
  })

  it('is found by the words a person would type, first among the answers for "change shape"', () => {
    select(['a'])
    expect(found('change shape')[0]).toBe(TITLE)
    for (const words of ['all shapes', 'turn into', 'make it a']) expect(found(words), words).toContain(TITLE)
  })
})
