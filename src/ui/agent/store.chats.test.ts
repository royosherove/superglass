import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import type { AgentChatRecord } from '../../remote/agent'
import type { Told } from '../../tutorials/running'
import { TUTORIAL_CHAT } from './store'
import { KEEPING, keptRecord as kept, memory, setup } from './testing/fakeAgent'

/**
 * The chats a page leaves, goes back to and lets go of (a person can clear the chat, start a new one and go
 * back to an earlier one): "New chat" leaves a chat that the
 * server keeps and forgets one that nothing keeps; "Go on with this chat" puts a kept chat in the place of the
 * diagram's; a chat that was deleted is let go of wherever the page holds it. The browser keeps no word of any.
 */

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve()
}

/** The chat's store after its look, on a server that keeps chats. */
async function keeping(overrides: Parameters<typeof setup>[0] = {}) {
  const all = setup(overrides)
  all.fake.harnessAnswer = () => KEEPING
  await all.agent.check()
  return all
}

/** The ids the tab remembers for a reload. */
const remembered = (session: ReturnType<typeof memory>): unknown => JSON.parse(session.getItem('superglass.agent.chats') ?? '{}')

const done = (turn: string) => ({ type: 'done' as const, turn, ok: true, stopped: false })


const STOPPED = 'Stopped the agent and started a new chat.'
const CHANGES_STAY = 'What the agent had changed stays, and undo takes it back.'

describe('"New chat" on a server that keeps chats', () => {
  it('leaves the chat of a diagram: nothing is forgotten, its stream is closed, and the app says where the chat is', async () => {
    const { agent, fake, chat, session, state } = await keeping()
    await agent.send('Explain this diagram')
    const old = chat().chatId
    fake.emit(old, done('1'))
    agent.newChat()
    await settle()
    expect(chat().chatId).not.toBe(old)
    expect(chat().turns).toEqual([])
    expect([fake.forgotten, fake.stops]).toEqual([[], []])
    expect(fake.streams.get(old)?.closed).toBe(true)
    // The tab lets go of the chat; the new one is remembered from its first turn.
    expect(remembered(session)).toEqual({})
    // As a toast and to a screen reader alike.
    expect(fake.said.at(-1)).toBe('New chat. The last one is in History.')
    expect(state().announcement.text).toBe('New chat. The last one is in History.')
  })

  it('stops an agent that is working in the chat it leaves, forgets nothing, and says so', async () => {
    const { agent, fake, chat } = await keeping()
    await agent.send('Write for a long time')
    const old = chat().chatId
    agent.newChat()
    await settle()
    expect([fake.stops, fake.forgotten]).toEqual([[old], []])
    expect(agent.isWorking()).toBe(false)
    expect(fake.said.at(-1)).toBe(`${STOPPED} The last chat is in History. ${CHANGES_STAY}`)
  })

  it('ends the chat it left only after the message on its way was answered, and follows that chat no more', async () => {
    const { agent, fake, chat } = await keeping()
    let answer = (): void => {}
    fake.slow = new Promise<void>((resolve) => (answer = resolve))
    const sent = agent.send('Explain this diagram')
    const old = chat().chatId
    agent.newChat()
    // The chat on the screen is empty at once; nothing about the old one has gone to the server yet, where
    // the turn does not exist so far.
    expect(chat().chatId).not.toBe(old)
    expect(chat().turns).toEqual([])
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
    // Whether the message becomes a turn of the chat is the server's to say: the app says nothing so far.
    expect(fake.said).toEqual([])
    answer()
    await sent
    await settle()
    // The server took the message and keeps the chat with its stopped turn: the app says where it is.
    expect(fake.said).toEqual([`${STOPPED} The last chat is in History. ${CHANGES_STAY}`])
    // The server has taken the message: now there is an agent to stop, and it is stopped.
    expect([fake.stops, fake.forgotten]).toEqual([[old], []])
    // The answer opened no stream on the chat that was left.
    expect(fake.opens).toEqual([old])
    expect(fake.streams.get(old)?.closed).toBe(true)
  })

  it('says that the chat was not kept, and of no stopped agent, where the server refuses the message that was on its way', async () => {
    const { agent, fake } = await keeping()
    let answer = (): void => {}
    fake.slow = new Promise<void>((resolve) => (answer = resolve))
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'The message is too long.', 400)
    }
    const sent = agent.send('Explain this diagram')
    agent.newChat()
    answer()
    await sent
    await settle()
    expect(fake.said).toEqual(['New chat. The last one was not kept.'])
  })

  it('keeps what is typed in the message box', async () => {
    const { agent, fake, chat } = await keeping()
    await agent.send('Explain this diagram')
    fake.emit(chat().chatId, done('1'))
    agent.setDraft('half a thought')
    agent.newChat()
    expect(agent.currentDraft()).toBe('half a thought')
  })

  it('says only "New chat." of an empty chat, and makes a new one all the same', async () => {
    const { agent, fake, chat } = await keeping()
    await agent.openChat('checkout')
    const empty = chat().chatId
    agent.newChat()
    expect(chat().chatId).not.toBe(empty)
    expect(fake.said).toEqual(['New chat.'])
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
  })

  it('says that a chat was not kept when the server refused its only message, and asks the server for nothing', async () => {
    const { agent, fake } = await keeping()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'The message is too long.', 400)
    }
    await agent.send('Explain this diagram')
    agent.newChat()
    await settle()
    expect(fake.said.at(-1)).toBe('New chat. The last one was not kept.')
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
  })

  it('leaves a chat the tab remembers though the page has not brought it back yet: it is in History', async () => {
    const before = await keeping()
    await before.agent.send('Explain this diagram')
    // The page is loaded again and looks for its server; the Agent tab was never shown, so the chat is not here.
    const after = await keeping({ session: before.session })
    expect(after.agent.currentChat()).toBeNull()
    after.agent.newChat()
    expect(after.fake.said).toEqual(['New chat. The last one is in History.'])
    expect(remembered(before.session)).toEqual({})
    expect([after.fake.stops, after.fake.forgotten, after.fake.asked]).toEqual([[], [], []])
  })

  it('forgets the chat about a tutorial: it is kept nowhere, and an agent changes nothing there', async () => {
    const tutorial = (): Told => ({ title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in.', byPerson: false }, finished: false, left: false, lines: () => ['Tutorial “First steps”.'] })
    const { agent, fake, chat, world } = await keeping({ tutorial })
    world.diagram = null
    await agent.send('What do I do now?')
    const first = chat().chatId
    fake.emit(first, done('1'))
    agent.newChat()
    await settle()
    expect(fake.forgotten).toEqual([first])
    expect(fake.said.at(-1)).toBe('New chat. The last one was not kept.')
    expect(chat().diagram).toBe(TUTORIAL_CHAT)

    await agent.send('And now?')
    const second = chat().chatId
    agent.newChat()
    await settle()
    expect(fake.forgotten).toEqual([first, second])
    expect(fake.said.at(-1)).toBe(`${STOPPED} The last chat was not kept.`)
  })
})

