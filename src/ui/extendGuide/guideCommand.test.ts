import { beforeEach, describe, expect, it } from 'vitest'
import { AGENT_WAYS } from '../../api/agentWays'
import { registerAllCommands } from '../../commands/defs'
import { allCommands, getCommand, runCommand } from '../../commands/registry'
import { paletteRows } from '../../commands/palette/model'
import { registerBuiltInKinds } from '../../extend/builtInKinds'
import { NAME } from '../../name.mjs'
import { useUI } from '../../store/uiStore'
import { FACTORY_MENUS, MENUS } from '../chrome/menuSpec'
import { EXTEND_GUIDE, EXTEND_GUIDE_TITLE, extendGuideCommands } from './guideCommand'

/** The command of Help that says what a person can add of their own. */

const found = (typed: string) => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))

beforeEach(() => {
  registerBuiltInKinds()
  useUI.setState({ appMode: 'factory', dialog: null })
  registerAllCommands()
})

describe('the command that says how the app is extended', () => {
  it('is one command of Help, titled by the name of the app, with no ellipsis and no key', () => {
    expect(extendGuideCommands().map((def) => [def.id, def.title, def.group, def.keys])).toEqual([[EXTEND_GUIDE, `Extend ${NAME.display}`, 'Help', undefined]])
    expect(EXTEND_GUIDE_TITLE).not.toMatch(/…|\.\.\./)
    expect(getCommand(EXTEND_GUIDE)?.title).toBe(EXTEND_GUIDE_TITLE)
  })

  it('opens its dialog, in Basic as in AI factory', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode, dialog: null })
      registerAllCommands()
      expect(runCommand(EXTEND_GUIDE), appMode).toBe(true)
      expect(useUI.getState().dialog, appMode).toBe('extendGuide')
    }
  })

  it('is the last row of Help in both interfaces, titled by its command and always there', () => {
    for (const menus of [MENUS, FACTORY_MENUS]) {
      const help = menus.find((menu) => menu.id === 'help')!
      const last = help.entries[help.entries.length - 1]
      expect(last).toMatchObject({ type: 'command', id: EXTEND_GUIDE })
      expect(last).not.toHaveProperty('optional')
      expect(help.entries.filter((entry) => 'id' in entry && entry.id === EXTEND_GUIDE)).toHaveLength(1)
    }
  })

  it('leaves the two commands of File for extensions the last two of the list', () => {
    expect(allCommands().slice(-3).map((command) => command.id)).toEqual(['extend.manage', 'extend.addFile', 'shape.putIn'])
    expect(allCommands().findIndex((command) => command.id === EXTEND_GUIDE)).toBeLessThan(allCommands().findIndex((command) => command.id === 'extend.manage'))
  })

  it('leads the list of commands where “extend” is typed whole', () => {
    for (const typed of ['extend', 'Extend', `extend ${NAME.display.toLowerCase()}`]) expect(found(typed)[0], typed).toBe(EXTEND_GUIDE)
  })

  it('is listed for plugin, plug-in and add-on, behind what led before it came', () => {
    expect(found('plugin')).toEqual(['insert.concept.plugin', EXTEND_GUIDE])
    expect(found('plug-in')).toEqual(['extend.manage', 'extend.addFile', EXTEND_GUIDE])
    expect(found('add-on')).toEqual(['extend.manage', 'extend.addFile', EXTEND_GUIDE])
  })

  it('leads nothing on the way to its word: what led leads', () => {
    for (const typed of ['ext', 'exte', 'exten']) expect(found(typed)[0], typed).toBe('extend.manage')
  })

  it('has a row that says what an agent does in its place: the tool that lists the extensions, as for the manager', () => {
    expect(AGENT_WAYS.ways[EXTEND_GUIDE]).toEqual(AGENT_WAYS.ways['extend.manage'])
    expect(AGENT_WAYS.ways[EXTEND_GUIDE]).toMatchObject({ tool: 'get_extensions' })
    expect(AGENT_WAYS.owed[EXTEND_GUIDE]).toBeUndefined()
  })
})
