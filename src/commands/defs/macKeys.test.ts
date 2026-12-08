// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { allCommands, commandsForChord, getCommand, isFunctionKey } from '../registry'
import { registerAllCommands } from './index'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/**
 * The owner's keyboard is a Mac's, where a function key needs fn held: no function key is the only way to a
 * command. The chord a command SHOWS is held in ../registry.test.ts.
 */
describe('a Mac reaches every command without fn', () => {
  it('no command has a function key alone', () => {
    const withKeys = allCommands().filter((command) => (command.keys ?? []).length > 0)
    expect(withKeys.length).toBeGreaterThan(100)
    expect(withKeys.filter((command) => (command.keys ?? []).every(isFunctionKey)).map((command) => command.id)).toEqual([])
  })

  // `inFields`: the three that run while the keyboard is in a text field carry Cmd, so that the chord types nothing there.
  it.each([
    { id: 'focus.next', functionKey: 'F6', chord: 'Alt+Mod+.', inFields: true },
    { id: 'focus.previous', functionKey: 'Shift+F6', chord: 'Alt+Mod+,', inFields: true },
    { id: 'help.tutorials', functionKey: 'F1', chord: 'Alt+Mod+/', inFields: true },
    { id: 'help.learnView', functionKey: 'Shift+F1', chord: 'Alt+Shift+Mod+/', inFields: false },
    { id: 'stage.menu', functionKey: 'Shift+F10', chord: 'Alt+Shift+Enter', inFields: false },
    { id: 'debug.breakpoints.clearAll', functionKey: 'Shift+Mod+F9', chord: 'Alt+Shift+P', inFields: false },
  ])('$id keeps $functionKey and is the one command on $chord', ({ id, functionKey, chord, inFields }) => {
    // The chord leads: a reader that takes a command's first key shows the one a Mac reaches.
    expect(getCommand(id)?.keys).toEqual([chord, functionKey])
    expect(commandsForChord(functionKey).map((command) => command.id)).toContain(id)
    expect(commandsForChord(chord).map((command) => command.id)).toEqual([id])
    expect(getCommand(id)?.allowInInputs ?? false).toBe(inFields)
    expect(!inFields || chord.includes('Mod')).toBe(true)
  })
})
