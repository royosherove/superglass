import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import type { FolderDialogAnswer } from '../../remote/agent'
import { folderFromDialog, sayDialogIsOpen } from './folderDialog'

/** An asking with stand-ins for the server, the open diagram, the app's voice and the way to the field. */
function asking(answer: FolderDialogAnswer | Error) {
  const said: string[] = []
  const open = { diagram: 'checkout' as string | null }
  let wentToField = 0
  const parts = {
    ask: async (): Promise<FolderDialogAnswer> => {
      await Promise.resolve()
      if (answer instanceof Error) throw answer
      return answer
    },
    diagramId: () => open.diagram,
    say: (words: string) => void said.push(words),
    goToField: () => void (wentToField += 1),
  }
  return { parts, said, open, wentToField: () => wentToField }
}

describe('what comes of asking for the computer\'s folder dialog', () => {
  it('the folder that was chosen, and the app says nothing', async () => {
    const { parts, said, wentToField } = asking({ dialog: 'chosen', folder: '/Users/you/code/shop' })
    expect(await folderFromDialog(parts)).toBe('/Users/you/code/shop')
    expect(said).toEqual([])
    expect(wentToField()).toBe(0)
  })

  it('nothing where the dialog was closed: the app says nothing and the keyboard stays where it is', async () => {
    const { parts, said, wentToField } = asking({ dialog: 'closed' })
    expect(await folderFromDialog(parts)).toBeNull()
    expect(said).toEqual([])
    expect(wentToField()).toBe(0)
  })

  it('where this computer has no such dialog the app says so and the keyboard goes to the field', async () => {
    const { parts, said, wentToField } = asking({ dialog: 'none' })
    expect(await folderFromDialog(parts)).toBeNull()
    expect(said).toEqual(['This computer has no folder dialog that Superglass can open. Type or paste the folder\'s whole path, or take one chosen before.'])
    expect(wentToField()).toBe(1)
  })

  it('where the server refuses, its own sentence is said and the keyboard goes to the field', async () => {
    const open = 'A folder dialog is open on this computer already. Choose a folder there, or close it, then ask again.'
    const { parts, said, wentToField } = asking(new AgentApiError('busy', open, 409))
    expect(await folderFromDialog(parts)).toBeNull()
    expect(said).toEqual([open])
    expect(wentToField()).toBe(1)
  })

  it('a folder chosen while another diagram was opened is handed to neither, and the app says so', async () => {
    const { parts, said, open, wentToField } = asking({ dialog: 'chosen', folder: '/Users/you/code/shop' })
    const coming = folderFromDialog(parts)
    open.diagram = 'ticket-line'
    expect(await coming).toBeNull()
    expect(said).toEqual(['You chose a folder while another diagram was open, and nothing was set. Choose it again for this diagram.'])
    expect(wentToField()).toBe(0)
  })

  it('a second press while the dialog is open says where the dialog is', () => {
    const said: string[] = []
    sayDialogIsOpen((words) => void said.push(words))
    expect(said).toEqual(['The folder dialog is open on this computer. Look for it among your windows.'])
  })
})
