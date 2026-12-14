import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../../remote/agent'
import type { AgentChatHead, AgentChatList } from '../../../remote/agent'
import { HARNESSES, KEEPING, keptHead, keptRecord, setup } from '../testing/fakeAgent'
import { createHistory } from './historyStore'
import { OTHERS_ROW } from './list'

/**
 * The chat history's state on the fake server: what stands in the list's place in each state (on a chat that
 * has never looked for its server), the list and the row in hand, the keys, also those pressed before the rows
 * are there, going on with a chat, and the delete of one.
 */

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

const list = (chats: AgentChatHead[], problem: string | null = null): AgentChatList => ({ chats, most: 200, folder: '/work/.chats', problem })

/** Two chats about the diagram on the stage and one about another, each with its record, on a server that keeps chats. */
const THREE = [keptHead('c2'), keptHead('b1', { diagram: 'billing', diagramName: 'Billing' }), keptHead('c1')]

/** The workspace's diagrams as the server lists them: the two that THREE is about. */
const WORKSPACE: ReadonlyMap<string, string> = new Map([
  ['checkout', 'Checkout'],
  ['billing', 'Billing'],
])

/** A history on a chat's store that has never looked for its server. `keeps`: what that server's look will say. */
function fresh(chats: AgentChatHead[] | null = THREE, keeps = true) {
  const all = setup()
  if (keeps) all.fake.harnessAnswer = () => KEEPING
  all.fake.kept = chats && list(chats)
  for (const chat of chats ?? []) all.fake.records.set(chat.chatId, keptRecord(chat.chatId, { diagram: chat.diagram, turns: [{ ...keptRecord(chat.chatId).turns[0], message: chat.first }] }))
  // `workspace`: the diagrams the server lists (null: it gives no list). `opens`: whether a diagram that is asked for takes the stage (null: the person went on, and its answer was let go).
  // `lands`: the diagram that has the stage when the opener answers, where it is not the one asked for.
  const where = { practice: false, shown: 0, document: 'd_checkout', workspace: WORKSPACE as ReadonlyMap<string, string> | null, opens: true as boolean | null, lands: null as string | null, opened: [] as string[] }
  const history = createHistory({
    api: all.api,
    agent: all.agent,
    diagramId: () => all.world.diagram,
    documentId: () => where.document,
    diagrams: async () => where.workspace,
    openDiagram: async (id) => {
      where.opened.push(id)
      if (where.opens) all.world.diagram = where.lands ?? id
      return where.opens
    },
    practice: () => where.practice,
    now: all.time.now,
    shown: () => void (where.shown += 1),
  })
  const state = history.store.getState
  return { ...all, history, where, state, said: () => (state().standing.at === 'listed' ? null : state().standing) }
}

