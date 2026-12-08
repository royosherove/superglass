import { afterEach, describe, expect, it } from 'vitest'
import { agentCommands } from '../../../commands/defs/agent'
import { useUI } from '../../../store/uiStore'
import { MENUS } from '../../chrome/menuSpec'
import { openChatHistory } from './open'
import { CHAT_HISTORY_ROW } from './words'

/**
 * The doors to the chat history that are not in the chat: the command and the row of the Agent menu. And the
 * command of the new chat, which is never greyed and says that it clears.
 */

const command = (id: string) => agentCommands().find((candidate) => candidate.id === id)!
/** Every word a command is found by: its title, its second line and its keywords. */
const wordsOf = (id: string): string[] => {
  const { title, keywords, meta } = command(id)
  return `${title} ${keywords ?? ''} ${typeof meta?.hint === 'string' ? meta.hint : ''}`.toLowerCase().split(/[^a-z]+/)
}

afterEach(() => useUI.getState().openDialog(null))

describe('the doors to the chat history', () => {
  it('all open the dialog, and ask nothing of the chat', () => {
    openChatHistory()
    expect(useUI.getState().dialog).toBe('chats')
  })

  it('"Show the chat history…" is never greyed, has no key and goes by no other name: it runs the door', () => {
    const history = command('agent.history')
    expect([history.title, history.group, history.keys, history.enabled, history.meta?.names]).toEqual(['Show the chat history…', 'Agent', undefined, undefined, undefined])
    expect(history.run).toBe(openChatHistory)
    expect(history.meta?.hint).toBe('Your earlier chats with the agent: read one, continue it, delete it')
  })

  it('stands after "Start a new chat with the agent", which is never greyed either and says that it clears the chat', () => {
    const ids = agentCommands().map((candidate) => candidate.id)
    expect(ids.indexOf('agent.history')).toBe(ids.indexOf('agent.newChat') + 1)
    const newChat = command('agent.newChat')
    expect([newChat.title, newChat.enabled, newChat.meta?.hint]).toEqual(['Start a new chat with the agent', undefined, 'Clears the chat: the agent starts without what was said'])
  })

  it('holds the word "go" in neither command: what follows "go to" in the list of commands is a shape’s name unless a command holds it', () => {
    expect(wordsOf('agent.history')).not.toContain('go')
    expect(wordsOf('agent.newChat')).not.toContain('go')
  })

  it('the Agent menu’s row says what the chat menu’s row says, after "Start a new chat"', () => {
    const rows = MENUS.find((menu) => menu.id === 'agent')!.entries.flatMap((entry) => (entry.type === 'command' ? [[entry.id, entry.label]] : []))
    expect(rows.slice(0, 3)).toEqual([
      ['agent.chat', 'Chat with an agent'],
      ['agent.newChat', 'Start a new chat'],
      ['agent.history', CHAT_HISTORY_ROW],
    ])
  })
})