describe('"New chat" where nothing keeps the chat', () => {
  it('forgets the chat on a server that keeps none, as before, and says that it was not kept', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    const first = chat().chatId
    fake.emit(first, done('1'))
    agent.newChat()
    await settle()
    expect([fake.forgotten, fake.stops]).toEqual([[first], []])
    expect(fake.said.at(-1)).toBe('New chat. The last one was not kept.')

    // Forgetting a chat stops its agent on the server.
    await agent.send('Write for a long time')
    const second = chat().chatId
    agent.newChat()
    await settle()
    expect([fake.forgotten, fake.stops]).toEqual([[first, second], []])
    expect(fake.said.at(-1)).toBe(`${STOPPED} The last chat was not kept. ${CHANGES_STAY}`)
  })

  it('forgets it only after the message on its way was answered', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    let answer = (): void => {}
    fake.slow = new Promise<void>((resolve) => (answer = resolve))
    const sent = agent.send('Explain this diagram')
    const old = chat().chatId
    agent.newChat()
    expect(fake.forgotten).toEqual([])
    answer()
    await sent
    await settle()
    expect(fake.forgotten).toEqual([old])
    expect(fake.opens).toEqual([old])
  })

  it('says only "New chat." on a page that has not looked for its server: it cannot know whether chats are kept', () => {
    const before = setup()
    before.session.setItem('superglass.agent.chats', JSON.stringify({ checkout: 'c1' }))
    const { agent, fake } = setup({ session: before.session })
    agent.newChat()
    expect(fake.said).toEqual(['New chat.'])
  })
})

