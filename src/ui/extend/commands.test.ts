import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { allCommands, getCommand, runCommand, unregisterCommands } from '../../commands/registry'
import { paletteRows } from '../../commands/palette/model'
import { registerKind } from '../../extend/kinds'
import { noteRow, noteWork, registerNoteKind } from '../../extend/testKind'
import { useUI } from '../../store/uiStore'
import { MENUS } from '../chrome/menuSpec'
import { extendCommands } from './commands'
import { useExtendUi } from './open'

/** The two commands: in Basic as in AI factory. */

const there = () => ['extend.manage', 'extend.addFile'].filter((id) => getCommand(id) !== undefined)
/** The app as it starts in Basic: its own list registered there, with nothing left of the two from AI factory. */
const startInBasic = () => {
  unregisterCommands(there())
  useUI.setState({ appMode: 'basic' })
  registerAllCommands()
}

let takeBack = () => {}
beforeEach(() => {
  takeBack = registerNoteKind()
  useUI.setState({ appMode: 'factory', dialog: null })
  registerAllCommands()
})
afterEach(() => {
  useUI.setState({ appMode: 'factory', dialog: null })
  takeBack()
})

describe('the commands of extensions', () => {
  it('are two, in File, with no chord, the last of the app\'s list', () => {
    const defs = extendCommands()
    expect(defs.map((def) => [def.id, def.title, def.group, def.keys])).toEqual([
      ['extend.manage', 'Extensions', 'File', undefined],
      ['extend.addFile', 'Add an extension from a file', 'File', undefined],
    ])
    expect(allCommands().slice(-2).map((command) => command.id)).toEqual(['extend.manage', 'extend.addFile'])
  })

  it('are found by a kind\'s word only while that kind is registered: the palette offers no kind this app cannot read', () => {
    const found = (typed: string) => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' && row.command.id.startsWith('extend.') ? [row.command.id] : []))
    expect(extendCommands().map((def) => def.keywords)).toEqual(['add-on plug-in customise extend note', 'add-on plug-in customise extend note'])
    expect(found('note')).toEqual(['extend.manage', 'extend.addFile'])
    expect(found('icons')).toEqual([])
    const back = registerKind({ ...noteRow, id: 'icons' }, noteWork)
    registerAllCommands()
    expect(found('icons')).toEqual(['extend.manage', 'extend.addFile'])
    back()
  })

  it('are found in the palette by what a person would type', () => {
    for (const typed of ['extensions', 'add-on', 'plug-in', 'customise', 'extension from a file']) {
      const ids = paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
      expect(ids.some((id) => id.startsWith('extend.')), typed).toBe(true)
    }
  })

  it('open File, Extensions; the second asks for the file picker at once', () => {
    expect(runCommand('extend.manage')).toBe(true)
    expect(useUI.getState().dialog).toBe('extensions')
    expect(useExtendUi.getState().pick).toBe(false)
    useUI.getState().openDialog(null)
    expect(runCommand('extend.addFile')).toBe(true)
    expect(useUI.getState().dialog).toBe('extensions')
    expect(useExtendUi.getState().pick).toBe(true)
  })

  it('are there in Basic as in AI factory, and open File, Extensions there: of the commands that leave with AI factory these two are none', () => {
    const inFactory = allCommands().length
    startInBasic()
    expect([extendCommands().map((def) => def.id), there()]).toEqual([['extend.manage', 'extend.addFile'], ['extend.manage', 'extend.addFile']])
    // Twenty leave with AI factory: "Add what goes with this shape…" (src/ui/suggest), "Put in…" (src/ui/putIn), the sixteen of
    // the phases (src/ui/phases): the twelve, and the four of their window; and "Talk to the agent" and "How the app hears…" (src/ui/voice).
    expect(allCommands().length).toBe(inFactory - 20)
    expect(runCommand('extend.manage')).toBe(true)
    expect(useUI.getState().dialog).toBe('extensions')
  })

  it('are the last two of the app’s own list in Basic too, and the commands that come with AI factory stand after them', () => {
    startInBasic()
    expect(allCommands().slice(-2).map((command) => command.id)).toEqual(['extend.manage', 'extend.addFile'])
    useUI.setState({ appMode: 'factory' })
    // After them come the commands that come with AI factory: the one of src/ui/suggest and the one of src/ui/putIn.
    // And after those the sixteen of the phases (src/ui/phases), the four of their window last.
    const phases = ['phase.start', 'phase.next', 'phase.back', 'phase.everything', 'phase.add', 'phase.comesIn', 'phase.leaves', 'phase.always', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove', 'phase.window', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome']
    // Between them and those, "Talk to the agent" and "How the app hears…" (src/ui/voice), which come with AI factory too.
    expect(allCommands().slice(-22).map((command) => command.id)).toEqual(['extend.manage', 'extend.addFile', 'voice.listen', 'voice.hearing', 'suggest.open', 'shape.putIn', ...phases])
  })

  it('File names the row once, as a row that waits for its command', () => {
    const file = MENUS.find((menu) => menu.id === 'file')!
    const rows = file.entries.filter((entry) => 'id' in entry && typeof entry.id === 'string' && entry.id.startsWith('extend.'))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 'extend.manage', optional: true })
  })
})
