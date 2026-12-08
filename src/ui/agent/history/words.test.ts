import { describe, expect, it } from 'vitest'
import { appSaid, beginTurn, emptyChat, turnAccepted, turnRefused } from '../chat'
import type { Chat } from '../chat'
import { backInChat, beginningNotKept, deleteAsks, historyGreyed, KEEPS_NONE, newChatDoes, newChatSays, NONE_IN_PRACTICE, notBeingKept, notOpened, ofAnother, ofOneGone, openAndGoOn, othersRowSays, retoldAfterReload, rowFacts, whatIsLeft, whereKept } from './words'

/** A chat of one message; `taken`: the server took it, and gave the turn its name. */
function oneMessage(taken: boolean): Chat {
  const sent = beginTurn(emptyChat('c1', 'checkout'), 'Explain this diagram', 0)
  const { key } = sent.turns[0]
  return taken ? turnAccepted(sent, key, '1') : turnRefused(sent, key, 'The message is too long.')
}

const leaving = { remembered: false, ofDiagram: true, keeps: true as boolean | null }

describe('what "New chat" leaves behind', () => {
  it('is nothing for an empty chat, and for a page that holds no chat and remembers none', () => {
    expect(whatIsLeft({ ...leaving, chat: emptyChat('c1', 'checkout') })).toBe('nothing')
    expect(whatIsLeft({ ...leaving, chat: undefined })).toBe('nothing')
  })

  it('is a kept chat once the server took a turn of a chat about a diagram, on a server that keeps chats', () => {
    expect(whatIsLeft({ ...leaving, chat: oneMessage(true) })).toBe('kept')
    // The page has not brought the chat back yet, and the tab remembers it: the server took a turn of it.
    expect(whatIsLeft({ ...leaving, chat: undefined, remembered: true })).toBe('kept')
  })

  it('is a kept chat while its first message is still on its way: the server takes it before the chat is ended there', () => {
    expect(whatIsLeft({ ...leaving, chat: beginTurn(emptyChat('c1', 'checkout'), 'Explain this diagram', 0) })).toBe('kept')
  })

  it('is gone where the server refused that message after the chat was left', () => {
    expect(whatIsLeft({ ...leaving, chat: beginTurn(emptyChat('c1', 'checkout'), 'Explain this diagram', 0), refused: true })).toBe('gone')
  })

  it('is gone where nothing keeps it: a refused message, a line of the app’s own, a server that keeps none, a tutorial’s chat', () => {
    expect(whatIsLeft({ ...leaving, chat: oneMessage(false) })).toBe('gone')
    expect(whatIsLeft({ ...leaving, chat: appSaid(emptyChat('c1', 'checkout'), 'Task 2 of 9.') })).toBe('gone')
    expect(whatIsLeft({ ...leaving, chat: oneMessage(true), keeps: false })).toBe('gone')
    expect(whatIsLeft({ ...leaving, chat: oneMessage(true), ofDiagram: false })).toBe('gone')
  })

  it('is not said on a page that has not looked for its server: it does not know whether chats are kept', () => {
    expect(whatIsLeft({ ...leaving, chat: oneMessage(true), keeps: null })).toBe('nothing')
    expect(whatIsLeft({ ...leaving, chat: undefined, remembered: true, keeps: null })).toBe('nothing')
  })
})

describe('what the app says of a new chat', () => {
  it('says what became of the last one', () => {
    expect(newChatSays('nothing', false, false)).toBe('New chat.')
    expect(newChatSays('kept', false, false)).toBe('New chat. The last one is in History.')
    expect(newChatSays('gone', false, false)).toBe('New chat. The last one was not kept.')
  })

  it('says that an agent was stopped, and that what it changed stays: not in a tutorial’s chat, where an agent changes nothing', () => {
    expect(newChatSays('kept', true, false)).toBe('Stopped the agent and started a new chat. The last chat is in History. What the agent had changed stays, and undo takes it back.')
    expect(newChatSays('gone', true, false)).toBe('Stopped the agent and started a new chat. The last chat was not kept. What the agent had changed stays, and undo takes it back.')
    expect(newChatSays('gone', true, true)).toBe('Stopped the agent and started a new chat. The last chat was not kept.')
  })

  it('says before the press what the press will do', () => {
    expect(newChatDoes('kept')).toBe('Clear this chat and start a new one. This chat is kept: History brings it back.')
    expect(newChatDoes('gone')).toBe('Clear this chat and start a new one. This chat is not kept.')
    expect(newChatDoes('nothing')).toBe('Clear this chat and start a new one.')
  })
})