describe('what stands in the list’s place', () => {
  it('says that it looks for the server, on a chat that has never looked, then for the chats, then lists them', async () => {
    const { history, fake, said, state, agent } = fresh()
    let answer = (): void => {}
    fake.listing = new Promise<void>((resolve) => (answer = resolve))
    expect(agent.store.getState().service).toBe('unknown')
    const opening = history.open()
    expect(said()).toEqual({ at: 'waiting', says: 'Looking for the local Superglass server' })
    await settle()
    // The dialog had the chat look for itself.
    expect([agent.store.getState().service, fake.probes]).toEqual(['ready', 1])
    expect(said()).toEqual({ at: 'waiting', says: 'Looking for your chats' })
    answer()
    await opening
    expect(said()).toBeNull()
    expect(state().list?.chats.map((chat) => chat.chatId)).toEqual(['c2', 'b1', 'c1'])
  })

  it('says that the server stopped answering where there is none, and asks for no list', async () => {
    const { history, fake, said } = fresh()
    fake.there = false
    await history.open()
    expect(said()).toEqual({ at: 'none', says: 'The local Superglass server stopped answering. Start it again with "npx superglass start" in the folder where Superglass is installed, then try again.' })
    expect(fake.lists).toBe(0)
  })

  it('says that it waits where the page stopped waiting for the server, never that the server stopped, and asks for no list', async () => {
    const { history, fake, said } = fresh()
    fake.silent = true
    await history.open()
    expect(said()).toEqual({ at: 'none', says: 'Waiting for Superglass.' })
    expect(fake.lists).toBe(0)
  })

  it('says that a server keeps no chats: one that does not say that it does, one with no agent chat, one with no list', async () => {
    const KEEPS_NONE = { at: 'none', says: 'This server does not keep chats: it is older than this page. Stop the server and start it again.' }
    const older = fresh(THREE, false)
    await older.history.open()
    expect([older.said(), older.fake.lists]).toEqual([KEEPS_NONE, 0])

    const noChat = fresh()
    noChat.fake.harnessAnswer = () => {
      throw new AgentApiError('unavailable', 'The agent chat is not available on this server yet.', 501)
    }
    await noChat.history.open()
    expect([noChat.said(), noChat.fake.lists]).toEqual([KEEPS_NONE, 0])

    // It says that it keeps chats and has no such address after all.
    const noList = fresh(null)
    await noList.history.open()
    expect([noList.said(), noList.fake.lists]).toEqual([KEEPS_NONE, 1])
  })

  it('says what the server said where its answer about the agents was not understood', async () => {
    const { history, fake, said } = fresh()
    fake.harnessAnswer = () => {
      throw new AgentApiError('refused', 'The server could not read its agents.', 500)
    }
    await history.open()
    expect(said()).toEqual({ at: 'none', says: 'The server could not read its agents.' })
  })

  it('has no history in a tutorial’s practice tab: it says so and asks the server for nothing', async () => {
    const { history, fake, said, where } = fresh()
    where.practice = true
    await history.open()
    expect(said()).toEqual({ at: 'none', says: "A tutorial's chat is not kept. Your own chats are in History when a diagram of yours is open." })
    expect([fake.probes, fake.lists, history.rows()]).toEqual([0, 0, []])
  })

  it('says that there are no earlier chats yet, and from when a chat is kept', async () => {
    const { history, said, state } = fresh([])
    await history.open()
    expect(said()).toEqual({ at: 'none', says: 'No earlier chats yet. A chat is kept from the first message the agent took.' })
    expect([state().inHand, state().reading]).toEqual([null, null])
  })

  it('says that the server stopped answering where the list does not come', async () => {
    const { history, agent, fake, said } = fresh()
    await agent.check()
    fake.down = true
    await history.open()
    expect(said()).toEqual({ at: 'none', says: 'The local Superglass server stopped answering. Start it again with "npx superglass start" in the folder where Superglass is installed, then try again.' })
  })

  it('keeps the server’s sentence where it cannot keep chats now, with the list it still gives', async () => {
    const { history, fake, state } = fresh()
    fake.kept = list(THREE, 'The folder “.chats” of the workspace could not be written: permission denied.')
    await history.open()
    expect(state().standing).toEqual({ at: 'listed' })
    expect(state().list?.problem).toBe('The folder “.chats” of the workspace could not be written: permission denied.')
  })
})

