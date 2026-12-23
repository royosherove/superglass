// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { pageMarkNames } from '../../api/wire.mjs'
import { isEnabled } from '../../commands/registry'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { factoryFolderCommands, FILE_OPEN_FACTORY_FOLDER } from './factoryFolderCommands'

const [command] = factoryFolderCommands()

afterEach(() => {
  document.head.replaceChildren()
  useRemote.setState({ connected: false })
  useUI.getState().openDialog(null)
})

describe('the command "Open a factory folder (Open Factory Spec)…"', () => {
  it('is one command of File with the three dots and no chord, kept out of the list of commands for now', () => {
    expect(factoryFolderCommands()).toHaveLength(1)
    expect({ id: command.id, title: command.title, group: command.group, keys: command.keys, hidden: command.hidden }).toEqual({ id: FILE_OPEN_FACTORY_FOLDER, title: 'Open a factory folder (Open Factory Spec)…', group: 'File', keys: undefined, hidden: true })
  })

  it('cannot run on a page with no server of the app behind it', () => {
    expect(isEnabled(command)).toBe(false)
  })

  it('can run where the page reached a server', () => {
    useRemote.setState({ connected: true })
    expect(isEnabled(command)).toBe(true)
  })

  it('can run where a server handed the page out and marked it', () => {
    const mark = document.head.appendChild(document.createElement('meta'))
    mark.name = pageMarkNames('server')[0]
    expect(isEnabled(command)).toBe(true)
  })

  it('opens the window', async () => {
    await command.run()
    expect(useUI.getState().dialog).toBe('factoryFolders')
  })
})