describe('the words of the history', () => {
  it('says why "History" is greyed: a practice tab first, then a server that keeps none', () => {
    expect(historyGreyed(false, true)).toBeNull()
    expect(historyGreyed(false, false)).toBe(KEEPS_NONE)
    expect(historyGreyed(true, true)).toBe(NONE_IN_PRACTICE)
    expect(historyGreyed(true, false)).toBe(NONE_IN_PRACTICE)
  })

  it('says where the chats are kept with the folder whole, and what the server says when it cannot keep them', () => {
    expect(whereKept(200, '/home/me/work space/.chats')).toBe('Your chats with the agent in this workspace: the last 200. They are kept in /home/me/work space/.chats, and git does not take them. Where that folder is synced or shared, the chats go with it.')
    expect(whereKept(200, '')).toContain('They are kept in the workspace’s folder “.chats”, and git does not take them.')
    expect(notBeingKept('The folder “.chats” of the workspace could not be written: EACCES.')).toBe('Chats are not being kept right now. The folder “.chats” of the workspace could not be written: EACCES. They stay until the server stops.')
  })

  it('counts the questions of a row, and names the diagram first for a chat of another diagram', () => {
    expect(rowFacts('just now', 1, 'Claude Code', null)).toBe('just now · 1 question · Claude Code')
    expect(rowFacts('24 Nov', 3, 'Claude Code', 'Checkout')).toBe('Checkout · 24 Nov · 3 questions · Claude Code')
    // A stamp that is no time, an agent with no name: the row says what it knows.
    expect(rowFacts('', 0, '', null)).toBe('0 questions')
  })

  it('says of the row of the other diagrams whether it is open and what Enter does', () => {
    expect(othersRowSays(2, false)).toBe('Other diagrams (2), closed. Enter opens it.')
    expect(othersRowSays(1, true)).toBe('Other diagrams (1), open. Enter closes it.')
  })

  it('says what a delete takes, and why a chat cannot be gone on with from here', () => {
    expect(deleteAsks(false)).toBe('This chat will be gone for good.')
    expect(deleteAsks(true)).toBe('This chat will be gone for good, and the agent working in it is stopped.')
    expect(ofAnother('Checkout')).toBe('This chat is about “Checkout”.')
    expect(ofOneGone('Checkout')).toBe('This chat is about “Checkout”, which is no longer in the workspace. It can be read, copied and deleted.')
  })

  it('says above a chat that is read how many questions of its beginning are no longer kept', () => {
    expect(beginningNotKept(1)).toBe('The beginning of this chat is no longer kept: its first question made room for the later ones.')
    expect(beginningNotKept(3)).toBe('The beginning of this chat is no longer kept: its first 3 questions made room for the later ones.')
  })

  it('says what the one press for a chat of another diagram does, and that its diagram could not be opened', () => {
    expect(openAndGoOn('Checkout')).toBe('Open “Checkout” and go on with this chat')
    expect(notOpened('Checkout')).toBe('“Checkout” could not be opened from the workspace. This chat can be read and copied.')
  })

  it('says what the agent will know of a chat a person is back in', () => {
    expect(backInChat('Claude Code', true)).toBe('You are back in this chat. Claude Code remembers it.')
    expect(backInChat('Codex CLI', false)).toBe('You are back in this chat. Codex CLI is told the last part of it again, shortened, and sees the diagram as it is now.')
    expect(retoldAfterReload('Claude Code')).toBe('Claude Code is told the last part of this chat again, shortened, and sees the diagram as it is now.')
  })
})