describe('"Go on with this chat"', () => {
  it('puts the kept chat in the place of the diagram’s: its id is the tab’s, the old stream is closed, nothing is stopped or forgotten', async () => {
    const { agent, fake, chat, session } = await keeping()
    await agent.send('Something else')
    const old = chat().chatId
    fake.emit(old, done('1'))
    fake.records.set('c-kept', kept('c-kept'))
    expect(await agent.takeUp('c-kept')).toBe(true)
    expect(chat().chatId).toBe('c-kept')
    expect(chat().turns.map((turn) => [turn.message, turn.status])).toEqual([['Explain this diagram', 'done']])
    expect(remembered(session)).toEqual({ checkout: 'c-kept' })
    expect(fake.streams.get(old)?.closed).toBe(true)
    expect([fake.stops, fake.forgotten]).toEqual([[], []])
    // The next message is a turn of the chat that was taken up.
    await agent.send('And the payment?')
    expect(fake.turns.at(-1)?.chatId).toBe('c-kept')
  })

  it('follows a turn that is running in the kept chat', async () => {
    const { agent, fake, chat } = await keeping()
    await agent.openChat('checkout')
    fake.records.set('c-kept', kept('c-kept', { running: '2', turns: [...kept('c-kept').turns, { turn: '2', message: 'Add a cache', parts: [], error: null, done: false, ok: false, stopped: false }] }))
    await agent.takeUp('c-kept')
    expect(agent.isWorking()).toBe(true)
    fake.emit('c-kept', { type: 'text', turn: '2', delta: 'Added.' }, done('2'))
    expect(chat().turns.map((turn) => turn.status)).toEqual(['done', 'done'])
  })

  it('says once, as a line of the app’s own, what the agent in use will know: it remembers the chat, or is told its last part', async () => {
    const { agent, fake, chat } = await keeping()
    fake.records.set('c-own', kept('c-own', { remembers: 'claude' }))
    fake.records.set('c-told', kept('c-told'))
    await agent.takeUp('c-own')
    expect(chat().said?.map((line) => [line.after, line.text])).toEqual([[1, 'You are back in this chat. Claude Code remembers it.']])
    await agent.takeUp('c-told')
    expect(chat().said?.map((line) => line.text)).toEqual(['You are back in this chat. Claude Code is told the last part of it again, shortened, and sees the diagram as it is now.'])
    // Another agent is in use than the one whose session holds the chat: it is told, too.
    agent.chooseHarness('kiro')
    await agent.takeUp('c-own')
    expect(chat().said?.map((line) => line.text)).toEqual(['You are back in this chat. Kiro CLI is told the last part of it again, shortened, and sees the diagram as it is now.'])
  })

  it('changes nothing for the chat that is open, for a chat the server no longer has, and with no workspace diagram on the stage', async () => {
    const { agent, fake, chat, world, session } = await keeping()
    await agent.send('Explain this diagram')
    const open = chat()
    expect(await agent.takeUp(open.chatId)).toBe(false)
    expect(await agent.takeUp('c-gone')).toBe(false)
    expect(chat()).toBe(open)
    expect(remembered(session)).toEqual({ checkout: open.chatId })
    expect(fake.streams.get(open.chatId)?.closed).toBe(false)
    world.diagram = null
    fake.records.set('c-kept', kept('c-kept'))
    expect(await agent.takeUp('c-kept')).toBe(false)
  })
})

describe('a chat that comes back by itself when the page is loaded again', () => {
  /** A page loaded again in the tab that had the chat `c1` of one finished turn. */
  async function reloaded(record: AgentChatRecord, keeps = true) {
    const session = memory({ 'superglass.agent.chats': JSON.stringify({ checkout: 'c1' }) })
    const all = setup({ session })
    if (keeps) all.fake.harnessAnswer = () => KEEPING
    all.fake.records.set('c1', record)
    await all.agent.check()
    await all.agent.openChat('checkout')
    return all
  }

  it('says that the agent is told the last part again where no agent’s own session holds it (the server was started again)', async () => {
    const { agent, chat } = await reloaded(kept('c1'))
    expect(chat().turns).toHaveLength(1)
    expect(chat().said?.map((line) => [line.after, line.text])).toEqual([[1, 'Claude Code is told the last part of this chat again, shortened, and sees the diagram as it is now.']])
    // Once: the chat is here, and is not brought back a second time.
    await agent.openChat('checkout')
    expect(chat().said).toHaveLength(1)
  })

  it('says nothing where the agent in use remembers the chat, and nothing on a server that keeps none', async () => {
    expect((await reloaded(kept('c1', { remembers: 'claude' }))).chat().said).toBeUndefined()
    expect((await reloaded(kept('c1'), false)).chat().said).toBeUndefined()
  })
})