describe('the list and the chat in hand', () => {
  it('opens on this diagram’s first chat, fetched to be read, with the other diagrams’ chats closed', async () => {
    const { history, fake, state } = fresh()
    await history.open()
    await settle()
    expect(history.rows().map((row) => (row.kind === 'chat' ? row.head.chatId : OTHERS_ROW))).toEqual(['c2', 'c1', OTHERS_ROW])
    expect([state().inHand, state().othersOpen]).toEqual(['c2', false])
    expect(state().reading).toMatchObject({ chatId: 'c2', why: null })
    expect(state().reading?.chat?.turns.map((turn) => turn.message)).toEqual(['About c2'])
    // Reading asks the server for the one chat, and for no other.
    expect(fake.asked).toEqual(['c2'])
  })

  it('opens with the other diagrams’ chats closed where no workspace diagram is on the stage too: no chat shows, and none is read, before a press', async () => {
    const { history, world, state, fake } = fresh()
    world.diagram = null
    await history.open()
    await settle()
    expect(history.rows().map((row) => (row.kind === 'chat' ? row.head.chatId : OTHERS_ROW))).toEqual([OTHERS_ROW])
    expect([state().othersOpen, state().inHand, state().reading, fake.asked]).toEqual([false, OTHERS_ROW, null, []])
    history.key('Enter')
    expect(history.rows().map((row) => (row.kind === 'chat' ? row.head.chatId : OTHERS_ROW))).toEqual([OTHERS_ROW, 'c2', 'b1', 'c1'])
  })

  it('names a chat’s diagram as the workspace names it now, and by the name the chat kept where the diagram is gone', async () => {
    const { history, where, state } = fresh()
    where.workspace = new Map([['billing', 'Invoices']])
    await history.open()
    expect(state().list?.chats.map((chat) => [chat.chatId, chat.diagramName])).toEqual([
      ['c2', 'Checkout'],
      ['b1', 'Invoices'],
      ['c1', 'Checkout'],
    ])
  })

  it('lists a chat about an earlier diagram under this one’s name among the others, and goes on with it nowhere', async () => {
    // "c2" was said about a diagram that was deleted; the diagram on the stage was made under its name.
    const { history, where, state, agent } = fresh([keptHead('c2', { document: 'd_deleted', diagramName: 'Checkout as it was' }), keptHead('c1', { document: 'd_checkout' })])
    await history.open()
    expect(history.rows().map((row) => (row.kind === 'chat' ? row.head.chatId : OTHERS_ROW))).toEqual(['c1', OTHERS_ROW])
    history.key('End')
    history.key('Enter')
    history.key('ArrowDown')
    expect([state().inHand, history.chatInHand()?.diagramName]).toEqual(['c2', 'Checkout as it was'])
    await history.goOn()
    expect([where.opened, where.shown, agent.currentChat()?.chatId ?? null]).toEqual([[], 0, null])
  })

  it('asks the server anew at every opening: the page keeps no list', async () => {
    const { history, fake, state } = fresh()
    await history.open()
    fake.kept = list([keptHead('c9')])
    fake.records.set('c9', keptRecord('c9'))
    await history.open()
    expect(fake.lists).toBe(2)
    expect([state().list?.chats.map((chat) => chat.chatId), state().inHand]).toEqual([['c9'], 'c9'])
  })

  it('says why a chat cannot be read: the server lists it and does not give it (deleted meanwhile, or a file too large to read), or does not answer', async () => {
    const gone = fresh()
    gone.fake.records.delete('c2')
    await gone.history.open()
    await settle()
    expect(gone.state().reading).toEqual({ chatId: 'c2', chat: null, why: 'This chat cannot be read: it was deleted, it made room for a newer one, or its file is too large.' })

    const away = fresh()
    await away.history.open()
    await settle()
    away.fake.down = true
    away.history.key('ArrowDown')
    await settle()
    expect(away.state().reading).toEqual({ chatId: 'c1', chat: null, why: 'The local Superglass server stopped answering. Start it again with "npx superglass start" in the folder where Superglass is installed, then try again.' })
  })
})

