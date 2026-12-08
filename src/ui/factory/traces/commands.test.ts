import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FACTORY_ONLY } from '../../../commands/interface'
import { commandHint, commandUnavailable, splitDefs } from '../../../commands/meta'
import { allCommands, getCommand, registerCommands, unregisterCommands } from '../../../commands/registry'
import { useUI } from '../../../store/uiStore'
import { FACTORY_MENUS, MENUS } from '../../chrome/menuSpec'
import type { MenuEntry } from '../../chrome/menuSpec'
import { RUN_OPEN, traceCommands } from './commands'

/** "Open a recorded run…": the command, where it is offered, and that Basic has nothing of it. */

beforeAll(() => registerCommands(splitDefs(traceCommands())))
afterAll(() => unregisterCommands([RUN_OPEN]))
beforeEach(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))

const fileRows = (menus: typeof MENUS): MenuEntry[] => menus.find((menu) => menu.id === 'file')?.entries ?? []

describe('run.open', () => {
  it('is a command of the Factory group with no chord, its hint and its keywords', () => {
    const command = getCommand(RUN_OPEN)
    expect(command).toMatchObject({ id: 'run.open', title: 'Open a recorded run…', group: 'Factory' })
    expect(command?.keys ?? []).toEqual([])
    expect(command?.keywords).toBe('import trace opentelemetry otel otlp x-ray agentcore cloudwatch real recorded file')
    expect(commandHint(RUN_OPEN)).toBe('A trace file from a real system, read on this machine')
    expect(allCommands().some((one) => one.id === RUN_OPEN)).toBe(true)
  })

  it('runs in every view of AI factory', () => {
    for (const factoryView of ['build', 'story', 'simulate', 'observe'] as const) {
      useUI.setState({ factoryView })
      expect(getCommand(RUN_OPEN)?.enabled?.(), factoryView).toBe(true)
      expect(commandUnavailable(RUN_OPEN), factoryView).toBeUndefined()
    }
  })

  it('is greyed in Basic with the app’s one sentence for that', () => {
    useUI.setState({ appMode: 'basic' })
    expect(getCommand(RUN_OPEN)?.enabled?.()).toBe(false)
    expect(commandUnavailable(RUN_OPEN)).toBe(FACTORY_ONLY)
    expect(FACTORY_ONLY).toBe('This belongs to the AI factory interface')
  })

  it('has its row in File after "Browse examples", a row that is there only while the command can run: never in Basic', () => {
    for (const menus of [MENUS, FACTORY_MENUS]) {
      const rows = fileRows(menus)
      const at = rows.findIndex((row) => row.type === 'command' && row.id === 'file.examples')
      expect(at).toBeGreaterThanOrEqual(0)
      expect(rows[at + 1]).toMatchObject({ type: 'command', id: 'run.open', optional: true, whenAvailable: true })
    }
  })

  it('has its row in Factory, under "This run", right after "Save this run": in the menu of AI factory alone', () => {
    /** The rows of a submenu, wherever in a menu it is. */
    const under = (entries: readonly MenuEntry[], label: string): MenuEntry[] | undefined => {
      for (const entry of entries) {
        if (entry.type !== 'submenu') continue
        if (entry.label === label) return entry.entries
        const deeper = under(entry.entries, label)
        if (deeper) return deeper
      }
      return undefined
    }
    const factory = FACTORY_MENUS.find((menu) => menu.id === 'factory')?.entries ?? []
    const rows = under(factory, 'This run') ?? []
    const at = rows.findIndex((row) => row.type === 'command' && row.id === 'run.save')
    expect(at).toBeGreaterThanOrEqual(0)
    expect(rows[at + 1]).toMatchObject({ type: 'command', id: 'run.open', label: 'Open a recorded run…', optional: true })
    // Basic's menu bar has no Factory menu, and so no such row.
    expect(MENUS.some((menu) => menu.id === 'factory')).toBe(false)
  })
})