describe('chats that were deleted', () => {
  it('lets go of every chat of the page with such an id: the other diagram opens on an empty chat, and nothing is sent to the deleted id', async () => {
    const { agent, fake, world, session, state } = await keeping()
    await agent.send('About checkout')
    const checkout = agent.currentChat()!.chatId
    fake.emit(checkout, done('1'))
    world.diagram = 'billing'
    await agent.send('About billing')
    const billing = agent.currentChat()!.chatId
    fake.emit(billing, done('1'))
    expect(remembered(session)).toEqual({ checkout, billing })

    // The chat about "checkout" is deleted from History while "billing" is on the stage.
    agent.dropped([checkout])
    expect(fake.streams.get(checkout)?.closed).toBe(true)
    expect(remembered(session)).toEqual({ billing })
    expect(Object.keys(state().chats)).toEqual(['billing'])
    expect(agent.currentChat()?.chatId).toBe(billing)

    world.diagram = 'checkout'
    await agent.openChat('checkout')
    expect(agent.currentChat()?.turns).toEqual([])
    expect(agent.currentChat()?.chatId).not.toBe(checkout)
    expect(fake.asked).toEqual([])
    await agent.send('Again about checkout')
    expect(fake.turns.at(-1)?.chatId).not.toBe(checkout)
  })

  it('gives the stage an empty chat where its chat was among them, and keeps what is typed', async () => {
    const { agent, fake, chat } = await keeping()
    await agent.send('About checkout')
    const old = chat().chatId
    fake.emit(old, done('1'))
    agent.setDraft('half a thought')
    agent.dropped([old])
    expect(chat().turns).toEqual([])
    expect(chat().chatId).not.toBe(old)
    expect(agent.currentDraft()).toBe('half a thought')
    expect(fake.streams.get(old)?.closed).toBe(true)
  })

  it('with "all" lets go of every chat about a diagram, also one the tab only remembers, and never of the tutor’s', async () => {
    const tutorial = (): Told => ({ title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in.', byPerson: false }, finished: false, left: false, lines: () => ['Tutorial “First steps”.'] })
    const session = memory({ 'superglass.agent.chats': JSON.stringify({ orders: 'c-orders' }) })
    const { agent, fake, world, state } = await keeping({ tutorial, session })
    await agent.send('About checkout')
    fake.emit(agent.currentChat()!.chatId, done('1'))
    world.diagram = null
    await agent.send('What do I do now?')
    const tutor = agent.currentChat()!.chatId
    agent.dropped('all')
    expect(Object.keys(state().chats)).toEqual([TUTORIAL_CHAT])
    expect(remembered(session)).toEqual({ [TUTORIAL_CHAT]: tutor })
    expect(fake.streams.get(tutor)?.closed).toBe(false)
  })
})

describe('what the browser keeps of a chat', () => {
  it('is the id of the chat on the stage and the choices of agent, model and effort: no word of what was said', async () => {
    const { agent, fake, chat, session, local } = await keeping()
    agent.chooseHarness('kiro')
    await agent.send('A secret question')
    const first = chat().chatId
    fake.emit(first, { type: 'text', turn: '1', delta: 'A secret answer' }, done('1'))
    agent.newChat()
    fake.records.set(first, kept(first, { turns: [{ turn: '1', message: 'A secret question', parts: [{ type: 'text', text: 'A secret answer' }], error: null, done: true, ok: true, stopped: false }] }))
    await agent.takeUp(first)
    expect(chat().turns[0].message).toBe('A secret question')
    expect(Object.fromEntries(session.data)).toEqual({ 'superglass.agent.chats': JSON.stringify({ checkout: first }) })
    expect(Object.fromEntries(local.data)).toEqual({ 'superglass.agent.harness': 'kiro' })
  })
})