describe('the keys of the list', () => {
  it('walk the rows with the arrows, Home and End, and the chat in hand follows', async () => {
    const { history, state } = fresh()
    await history.open()
    const walk = async (key: Parameters<typeof history.key>[0]): Promise<string | null> => {
      history.key(key)
      await settle()
      expect(state().reading?.chatId ?? OTHERS_ROW).toBe(state().inHand)
      return state().inHand
    }
    expect(await walk('ArrowDown')).toBe('c1')
    expect(await walk('ArrowDown')).toBe(OTHERS_ROW)
    expect(await walk('ArrowDown')).toBe(OTHERS_ROW)
    expect(await walk('Home')).toBe('c2')
    expect(await walk('ArrowUp')).toBe('c2')
    expect(await walk('End')).toBe(OTHERS_ROW)
  })

  it('go five rows with PageDown and PageUp, the row in hand going with them, and stop at the list’s ends', async () => {
    const { history, state } = fresh(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'].map((id) => keptHead(id)))
    await history.open()
    const at = (key: Parameters<typeof history.key>[0]): string | null => {
      history.key(key)
      return state().inHand
    }
    expect([at('PageDown'), at('PageDown'), at('PageUp'), at('PageUp')]).toEqual(['c6', 'c8', 'c3', 'c1'])
  })

  it('open the other diagrams’ chats with Enter or → on their row, and close them with ←, also from one of their chats', async () => {
    const { history, state } = fresh()
    await history.open()
    history.key('End')
    history.key('Enter')
    expect([state().othersOpen, state().inHand]).toEqual([true, OTHERS_ROW])
    history.key('ArrowDown')
    expect(state().inHand).toBe('b1')
    history.key('ArrowLeft')
    expect([state().othersOpen, state().inHand]).toEqual([false, OTHERS_ROW])
    history.key('ArrowRight')
    expect(state().othersOpen).toBe(true)
    history.key('Enter')
    expect(state().othersOpen).toBe(false)
    // A press on the row does what Enter does.
    history.press(OTHERS_ROW)
    expect([state().othersOpen, state().inHand]).toEqual([true, OTHERS_ROW])
  })

  it('are played when the rows are there, where they were pressed while the list was on its way', async () => {
    const { history, fake, agent, where } = fresh()
    let answer = (): void => {}
    fake.listing = new Promise<void>((resolve) => (answer = resolve))
    const opening = history.open()
    // ↓ and Enter, typed straight after the key that asked for the dialog.
    history.key('ArrowDown')
    history.key('Enter')
    answer()
    await opening
    await settle()
    expect(agent.currentChat()?.chatId).toBe('c1')
    expect(where.shown).toBe(1)
  })
})

describe('"Go on with this chat"', () => {
  it('takes the chat in hand up as the diagram’s chat and has the dialog close', async () => {
    const { history, agent, fake, where } = fresh()
    await history.open()
    await history.goOn()
    expect(agent.currentChat()?.chatId).toBe('c2')
    expect(agent.currentChat()?.said?.map((line) => line.text)).toEqual(['You are back in this chat. Claude Code is told the last part of it again, shortened, and sees the diagram as it is now.'])
    expect(where.shown).toBe(1)
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
  })

  it('does nothing for the chat that is open, and while the agent works on the stage', async () => {
    const { history, agent, fake, where } = fresh()
    await history.open()
    await history.goOn()
    // "c2" is the chat on the stage now.
    await history.open()
    expect(history.stage()).toEqual({ diagram: 'checkout', document: 'd_checkout', chatId: 'c2', working: false })
    await history.goOn()
    expect([agent.currentChat()?.chatId, where.shown]).toEqual(['c2', 1])

    await agent.send('Write for a long time')
    history.key('ArrowDown')
    expect(history.chatInHand()?.chatId).toBe('c1')
    await history.goOn()
    expect([agent.currentChat()?.chatId, where.shown, fake.stops, where.opened]).toEqual(['c2', 1, [], []])
  })

  it('lists anew where the server has the chat no more', async () => {
    const { history, fake, where, state } = fresh()
    await history.open()
    fake.records.delete('c2')
    fake.kept = list(THREE.slice(1))
    await history.goOn()
    expect([where.shown, fake.lists]).toEqual([0, 2])
    expect(state().list?.chats.map((chat) => chat.chatId)).toEqual(['b1', 'c1'])
  })
})

describe('going on with a chat of another diagram', () => {
  /** A history that is open with the keyboard on "b1", the chat about "Billing", while "Checkout" is on the stage. */
  async function onBilling(workspace: ReadonlyMap<string, string> | null = WORKSPACE) {
    const all = fresh()
    all.where.workspace = workspace
    await all.history.open()
    all.history.key('End')
    all.history.key('Enter')
    all.history.key('ArrowDown')
    await settle()
    expect(all.history.chatInHand()?.chatId).toBe('b1')
    return all
  }

  it('opens its diagram in the place of the one on the stage and takes the chat up there, at one press: nothing is stopped or forgotten', async () => {
    const { history, agent, where, world, fake } = await onBilling()
    await history.goOn()
    expect([where.opened, world.diagram]).toEqual([['billing'], 'billing'])
    expect([agent.currentChat()?.chatId, where.shown]).toEqual(['b1', 1])
    expect(agent.currentChat()?.said?.map((line) => line.text)).toEqual(['You are back in this chat. Claude Code is told the last part of it again, shortened, and sees the diagram as it is now.'])
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
  })

  it('does so at Enter on its row, and a second Enter in the same moment opens nothing twice', async () => {
    const { history, agent, where } = await onBilling()
    history.key('Enter')
    history.key('Enter')
    await settle()
    expect([where.opened, agent.currentChat()?.chatId, where.shown]).toEqual([['billing'], 'b1', 1])
  })

  it('waits while the page brings back the chat that diagram had in this tab, and then takes the chat up', async () => {
    const { history, agent, where } = await onBilling()
    // A tab that shows the chat begins to bring back the diagram's own chat as the diagram takes the stage.
    agent.store.setState({ restoring: { billing: true } })
    const going = history.goOn()
    await settle()
    expect([where.opened, where.shown]).toEqual([['billing'], 0])
    agent.store.setState({ restoring: {} })
    await going
    expect([agent.currentChat()?.chatId, where.shown]).toEqual(['b1', 1])
  })

  it('shows the chat at once where this tab had that very chat open for its diagram', async () => {
    const { history, agent, where, world, fake } = await onBilling()
    world.diagram = 'billing'
    await agent.takeUp('b1')
    world.diagram = 'checkout'
    const asked = fake.asked.length
    await history.goOn()
    expect([world.diagram, agent.currentChat()?.chatId, where.shown]).toEqual(['billing', 'b1', 1])
    // The chat is on the page already: the server is not asked for it again.
    expect(fake.asked.length).toBe(asked)
  })

  it('takes nothing up where another diagram has the stage when the opener answers that it opened: a late answer, with another diagram chosen meanwhile', async () => {
    const { history, agent, where, world, fake } = await onBilling()
    where.lands = 'orders'
    const asked = fake.asked.length
    await history.goOn()
    expect([where.opened, world.diagram, where.shown, agent.currentChat()?.chatId ?? null]).toEqual([['billing'], 'orders', 0, null])
    // The chat was not asked for again: it is taken up in no diagram but its own.
    expect(fake.asked.length).toBe(asked)
  })

  it('says that the diagram could not be opened and leaves the stage, the chat on it and the dialog as they were', async () => {
    const { history, agent, where, world, state } = await onBilling(null)
    where.opens = false
    const before = agent.currentChat()?.chatId
    await history.goOn()
    expect([where.opened, world.diagram, where.shown, agent.currentChat()?.chatId]).toEqual([['billing'], 'checkout', 0, before])
    expect([state().inHand, state().told]).toEqual(['b1', { says: '“Billing” could not be opened from the workspace. This chat can be read and copied.', tone: 'danger' }])
  })

  it('says nothing where the person went on to another drawing before the workspace answered: the chat stays in hand, and the workspace is not asked anew', async () => {
    const { history, where, state, fake } = await onBilling(null)
    where.opens = null
    const before = [state().told, fake.lists]
    await history.goOn()
    expect(where.opened).toEqual(['billing'])
    expect([state().inHand, state().told, fake.lists]).toEqual(['b1', ...before])
  })

  it('asks the workspace anew after a press that opened nothing, and offers the press no more for a diagram that is gone', async () => {
    const { history, where, state, fake } = await onBilling()
    where.opens = false
    // The diagram was deleted after the dialog had opened.
    where.workspace = new Map([['checkout', 'Checkout']])
    await history.goOn()
    expect([fake.lists, state().diagrams?.has('billing')]).toEqual([2, false])
    await history.goOn()
    expect(where.opened).toEqual(['billing'])
  })

  it('opens nothing for a chat whose diagram the workspace has no more: it can be read and deleted, not gone on with', async () => {
    const { history, where, state, world } = await onBilling(new Map([['checkout', 'Checkout']]))
    await history.goOn()
    expect([where.opened, where.shown, world.diagram, state().told]).toEqual([[], 0, 'checkout', null])
    expect(state().reading?.chat?.turns.map((turn) => turn.message)).toEqual(['About b1'])
  })
})

describe('"Delete this chat"', () => {
  it('asks first, and "Keep it" deletes nothing', async () => {
    const { history, fake, state } = fresh()
    await history.open()
    history.key('Delete')
    expect(state().asking).toBe(true)
    history.ask(false)
    expect([state().asking, fake.forgotten]).toEqual([false, []])
    // Another row in hand takes the question away as well.
    history.ask(true)
    history.key('ArrowDown')
    expect(state().asking).toBe(false)
  })

  it('asks nothing on the row of the other diagrams', async () => {
    const { history, state } = fresh()
    await history.open()
    history.key('End')
    history.key('Delete')
    expect(state().asking).toBe(false)
  })

  it('deletes the chat on the server, lists anew, and puts the keyboard on the row that took its place', async () => {
    const { history, fake, state } = fresh()
    await history.open()
    history.ask(true)
    await history.deleteInHand()
    await settle()
    expect(fake.forgotten).toEqual(['c2'])
    expect(fake.lists).toBe(2)
    expect([state().list?.chats.map((chat) => chat.chatId), state().inHand, state().asking]).toEqual([['b1', 'c1'], 'c1', false])
    expect(state().reading?.chatId).toBe('c1')
  })

  it('lets go of the chat wherever the page holds it: a second diagram’s chat that was deleted opens empty', async () => {
    const { history, agent, fake, world } = fresh([])
    await agent.check()
    await agent.send('About checkout')
    const checkout = agent.currentChat()!.chatId
    fake.emit(checkout, { type: 'done', turn: '1', ok: true, stopped: false })
    world.diagram = 'billing'
    await agent.send('About billing')
    fake.emit(agent.currentChat()!.chatId, { type: 'done', turn: '1', ok: true, stopped: false })
    // History, with "billing" on the stage: the chat about "checkout" stands under the other diagrams.
    fake.kept = list([keptHead(agent.currentChat()!.chatId, { diagram: 'billing' }), keptHead(checkout)])
    await history.open()
    history.key('End')
    history.key('Enter')
    history.key('ArrowDown')
    expect(history.chatInHand()?.chatId).toBe(checkout)
    await history.deleteInHand()
    expect(fake.forgotten).toEqual([checkout])
    world.diagram = 'checkout'
    await agent.openChat('checkout')
    expect(agent.currentChat()?.turns).toEqual([])
    expect(agent.currentChat()?.chatId).not.toBe(checkout)
  })

  it('keeps a chat the server did not delete: it stays the chat on the stage, and the dialog says so under its buttons', async () => {
    const { history, agent, fake, state } = fresh()
    await agent.check()
    await agent.takeUp('c2')
    await history.open()
    fake.cannotDelete = true
    history.ask(true)
    await history.deleteInHand()
    expect(fake.forgotten).toEqual(['c2'])
    expect(agent.currentChat()?.chatId).toBe('c2')
    expect([state().inHand, state().asking, state().told]).toEqual(['c2', false, { says: 'This chat could not be deleted. It is still kept.', tone: 'danger' }])
    // The sentence is about the chat that was in hand: with another row in hand it is gone.
    history.key('ArrowDown')
    expect(state().told).toBeNull()
  })

  it('lets go of nothing where the server stopped answering before the delete reached it', async () => {
    const { history, agent, fake, said } = fresh()
    await agent.check()
    await agent.takeUp('c2')
    await history.open()
    fake.down = true
    await history.deleteInHand()
    expect(said()).toEqual({ at: 'none', says: 'The local Superglass server stopped answering. Start it again with "npx superglass start" in the folder where Superglass is installed, then try again.' })
    expect(agent.currentChat()?.chatId).toBe('c2')
  })

  it('leaves an empty list saying that there are no earlier chats, when the last one went', async () => {
    const { history, said, state } = fresh([keptHead('c1')])
    await history.open()
    await history.deleteInHand()
    expect(said()).toEqual({ at: 'none', says: 'No earlier chats yet. A chat is kept from the first message the agent took.' })
    expect([state().inHand, state().reading]).toEqual([null, null])
  })
})

describe('"Delete all chats…"', () => {
  it('asks first, in the place of the question about one chat, and "Keep them" deletes nothing', async () => {
    const { history, fake, state } = fresh()
    await history.open()
    history.ask(true)
    history.askAll()
    expect([state().asking, state().askingAll]).toEqual([false, true])
    history.ask(false)
    expect([state().askingAll, fake.forgotAll, state().list?.chats.length]).toEqual([false, 0, 3])
  })

  it('asks nothing where there is no chat', async () => {
    const { history, state } = fresh([])
    await history.open()
    history.askAll()
    expect(state().askingAll).toBe(false)
  })

  it('deletes every chat on the server and lets go of every chat of the page: the list is empty, the stage has an empty chat', async () => {
    const { history, agent, fake, session, said, state } = fresh()
    await agent.check()
    await agent.takeUp('c2')
    await history.open()
    history.askAll()
    await history.deleteAll()
    expect([fake.forgotAll, state().askingAll]).toEqual([1, false])
    expect(said()).toEqual({ at: 'none', says: 'No earlier chats yet. A chat is kept from the first message the agent took.' })
    expect([agent.currentChat()?.turns, agent.currentChat()?.chatId === 'c2']).toEqual([[], false])
    expect(JSON.parse(session.getItem('superglass.agent.chats') ?? '{}')).toEqual({})
  })

  it('keeps what the server did not delete, on the page too, and says how many', async () => {
    const { history, agent, fake, state } = fresh()
    await agent.check()
    await agent.takeUp('c2')
    await history.open()
    fake.cannotDelete = true
    await history.deleteAll()
    expect(agent.currentChat()?.chatId).toBe('c2')
    expect([state().list?.chats.length, state().told]).toEqual([3, { says: '3 chats could not be deleted. They are still kept.', tone: 'danger' }])
  })
})

describe('a server that keeps none', () => {
  it('offers the header no history', async () => {
    const { agent } = fresh(THREE, false)
    await agent.check()
    expect(agent.store.getState().keepsChats).toBe(false)
    expect(HARNESSES.keepsChats).toBeUndefined()
  })
})
