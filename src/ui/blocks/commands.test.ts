import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { allCommands } from '../../commands/registry'
import { FACTORY_MENUS, MENUS } from '../chrome/menuSpec'
import type { MenuEntry, MenuSpec } from '../chrome/menuSpec'
import { INSERT_A_BLOCK } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/** The rows of Insert's submenu "Connected shape". */
function connectedShape(menus: readonly MenuSpec[]): MenuEntry[] {
  const insert = menus.find((menu) => menu.id === 'insert')
  const sub = insert?.entries.find((entry) => entry.type === 'submenu' && entry.label === 'Connected shape')
  return sub?.type === 'submenu' ? sub.entries : []
}

describe('where "Insert a block…" is found', () => {
  it.each([
    ['Basic', MENUS],
    ['AI factory', FACTORY_MENUS],
  ])('in %s: the last row of Insert, Connected shape, after a rule, under the one name', (_, menus) => {
    const rows = connectedShape(menus)
    expect(rows.slice(-2)).toEqual([{ type: 'separator' }, expect.objectContaining({ type: 'command', id: 'insert.block', label: INSERT_A_BLOCK, fallback: INSERT_A_BLOCK })])
    expect(rows.filter((row) => row.type === 'command')).toHaveLength(7)
  })

  it('stands in the list of commands above the extensions’ two, which stay the last of the app’s list', () => {
    const ids = allCommands().map((command) => command.id)
    expect(ids).toContain('insert.block')
    expect(ids.indexOf('insert.block')).toBeLessThan(ids.findIndex((id) => id.startsWith('extend.')))
  })
})
