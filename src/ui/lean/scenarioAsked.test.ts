import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { WINDOW_BACK } from '../../commands/windowBack'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { useShell } from '../factory/shell'
import { takeListOwed, useScenarioAsked } from './scenarioAsked'

/* Whether the scenario's picker was asked for in the simple UI's Build: the fact by which the tool line draws it. The stores and the commands' own telling are the real ones; the two commands do nothing. */

const CHOOSE = 'scenario.pick'
const OTHER = 'scenario.next'
const asked = () => useScenarioAsked.getState().asked
/** Build is left for another view and come back to: whatever was asked for is forgotten. */
const leftAndBack = (): void => {
  useUI.setState({ factoryView: 'observe' })
  useUI.setState({ factoryView: 'build' })
}

beforeEach(() => {
  registerCommands([CHOOSE, OTHER, WINDOW_BACK].map((id) => ({ id, title: id, group: 'Factory', run: () => {} })))
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  startShell('lean')
})

afterEach(() => {
  unregisterCommands([CHOOSE, OTHER, WINDOW_BACK])
  useShell.setState({ renamingScenario: null })
  leftAndBack()
  startShell(null)
})

describe('whether the scenario’s picker was asked for in the simple UI’s Build', () => {
  it('is not so as Build opens, nor after another command ran', () => {
    expect(asked()).toBe(false)
    runCommand(OTHER)
    expect(asked()).toBe(false)
  })

  it('is so once the command that chooses a scenario ran there, and stays so while Build stays; it is forgotten when Build is left, for another view and for a plain diagram, and back in Build it is asked for anew', () => {
    runCommand(CHOOSE)
    expect(asked()).toBe(true)
    runCommand(OTHER)
    expect(asked()).toBe(true)
    leftAndBack()
    expect(asked()).toBe(false)
    runCommand(CHOOSE)
    expect(asked()).toBe(true)
    useUI.setState({ appMode: 'basic' })
    expect(asked()).toBe(false)
    useUI.setState({ appMode: 'factory' })
    expect(asked()).toBe(false)
  })

  it('is so when a rename of the scenario begins there: the name is typed in the picker’s place, and no list is owed', () => {
    useShell.setState({ renamingScenario: 'a-scenario' })
    expect([asked(), takeListOwed()]).toEqual([true, false])
  })

  it('owes the picker that comes its list, once, where the command asked and no picker stood: taken, it is owed no more; asked for again while the picker stands nothing is owed, for the command opens the list itself; and what was owed and not taken is forgotten with Build', () => {
    runCommand(CHOOSE)
    expect([takeListOwed(), takeListOwed(), asked()]).toEqual([true, false, true])
    runCommand(CHOOSE)
    expect(takeListOwed()).toBe(false)
    leftAndBack()
    runCommand(CHOOSE)
    leftAndBack()
    expect([asked(), takeListOwed()]).toEqual([false, false])
  })

  it('is forgotten when the window is put back as it opens: the picker leaves the line of tools', () => {
    runCommand(CHOOSE)
    runCommand(WINDOW_BACK)
    expect([asked(), takeListOwed()]).toEqual([false, false])
  })

  it('is not so in another place of the simple UI, where the place line keeps the picker, nor in the classic UI’s Build (a guard)', () => {
    useUI.setState({ factoryView: 'story' })
    runCommand(CHOOSE)
    useShell.setState({ renamingScenario: 'a-scenario' })
    expect(asked()).toBe(false)
    useShell.setState({ renamingScenario: null })
    useUI.setState({ factoryView: 'build' })
    startShell(null)
    runCommand(CHOOSE)
    useShell.setState({ renamingScenario: 'a-scenario' })
    expect(asked()).toBe(false)
  })
})
