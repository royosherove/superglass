// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentApi } from '../../../remote/agent'
import type { AgentChatHead, AgentChatList, AgentChatRecord, AgentHarness } from '../../../remote/agent'
import { useKeeping } from '../../../persistence/status'
import { useRemote } from '../../../remote/status'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { leaveAgentChat } from '../actions'
import { agent } from '../agent'
import { Conversation } from '../Conversation'
import { keptHead, keptRecord } from '../testing/fakeAgent'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../testing/panelDom'
import ChatHistoryBody from './ChatHistoryBody'

/**
 * The dialog "Chat history" as the app draws it, on the app's own chat with the server's answers stood in for:
 * the list and the chat in hand, the keys (also those pressed before the rows are there), the question before a
 * delete, the reason under a greyed "Go on with this chat", the one press that opens another diagram's chat on
 * this stage, and a kept chat whose words look like markup.
 */

/** The workspace as the page asks it: the diagrams it lists (null: no list), and whether one that is asked for takes the stage. */
const workspace = vi.hoisted(() => ({ diagrams: null as ReadonlyMap<string, string> | null, opens: true, opened: [] as string[] }))

vi.mock('./diagrams', () => ({ workspaceDiagrams: async () => workspace.diagrams }))
vi.mock('../../../remote/openDiagram', () => ({
  openDiagramOfWorkspace: async (id: string) => {
    workspace.opened.push(id)
    if (workspace.opens) useRemote.setState({ documentId: id })
    return workspace.opens
  },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
/** Words that would be a picture and a link if anything drew them as markup. */
const PICTURE = '<img src=x onerror=alert(1)>'
const LINK = '[x](javascript:alert(1))'

let host: HTMLDivElement
let root: Root
let kept: AgentChatList
let records: Map<string, AgentChatRecord>
/** When set, the server takes this long over the list. */
let listing: Promise<void> | null

const settle = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

const list = () => document.querySelector<HTMLElement>('.chats__list')!
const rows = () => [...document.querySelectorAll<HTMLElement>('.k-dialog [role="option"]')]
const inHand = () => rows().find((row) => row.getAttribute('aria-selected') === 'true')?.getAttribute('data-chat') ?? null
const read = () => document.querySelector<HTMLElement>('[data-chats-read]')?.textContent ?? ''
const button = (mark: string) => document.querySelector<HTMLButtonElement>(`[data-chats-${mark}]`)
const key = (name: string, on: Element = list()): void => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

function lay(chats: AgentChatHead[], problem: string | null = null): void {
  kept = { chats, most: 200, folder: '/work/.chats', problem }
  records = new Map(chats.map((chat) => [chat.chatId, keptRecord(chat.chatId, { diagram: chat.diagram, turns: [{ ...keptRecord(chat.chatId).turns[0], message: chat.first }] })]))
}

async function show(): Promise<void> {
  act(() => useUI.getState().openDialog('chats'))
  act(() => root.render(<ChatHistoryBody />))
  await settle()
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  listing = null
  Object.assign(workspace, { diagrams: new Map([['checkout', 'Checkout'], ['billing', 'Billing']]), opens: true, opened: [] })
  lay([keptHead('c2'), keptHead('b1', { diagram: 'billing', diagramName: 'Billing' }), keptHead('c1')])
  vi.spyOn(agentApi, 'chats').mockImplementation(async () => {
    if (listing) await listing
    return kept
  })
  vi.spyOn(agentApi, 'chat').mockImplementation(async (chatId) => records.get(chatId) ?? null)
  vi.spyOn(agentApi, 'forgetChat').mockImplementation(async (chatId) => {
    kept = { ...kept, chats: kept.chats.filter((chat) => chat.chatId !== chatId) }
  })
  vi.spyOn(agentApi, 'forgetChats').mockImplementation(async () => {
    const went = kept.chats.length
    kept = { ...kept, chats: [] }
    return went
  })
  vi.spyOn(agentApi, 'events').mockReturnValue(() => {})
  useRemote.setState({ documentId: 'checkout' })
  useKeeping.setState({ browserCopy: 'kept' })
  useUI.setState({ sidePanel: 'design', showUI: true, toasts: [], dialog: null })
  agent.store.setState({ service: 'ready', keepsChats: true, harnesses: [CLAUDE], defaultHarness: 'claude', harnessChoice: null, chats: {}, restoring: {}, drafts: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  // Going on with a chat has the app look for the message box for some seconds, and this page has none: left
  // looking, a try would come when the page is gone.
  leaveAgentChat()
  takeOutOfPage({ host, root })
  useRemote.setState({ documentId: null })
  vi.restoreAllMocks()
})

describe('the dialog "Chat history"', () => {
  it('says where the chats are kept, lists this diagram’s first with the other diagrams’ closed, and reads the first', async () => {
    await show()
    expect(document.querySelector('.k-dialog__title')?.textContent).toBe('Chat history')
    expect(document.querySelector('.chats__where')?.textContent).toBe('Your chats with the agent in this workspace: the last 200. They are kept in /work/.chats, and git does not take them. Where that folder is synced or shared, the chats go with it.')
    expect([...document.querySelectorAll('.chats__group')].map((group) => group.textContent)).toEqual(['This diagram'])
    expect(rows().map((row) => row.querySelector('.chats__first')?.textContent ?? row.textContent)).toEqual(['About c2', 'About c1', 'Other diagrams (1)'])
    expect(rows()[2].getAttribute('aria-label')).toBe('Other diagrams (1), closed. Enter opens it.')
    expect(inHand()).toBe('c2')
    expect(read()).toBe('You: About c2It is a checkout.')
    // The keyboard is on the list from the first drawing.
    expect(document.activeElement).toBe(list())
    expect(list().getAttribute('role')).toBe('listbox')
  })

  it('walks the list by keys, the chat in hand following, and opens the other diagrams’ chats with → on their row', async () => {
    await show()
    key('ArrowDown')
    await settle()
    expect([inHand(), read()]).toEqual(['c1', 'You: About c1It is a checkout.'])
    key('End')
    key('ArrowRight')
    await settle()
    expect(rows().map((row) => row.getAttribute('data-chat') ?? row.getAttribute('data-chats-others'))).toEqual(['c2', 'c1', 'open', 'b1'])
    key('ArrowDown')
    await settle()
    expect(inHand()).toBe('b1')
    // A chat of another diagram names its diagram in front.
    expect(rows()[3].querySelector('.chats__facts')?.textContent).toMatch(/^Billing · /)
    key('Home')
    expect(inHand()).toBe('c2')
  })

  it('goes on with the chat in hand at Enter: the dialog closes, the Agent tab shows, and the chat says what the agent will know', async () => {
    await show()
    key('ArrowDown')
    await settle()
    key('Enter')
    await settle()
    expect(useUI.getState().dialog).toBeNull()
    expect(useUI.getState().sidePanel).toBe('agent')
    expect(agent.currentChat()?.chatId).toBe('c1')
    expect(agent.currentChat()?.said?.map((line) => line.text)).toEqual(['You are back in this chat. Claude Code is told the last part of it again, shortened, and sees the diagram as it is now.'])
  })

  it('plays ↓ and Enter that were pressed while the list was on its way', async () => {
    let answer = (): void => {}
    listing = new Promise<void>((resolve) => (answer = resolve))
    await show()
    expect(list().textContent).toBe('Looking for your chats')
    key('ArrowDown')
    key('Enter')
    expect(agent.currentChat()).toBeNull()
    answer()
    await settle()
    expect(agent.currentChat()?.chatId).toBe('c1')
    expect(useUI.getState().dialog).toBeNull()
  })

  it('greys "Go on with this chat" for the chat that is open, with the reason under it and no press that opens a diagram', async () => {
    await agent.takeUp('c2')
    await show()
    expect(rows()[0].querySelector('.chats__facts')?.textContent).toContain('open now')
    expect(button('go-on')?.disabled).toBe(true)
    expect(document.querySelector('[data-chats-why]')?.textContent).toBe('This is the chat you have open.')
    expect(button('open-diagram')).toBeNull()
    key('Enter')
    await settle()
    expect(useUI.getState().dialog).toBe('chats')
  })

  /** The dialog with the keyboard on "b1", the chat about "Billing", while "Checkout" is on the stage. */
  async function showBilling(): Promise<void> {
    await show()
    key('End')
    key('Enter')
    key('ArrowDown')
    await settle()
    expect(inHand()).toBe('b1')
  }

  it('has one press for a chat of another diagram, "Open “Billing” and go on with this chat": that diagram takes the stage, the dialog closes and the chat is the one on it', async () => {
    await showBilling()
    expect(button('go-on')?.disabled).toBe(true)
    expect(document.querySelector('[data-chats-why]')?.textContent).toBe('This chat is about “Billing”.')
    expect(button('open-diagram')?.textContent).toBe('Open “Billing” and go on with this chat')
    // Nothing in the dialog opens a second tab any more.
    expect(document.querySelector('.k-dialog a')).toBeNull()
    act(() => button('open-diagram')?.click())
    await settle()
    expect([workspace.opened, useRemote.getState().documentId]).toEqual([['billing'], 'billing'])
    expect([useUI.getState().dialog, useUI.getState().sidePanel, agent.currentChat()?.chatId]).toEqual([null, 'agent', 'b1'])
    expect(agent.currentChat()?.said?.map((line) => line.text)).toEqual(['You are back in this chat. Claude Code is told the last part of it again, shortened, and sees the diagram as it is now.'])
  })

  it('says under the chat in hand that its diagram could not be opened, and leaves the dialog and the stage as they were', async () => {
    workspace.opens = false
    await showBilling()
    act(() => button('open-diagram')?.click())
    await settle()
    expect(document.querySelector('.chats__main > .k-status')?.textContent).toBe('“Billing” could not be opened from the workspace. This chat can be read and copied.')
    expect([useUI.getState().dialog, useRemote.getState().documentId, inHand()]).toEqual(['chats', 'checkout', 'b1'])
  })

  it('says that a chat’s diagram is no longer in the workspace, and offers no press that would open nothing', async () => {
    workspace.diagrams = new Map([['checkout', 'Checkout']])
    await showBilling()
    expect(document.querySelector('[data-chats-why]')?.textContent).toBe('This chat is about “Billing”, which is no longer in the workspace. It can be read, copied and deleted.')
    expect([button('go-on')?.disabled, button('open-diagram'), button('copy')?.disabled, button('delete') !== null]).toEqual([true, null, false, true])
    key('Enter')
    await settle()
    expect([workspace.opened, useUI.getState().dialog]).toEqual([[], 'chats'])
  })

  it('puts a chat about an earlier diagram of this name among the other diagrams’ chats, by the own id of the diagram on the stage, and says why it is not gone on with', async () => {
    const onStage = useDoc.getState().doc.id
    lay([keptHead('c2', { document: onStage }), keptHead('c1', { document: `${onStage}-deleted`, diagramName: 'Checkout as it was' })])
    await show()
    expect(rows().map((row) => row.getAttribute('data-chat') ?? row.getAttribute('data-chats-others'))).toEqual(['c2', 'closed'])
    key('End')
    key('Enter')
    key('ArrowDown')
    await settle()
    expect(inHand()).toBe('c1')
    expect(document.querySelector('[data-chats-why]')?.textContent).toBe('This chat is about an earlier diagram called “Checkout as it was”: the one in the workspace now took its place. It can be read, copied and deleted.')
    expect([button('go-on')?.disabled, button('open-diagram')]).toEqual([true, null])
  })

  it('names a chat’s diagram in its row as the workspace names it now', async () => {
    workspace.diagrams = new Map([['checkout', 'Checkout'], ['billing', 'Invoices']])
    await showBilling()
    expect(rows()[3].querySelector('.chats__facts')?.textContent).toMatch(/^Invoices · /)
    expect(button('open-diagram')?.textContent).toBe('Open “Invoices” and go on with this chat')
  })

  it('asks before a delete in the buttons’ place, the keyboard on "Keep it"; Esc and "Keep it" delete nothing', async () => {
    await show()
    key('Delete')
    expect(document.querySelector('.chats__asks')?.textContent).toBe('This chat will be gone for good.')
    expect(document.activeElement).toBe(button('keep-it'))
    expect(button('go-on')).toBeNull()
    // Esc takes the question away and leaves the dialog open, the keyboard on the list again.
    key('Escape', button('keep-it')!)
    expect([document.querySelector('.chats__asks'), useUI.getState().dialog, document.activeElement === list()]).toEqual([null, 'chats', true])
    act(() => button('delete')?.click())
    act(() => button('keep-it')?.click())
    expect([document.querySelector('.chats__asks'), document.activeElement === list()]).toEqual([null, true])
    expect(agentApi.forgetChat).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(3)
  })

  it('deletes the chat at "Delete it": the row goes, the list is asked for anew, the keyboard is on the row that took its place', async () => {
    await show()
    act(() => button('delete')?.click())
    act(() => button('delete-it')?.click())
    await settle()
    expect(agentApi.forgetChat).toHaveBeenCalledWith('c2')
    expect(agentApi.chats).toHaveBeenCalledTimes(2)
    expect(rows().map((row) => row.getAttribute('data-chat') ?? 'others')).toEqual(['c1', 'others'])
    expect([inHand(), document.activeElement === list()]).toEqual(['c1', true])
  })

  it('says under the chat in hand that it could not be deleted where the server still has it, and leaves the row', async () => {
    await show()
    vi.mocked(agentApi.forgetChat).mockImplementation(async () => {})
    act(() => button('delete')?.click())
    act(() => button('delete-it')?.click())
    await settle()
    expect(document.querySelector('.chats__main > .k-status')?.textContent).toBe('This chat could not be deleted. It is still kept.')
    expect([rows().length, inHand(), button('delete') !== null]).toEqual([3, 'c2', true])
  })

  it('says in the dialog that the conversation was copied: no message of the app stands over the dialog', async () => {
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void copied.push(text) }, configurable: true })
    await show()
    act(() => button('copy')?.click())
    await settle()
    Reflect.deleteProperty(navigator, 'clipboard')
    expect(copied.join()).toContain('About c2')
    expect(document.querySelector('.chats__main > .k-status')?.textContent).toBe('Copied the conversation.')
    expect(useUI.getState().toasts).toEqual([])
    // It was said of the chat in hand: another row takes it away.
    key('ArrowDown')
    expect(document.querySelector('.chats__main > .k-status')).toBeNull()
  })

  it('asks before every chat is deleted, in the foot’s place, the keyboard on "Keep them"; Esc deletes nothing; "Delete all 3" leaves no row', async () => {
    await show()
    act(() => button('delete-all')?.click())
    expect(document.querySelector('.k-dialog__foot .chats__asks')?.textContent).toBe('Delete all 3 chats of this workspace for good? An agent that is working is stopped.')
    expect([button('delete-it')?.textContent, button('keep-it')?.textContent, document.activeElement === button('keep-it')]).toEqual(['Delete all 3', 'Keep them', true])
    key('Escape', button('keep-it')!)
    expect([document.querySelector('.chats__asks'), useUI.getState().dialog, document.activeElement === list()]).toEqual([null, 'chats', true])
    expect(agentApi.forgetChats).not.toHaveBeenCalled()

    act(() => button('delete-all')?.click())
    act(() => button('delete-it')?.click())
    await settle()
    expect(agentApi.forgetChats).toHaveBeenCalledTimes(1)
    expect(list().textContent).toBe('No earlier chats yet. A chat is kept from the first message the agent took.')
    expect([rows(), button('delete-all')]).toEqual([[], null])
    // What a delete does not reach is still said.
    expect(document.querySelector('.chats__reach')?.textContent).toBe('A delete removes what Superglass kept. Your agent may keep a record of its own: Claude Code does.')
  })

  it('says that the agent working in a chat is stopped by its delete', async () => {
    lay([keptHead('c2', { running: true })])
    await show()
    key('Delete')
    expect(document.querySelector('.chats__asks')?.textContent).toBe('This chat will be gone for good, and the agent working in it is stopped.')
  })

  it('says above the rows that chats are not being kept, in the server’s sentence', async () => {
    lay([keptHead('c2')], 'The folder “.chats” of the workspace could not be written: permission denied.')
    await show()
    expect(document.querySelector('.chats__side .k-status')?.textContent).toBe('Chats are not being kept right now. The folder “.chats” of the workspace could not be written: permission denied. They stay until the server stops.')
    expect(rows()).toHaveLength(1)
  })

  it('says "No earlier chats about this diagram yet." under "This diagram" where only other diagrams have chats', async () => {
    lay([keptHead('b1', { diagram: 'billing', diagramName: 'Billing' })])
    await show()
    expect(document.querySelector('[role="group"] .chats__none')?.textContent).toBe('No earlier chats about this diagram yet.')
    expect(inHand()).toBeNull()
    expect(rows().map((row) => row.textContent)).toEqual(['Other diagrams (1)'])
  })

  it('keeps every chat folded under the other diagrams where the diagram on the stage is not in the workspace: no chat’s first words show before a press', async () => {
    useRemote.setState({ documentId: null })
    await show()
    expect(document.querySelector('.chats__group')).toBeNull()
    expect(document.querySelector('[data-chats-only-in-browser]')?.textContent).toBe('This diagram lives only in this browser: these are the chats about the workspace’s diagrams.')
    expect(rows().map((row) => row.getAttribute('data-chat') ?? row.getAttribute('data-chats-others'))).toEqual(['closed'])
    expect(document.querySelector('.k-dialog')?.textContent).not.toContain('About c')
    expect(read()).toBe('')

    // The fold opens by a press, as with a workspace diagram on the stage; a chat there has the one press to its diagram.
    act(() => rows()[0].click())
    expect(rows().map((row) => row.getAttribute('data-chat') ?? row.getAttribute('data-chats-others'))).toEqual(['open', 'c2', 'b1', 'c1'])
    key('ArrowDown')
    await settle()
    expect(button('go-on')?.disabled).toBe(true)
    expect(document.querySelector('[data-chats-why]')?.textContent).toBe('This chat is about “Checkout”.')
    expect(button('open-diagram')?.textContent).toBe('Open “Checkout” and go on with this chat')
  })

  it('has no row in a tutorial’s practice tab: it says why and asks the server for no list', async () => {
    useRemote.setState({ documentId: null })
    useKeeping.setState({ browserCopy: 'practice' })
    await show()
    expect(list().textContent).toBe("A tutorial's chat is not kept. Your own chats are in History when a diagram of yours is open.")
    expect(rows()).toEqual([])
    expect(agentApi.chats).not.toHaveBeenCalled()
    expect(list().getAttribute('role')).toBeNull()
  })

  it('says above the chat that is read that its beginning is no longer kept, where the first turn the server gives is not the chat’s first', async () => {
    records.set('c2', keptRecord('c2', { turns: [{ ...keptRecord('c2').turns[0], turn: '3', message: 'The third question' }] }))
    await show()
    expect(document.querySelector('[data-chats-beginning]')?.textContent).toBe('The beginning of this chat is no longer kept: its first 2 questions made room for the later ones.')
    expect(read()).toBe('The beginning of this chat is no longer kept: its first 2 questions made room for the later ones.You: The third questionIt is a checkout.')
    // A chat that is whole says nothing of it.
    key('ArrowDown')
    await settle()
    expect(document.querySelector('[data-chats-beginning]')).toBeNull()
  })

  it('draws every letter of a kept chat as text: in the row, in its tooltip, in the box to read and in the conversation after going on', async () => {
    lay([keptHead('c9', { first: PICTURE })])
    records.set('c9', keptRecord('c9', { turns: [{ turn: '1', message: PICTURE, parts: [{ type: 'activity', line: PICTURE, kind: 'tool' }, { type: 'text', text: LINK }], error: null, done: true, ok: true, stopped: false }] }))
    await show()
    const row = rows()[0]
    expect(row.querySelector('.chats__first')?.textContent).toBe(PICTURE)
    expect(row.getAttribute('title')).toContain(PICTURE)
    expect(read()).toBe(`You: ${PICTURE}${PICTURE}${LINK}`)
    expect(document.querySelectorAll('.k-dialog img, .k-dialog a')).toHaveLength(0)

    key('Enter')
    await settle()
    const chat = agent.currentChat()!
    expect(chat.chatId).toBe('c9')
    act(() => root.render(<Conversation chat={chat} />))
    expect(host.querySelector('.agent__said-text')?.textContent).toBe(PICTURE)
    expect(host.querySelector('.agent__answer')?.textContent).toContain(LINK)
    expect(host.querySelectorAll('img, a')).toHaveLength(0)
  })
})
