import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import type { AgentEvent, AgentHarnessList } from '../../remote/agent'
import { stoppedWords, turnText } from './chat'
import type { Told } from '../../tutorials/running'
import { canAnswer, harnessInUse, LOOK_AGAIN_MS, LOOK_LOST_MS, TUTORIAL_CHAT } from './store'
import { fakeApi, HARNESSES, memory, setup, UI } from './testing/fakeAgent'

describe('finding the agent service', () => {
  it('is ready with the harnesses the server has', async () => {
    const { agent, state } = setup()
    expect(state().service).toBe('unknown')
    await agent.check()
    expect(state()).toMatchObject({ service: 'ready', defaultHarness: 'claude', harnessChoice: null })
    expect(harnessInUse(state())?.name).toBe('Claude Code')
  })

  it('does not ask a page that cannot have a server, until the person asks', async () => {
    const { agent, fake, state } = setup({ mayAskServer: () => false })
    await agent.check()
    expect([state().service, fake.probes]).toEqual(['absent', 0])
    await agent.check(true)
    expect([state().service, fake.probes]).toEqual(['ready', 1])
    // Asked for by the person: the server is told to look again rather than answer from memory.
    expect(fake.refreshes).toBe(1)
  })

  it('says so when there is no server, when it has no agent chat, and when it fails', async () => {
    const none = setup()
    none.fake.there = false
    await none.agent.check()
    expect(none.state().service).toBe('absent')

    const old = setup()
    old.fake.harnessAnswer = () => {
      throw new AgentApiError('unavailable', 'The agent chat is not available on this server yet.', 501)
    }
    await old.agent.check()
    expect(old.state().service).toBe('unavailable')

    const broken = setup()
    broken.fake.harnessAnswer = () => {
      throw new AgentApiError('refused', 'agent.json could not be read.', 500)
    }
    await broken.agent.check()
    expect(broken.state()).toMatchObject({ service: 'failed', serviceError: 'agent.json could not be read.' })
    // Fixed on the server; "Check again" gets there. Meanwhile the panel keeps saying what was wrong, with the
    // button that was pressed still in it (so the keyboard stays on it).
    broken.fake.harnessAnswer = () => HARNESSES
    const looking = broken.agent.check(true)
    expect(broken.state()).toMatchObject({ service: 'failed', refreshing: true })
    await looking
    expect(broken.state()).toMatchObject({ service: 'ready', serviceError: null, refreshing: false })
  })
})

describe('a conversation', () => {
  it('sends the message with what the person is looking at, and shows the answer as it arrives', async () => {
    const { agent, fake, chat, state } = setup()
    await agent.check()
    await agent.openChat('checkout')
    agent.setDraft('Make these red')
    expect(state().drafts.checkout).toBe('Make these red')

    await agent.send('  Make these red  ')
    expect(fake.turns).toEqual([{ chatId: chat().chatId, request: { diagram: 'checkout', message: 'Make these red', harness: 'claude', ui: UI } }])
    expect(state().drafts.checkout).toBe('')
    expect(chat().turns[0]).toMatchObject({ id: '1', status: 'working', message: 'Make these red', harness: 'Claude Code' })
    expect(agent.isWorking()).toBe(true)

    fake.emit(chat().chatId, { type: 'activity', turn: '1', line: 'Changed the fill of 2 shapes', kind: 'change' }, { type: 'text', turn: '1', delta: 'Both are ' })
    expect(turnText(chat().turns[0])).toBe('Both are')
    fake.emit(chat().chatId, { type: 'text', turn: '1', delta: 'red now.' }, { type: 'done', turn: '1', ok: true, stopped: false })
    expect(chat().turns[0].status).toBe('done')
    expect(agent.isWorking()).toBe(false)
    // A screen reader hears the finished answer, once.
    expect(state().announcement.text).toBe('The agent answered: Both are red now.')

    // One turn at a time: a message sent while the agent works is not sent.
    await agent.send('Now blue')
    fake.emit(chat().chatId, { type: 'text', turn: '2', delta: '…' })
    await agent.send('And green')
    expect(fake.turns.map((t) => t.request.message)).toEqual(['Make these red', 'Now blue'])
  })

  it('stops the agent, and ends the turn itself when the server never confirms', async () => {
    const { agent, fake, chat, state, time } = setup()
    await agent.check()
    await agent.send('Draw the orchestrator')
    fake.emit(chat().chatId, { type: 'text', turn: '1', delta: 'Working on ' })

    await agent.stop()
    expect(fake.stops).toEqual([chat().chatId])
    expect(state().stopping).toBe(chat().turns[0].key)
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: false, stopped: true })
    expect(chat().turns[0].status).toBe('stopped')
    expect(state().stopping).toBeNull()
    expect(state().announcement.text).toBe('The agent was stopped.')

    await agent.send('Again')
    await agent.stop()
    expect(agent.isWorking()).toBe(true)
    await time.advance(5000)
    expect(chat().turns[1].status).toBe('stopped')
    // Nothing to stop: nothing is asked of the server.
    await agent.stop()
    expect(fake.stops).toHaveLength(2)
  })

  it('stops a message that is still on its way: the stop waits for the server to take it, then stops it', async () => {
    const { agent, fake, chat, state } = setup()
    await agent.check()
    let arrive = (): void => {}
    fake.slow = new Promise<void>((resolve) => {
      arrive = resolve
    })
    const sending = agent.send('Draw the orchestrator')
    expect(chat().turns[0]).toMatchObject({ id: null, status: 'sending' })
    const stopping = agent.stop()
    await Promise.resolve()
    // Nothing to stop yet: the server has not taken the message.
    expect(fake.stops).toEqual([])
    expect(state().stopping).toBe(chat().turns[0].key)
    arrive()
    await sending
    await stopping
    expect(fake.stops).toEqual([chat().chatId])
    expect(chat().turns[0]).toMatchObject({ id: '1', status: 'working', stopAsked: true })
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: false, stopped: true })
    expect(chat().turns[0].status).toBe('stopped')
    expect(stoppedWords(chat().turns[0])).toMatch(/^You stopped the agent\./)
  })

  it('shows a failed turn with the reason, and sends it again on request', async () => {
    const { agent, fake, chat, state } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    fake.emit(chat().chatId, { type: 'error', turn: '1', message: 'Claude Code exited with code 1.' }, { type: 'done', turn: '1', ok: false, stopped: false })
    expect(chat().turns[0]).toMatchObject({ status: 'failed', error: 'Claude Code exited with code 1.' })
    expect(state().announcement.text).toBe('Claude Code exited with code 1.')

    await agent.retry(chat().turns[0].key)
    expect(fake.turns.map((t) => t.request.message)).toEqual(['Explain this diagram', 'Explain this diagram'])
    expect(chat().turns).toHaveLength(2)
  })

  it('"Try again" marks the message it was pressed under once the server took the copy; a copy that the server refused, or did not take because the agent still works, leaves it unmarked', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    const marks = () => chat().turns.map((turn) => [turn.message, turn.status, turn.sentAgain === true])
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'The stand-in takes no message now.', 403)
    }
    await agent.send('Draw the first')
    const { key } = chat().turns[0]
    const twoNotSent = [
      ['Draw the first', 'failed', false],
      ['Draw the first', 'failed', false],
    ]
    // Refused again: the copy is a row of its own, and the row that was pressed keeps its button.
    await agent.retry(key)
    expect(marks()).toEqual(twoNotSent)
    // Not taken by a server that is busy: the copy leaves the conversation.
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message in this chat.', 409)
    }
    await agent.retry(key)
    expect(marks()).toEqual(twoNotSent)
    fake.startAnswer = null
    await agent.retry(key)
    expect(marks()).toEqual([['Draw the first', 'failed', true], twoNotSent[1], ['Draw the first', 'working', false]])
  })

  it('says why a message was not taken: busy, no server, no agent chat, harness not installed', async () => {
    const refuse = async (error: AgentApiError) => {
      const world = setup()
      await world.agent.check()
      world.fake.startAnswer = () => {
        throw error
      }
      await world.agent.send('Explain this diagram')
      return world
    }
    // Busy: the server is still on a turn this tab does not show. The message is not left as a failure: it
    // goes back in the box, the person is told, and the stream is started anew to bring the running turn.
    const busy = await refuse(new AgentApiError('busy', 'A turn is already running in this chat.', 409))
    expect(busy.chat().turns).toEqual([])
    expect(busy.state().drafts.checkout).toBe('Explain this diagram')
    expect(busy.fake.said).toEqual([expect.stringMatching(/still working on an earlier message.*back in the message box/)])
    expect(busy.fake.opens).toHaveLength(2)
    busy.fake.signal(busy.chat().chatId, { type: 'hello', running: '4', turns: 4 })
    busy.fake.emit(busy.chat().chatId, { type: 'text', turn: '4', delta: 'Still at it.', seq: 1 })
    expect(busy.chat().turns[0]).toMatchObject({ id: '4', status: 'working', message: '' })
    expect(busy.agent.isWorking()).toBe(true)

    const gone = await refuse(new AgentApiError('no-server', 'The local Superglass server is not answering.'))
    expect(gone.chat().turns[0].error).toMatch(/npx superglass start/)

    const old = await refuse(new AgentApiError('unavailable', 'The agent chat is not available on this server yet.', 501))
    expect(old.state().service).toBe('unavailable')

    const missing = await refuse(new AgentApiError('not-installed', 'Codex CLI is not installed on this machine.', 409))
    expect(missing.chat().turns[0].error).toBe('Codex CLI is not installed on this machine.')
  })

  it('a busy server puts a message back in the box in front of the words typed since, a line break between, and sends nothing by itself', async () => {
    const { agent, fake, chat, state } = setup()
    await agent.check()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'A turn is already running in this chat.', 409)
    }
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    const sending = agent.send('Explain this diagram')
    agent.setDraft('and name its layers')
    refuse()
    await sending
    expect([state().drafts.checkout, chat().turns, fake.turns.length]).toEqual(['Explain this diagram\nand name its layers', [], 1])
    expect(fake.said).toEqual([expect.stringMatching(/still working on an earlier message.*back in the message box/)])
  })

  it('does not show text twice when the stream reconnects in the middle of a turn', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    const id = chat().chatId
    const sofar: AgentEvent[] = [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
      { type: 'text', turn: '1', delta: 'It is a checkout. ' },
    ]
    fake.emit(id, ...sofar)
    // The connection dropped and came back: the server sends the turn again from its start.
    fake.signal(id, { type: 'open' })
    fake.emit(id, ...sofar, { type: 'text', turn: '1', delta: 'Three layers.' }, { type: 'done', turn: '1', ok: true, stopped: false })
    expect(chat().turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'It is a checkout. Three layers.' }])

    // The same with a server that says hello first.
    await agent.send('And the layers?')
    fake.emit(id, { type: 'text', turn: '2', delta: 'Web, ' })
    fake.signal(id, { type: 'open' })
    fake.signal(id, { type: 'hello', running: '2', turns: 2 })
    expect(chat().turns[1].items).toEqual([])
    fake.emit(id, { type: 'text', turn: '2', delta: 'Web, ' }, { type: 'text', turn: '2', delta: 'services, data.' })
    expect(turnText(chat().turns[1])).toBe('Web, services, data.')
  })

  it('leaves the answer on the screen when the stream reconnects and the server numbers its events', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    const id = chat().chatId
    const sofar: AgentEvent[] = [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read', seq: 1 },
      { type: 'text', turn: '1', delta: 'It is a checkout. ', seq: 2 },
    ]
    fake.emit(id, ...sofar)
    // Every state the conversation goes through from here on: the answer must never get shorter.
    const lengths: number[] = []
    const stop = agent.store.subscribe(() => lengths.push(turnText(chat().turns[0]).length))
    fake.signal(id, { type: 'open' })
    fake.signal(id, { type: 'hello', running: '1', turns: 1 })
    expect(chat().turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'It is a checkout. ' }])
    fake.emit(id, ...sofar, { type: 'text', turn: '1', delta: 'Three layers.', seq: 3 }, { type: 'done', turn: '1', ok: true, stopped: false, seq: 4 })
    stop()
    expect(chat().turns[0]).toMatchObject({ status: 'done', items: [{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'It is a checkout. Three layers.' }] })
    expect(lengths.length).toBeGreaterThan(0)
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual('It is a checkout.'.length)
  })

  it('asks the server how a silent turn stands, and takes its word when it has ended', async () => {
    const { agent, fake, chat, time } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    const id = chat().chatId
    // The turn finished while nobody was listening (the stream connected a moment too late).
    fake.records.set(id, {
      chatId: id,
      diagram: 'checkout',
      harness: 'claude',
      running: null,
      turns: [{ turn: '1', message: 'Explain this diagram', parts: [{ type: 'text', text: 'It is a checkout.' }], error: null, done: true, ok: true, stopped: false }],
    })
    await time.advance(8000)
    await Promise.resolve()
    expect(chat().turns[0]).toMatchObject({ status: 'done', message: 'Explain this diagram' })
    expect(turnText(chat().turns[0])).toBe('It is a checkout.')
  })
})

describe('a server that goes away under a conversation', () => {
  /** Two finished turns, as the server numbers them, with numbered events. */
  async function conversation() {
    const world = setup()
    const { agent, fake, chat } = world
    await agent.check()
    await agent.send('Say hello')
    const id = chat().chatId
    fake.emit(id, { type: 'text', turn: '1', delta: 'Hello ', seq: 1 }, { type: 'text', turn: '1', delta: 'from the agent.', seq: 2 }, { type: 'done', turn: '1', ok: true, stopped: false, seq: 3 })
    await agent.send('Do many things')
    fake.emit(id, { type: 'activity', turn: '2', line: 'Read the diagram', kind: 'read', seq: 1 }, { type: 'text', turn: '2', delta: 'Done.', seq: 2 }, { type: 'done', turn: '2', ok: true, stopped: false, seq: 3 })
    return { ...world, id }
  }
  const pieces = (turn: string): AgentEvent[] => [1, 2, 3, 4, 5].map((n) => ({ type: 'text', turn, delta: `piece ${n} `, seq: n }))

  it('started again with the tab left open: the next answer arrives in its own turn, and earlier turns are left alone', async () => {
    const { agent, fake, chat, id } = await conversation()
    // The server is stopped and started again: the stream comes back, and the server has no turn of this chat.
    fake.signal(id, { type: 'open' })
    fake.signal(id, { type: 'hello', running: null, turns: 0 })
    // It counts from 1 again.
    fake.n = 0
    await agent.send('Write slowly')
    expect(chat().turns[2]).toMatchObject({ id: '1', status: 'working' })
    fake.emit(id, ...pieces('1').slice(0, 3))
    expect(turnText(chat().turns[2])).toBe('piece 1 piece 2 piece 3')
    fake.emit(id, ...pieces('1').slice(3), { type: 'done', turn: '1', ok: true, stopped: false, seq: 6 })
    expect(chat().turns.map((t) => [t.status, turnText(t)])).toEqual([
      ['done', 'Hello from the agent.'],
      ['done', 'Done.'],
      ['done', 'piece 1 piece 2 piece 3 piece 4 piece 5'],
    ])
  })

  it('started again while no stream was open: the answer to the request shows that the server counts from the start', async () => {
    const { agent, fake, chat, id } = await conversation()
    fake.n = 0
    await agent.send('Write slowly')
    fake.emit(id, ...pieces('1'), { type: 'done', turn: '1', ok: true, stopped: false, seq: 6 })
    expect(chat().turns.map((t) => turnText(t))).toEqual(['Hello from the agent.', 'Done.', 'piece 1 piece 2 piece 3 piece 4 piece 5'])
    // The turns from before are no longer the server's: nothing it says about its turn 2 is theirs.
    expect(chat().turns.map((t) => t.id)).toEqual([null, null, '1'])
  })

  it('killed and started again behind a proxy that keeps the old stream open: the new server is listened to, and the next answer arrives as it is written', async () => {
    /** The proxy keeps the page's side of the stream open: no error reaches the page, and nothing more comes down it. */
    const goesDead = (fake: ReturnType<typeof fakeApi>['fake'], id: string) => {
      const stream = fake.streams.get(id)!
      stream.onEvent = () => {}
      stream.onSignal = () => {}
      return stream
    }

    // Killed in the middle of a turn: the panel learns of it when it asks how the quiet turn stands.
    const mid = await conversation()
    await mid.agent.send('Write for a long time')
    mid.fake.emit(mid.id, { type: 'text', turn: '3', delta: 'part 1 ', seq: 1 })
    const old = goesDead(mid.fake, mid.id)
    await mid.time.advance(8000)
    await Promise.resolve()
    expect(mid.chat().turns[2]).toMatchObject({ status: 'failed', error: expect.stringMatching(/started again/) })
    expect(turnText(mid.chat().turns[2])).toBe('part 1')
    // The stream in hand was the old server's: it is given up and another is opened, before anything is sent.
    expect(old.closed).toBe(true)
    expect(mid.fake.opens).toEqual([mid.id, mid.id])
    mid.fake.signal(mid.id, { type: 'hello', running: null, turns: 0 })
    mid.fake.n = 0
    await mid.agent.send('Write slowly')
    mid.fake.emit(mid.id, ...pieces('1').slice(0, 2))
    expect(mid.chat().turns[3]).toMatchObject({ id: '1', status: 'working' })
    expect(turnText(mid.chat().turns[3])).toBe('piece 1 piece 2')
    expect(mid.fake.opens).toHaveLength(2)

    // Killed with no turn running: nothing goes quiet, so the panel learns of it from the answer to the next
    // message, which names a turn the chat already has. The new server sends that turn from its start.
    const idle = await conversation()
    const held = goesDead(idle.fake, idle.id)
    idle.fake.n = 0
    await idle.agent.send('Write slowly')
    expect(held.closed).toBe(true)
    expect(idle.fake.opens).toEqual([idle.id, idle.id])
    idle.fake.signal(idle.id, { type: 'hello', running: '1', turns: 1 })
    idle.fake.emit(idle.id, ...pieces('1').slice(0, 2))
    expect(turnText(idle.chat().turns[2])).toBe('piece 1 piece 2')
    idle.fake.emit(idle.id, ...pieces('1').slice(2), { type: 'done', turn: '1', ok: true, stopped: false, seq: 6 })
    expect(idle.chat().turns.map((t) => [t.status, turnText(t)])).toEqual([
      ['done', 'Hello from the agent.'],
      ['done', 'Done.'],
      ['done', 'piece 1 piece 2 piece 3 piece 4 piece 5'],
    ])

    // The new server has the chat, though not the turn this tab is waiting for: the same.
    const other = await conversation()
    await other.agent.send('Write for a long time')
    const stale = goesDead(other.fake, other.id)
    other.fake.records.set(other.id, { chatId: other.id, diagram: 'checkout', harness: 'claude', running: null, turns: [{ turn: '1', message: 'Asked elsewhere', parts: [], error: null, done: true, ok: true, stopped: false }] })
    await other.time.advance(8000)
    await Promise.resolve()
    expect(other.chat().turns[2]).toMatchObject({ status: 'failed', error: expect.stringMatching(/started again/) })
    expect(stale.closed).toBe(true)
    expect(other.fake.opens).toEqual([other.id, other.id])
  })

  it('opens no stream for a chat that was replaced while the server was asked about it', async () => {
    const { agent, fake, chat, time, id } = await conversation()
    await agent.send('Write for a long time')
    // The turn goes quiet and the server is asked how it stands. Before it has answered (it was started again
    // and knows no such chat), the person starts a new chat.
    let answer = (): void => {}
    fake.pondering = new Promise<void>((resolve) => (answer = resolve))
    await time.advance(8000)
    expect(fake.asked).toEqual([id])
    agent.newChat()
    answer()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(chat().chatId).not.toBe(id)
    expect(chat().turns).toEqual([])
    // The old chat's stream was closed with it, and is not opened again.
    expect(fake.opens).toEqual([id])
    expect(fake.streams.get(id)?.closed).toBe(true)
  })

  it('ends a working turn as failed, with the reason, when the server comes back without the chat', async () => {
    // Told by the stream's first word…
    const hello = setup()
    await hello.agent.check()
    await hello.agent.send('Never finishes')
    hello.fake.emit(hello.chat().chatId, { type: 'text', turn: '1', delta: 'Working on it', seq: 1 })
    hello.fake.signal(hello.chat().chatId, { type: 'open' })
    hello.fake.signal(hello.chat().chatId, { type: 'hello', running: null, turns: 0 })
    expect(hello.chat().turns[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/server was started again, and the agent stopped with it/) })
    expect(turnText(hello.chat().turns[0])).toBe('Working on it')
    expect(hello.agent.isWorking()).toBe(false)
    expect(hello.state().announcement.text).toMatch(/started again/)

    // …or, by a server that says less, when it is asked for the chat and knows none.
    const asked = setup()
    await asked.agent.check()
    await asked.agent.send('Never finishes')
    asked.fake.signal(asked.chat().chatId, { type: 'open' })
    asked.fake.signal(asked.chat().chatId, { type: 'hello', running: null, turns: null })
    await Promise.resolve()
    await Promise.resolve()
    expect(asked.chat().turns[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/started again/) })

    // …or when the turn has gone quiet and the server is asked how it stands.
    const quiet = setup()
    await quiet.agent.check()
    await quiet.agent.send('Never finishes')
    await quiet.time.advance(8000)
    await Promise.resolve()
    expect(quiet.chat().turns[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/started again/) })
    // Asking again starts a turn that takes its own answer.
    quiet.fake.n = 0
    await quiet.agent.retry(quiet.chat().turns[0].key)
    quiet.fake.emit(quiet.chat().chatId, { type: 'text', turn: '1', delta: 'Working on it', seq: 1 })
    expect(quiet.chat().turns.map((t) => [t.status, turnText(t)])).toEqual([['failed', ''], ['working', 'Working on it']])
  })

  it('brings a turn back when the server answers again and its agent is still running', async () => {
    const { agent, fake, chat, time, state } = setup()
    await agent.check()
    await agent.send('Write for a long time')
    const id = chat().chatId
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, { type: 'text', turn: '1', delta: 'part 2 ', seq: 2 })
    // The server stops answering: nothing arrives, and asking it how the turn stands gets no answer.
    fake.down = true
    await time.advance(8000)
    await Promise.resolve()
    expect(chat().turns[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/stopped answering/) })
    // The stream that brought nothing is given up, and started again a little later.
    expect(fake.streams.get(id)?.closed).toBe(true)
    fake.down = false
    await time.advance(2000)
    expect(fake.opens).toEqual([id, id])
    // The server is there again, and says the turn is running: it is sent again from its start, and what the
    // turn had brought before stays on the screen meanwhile.
    fake.signal(id, { type: 'hello', running: '1', turns: 1 })
    expect(chat().turns[0]).toMatchObject({ status: 'working', error: null, items: [{ type: 'text', text: 'part 1 part 2 ' }] })
    expect(agent.isWorking()).toBe(true)
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, { type: 'text', turn: '1', delta: 'part 2 ', seq: 2 }, { type: 'text', turn: '1', delta: 'part 3', seq: 3 })
    expect(turnText(chat().turns[0])).toBe('part 1 part 2 part 3')
    // It can be stopped again, too.
    await agent.stop()
    expect(fake.stops).toEqual([id])
    fake.emit(id, { type: 'done', turn: '1', ok: false, stopped: true, seq: 4 })
    expect(chat().turns[0]).toMatchObject({ status: 'stopped', stopAsked: true })
    expect(state().stopping).toBeNull()
  })

  it('takes the server\'s word for a turn that finished while it could not be reached', async () => {
    const { agent, fake, chat, time } = setup()
    await agent.check()
    await agent.send('Write for a long time')
    const id = chat().chatId
    fake.down = true
    await time.advance(8000)
    await Promise.resolve()
    expect(chat().turns[0].status).toBe('failed')
    fake.down = false
    fake.records.set(id, { chatId: id, diagram: 'checkout', harness: 'claude', running: null, turns: [{ turn: '1', message: 'Write for a long time', parts: [{ type: 'text', text: 'All twenty parts.' }], error: null, done: true, ok: true, stopped: false }] })
    await time.advance(2000)
    fake.signal(id, { type: 'hello', running: null, turns: 1 })
    await Promise.resolve()
    await Promise.resolve()
    expect(chat().turns[0]).toMatchObject({ status: 'done', error: null, message: 'Write for a long time' })
    expect(turnText(chat().turns[0])).toBe('All twenty parts.')
  })

  it('"Try again" on a turn whose agent is still running shows that turn working again, with a way to stop it', async () => {
    const { agent, fake, chat, time, state } = setup()
    await agent.check()
    await agent.send('Write for a long time')
    const id = chat().chatId
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 })
    fake.down = true
    await time.advance(8000)
    await Promise.resolve()
    fake.down = false
    // Before the stream is back, the person asks again; the server is still on the first turn.
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message in this chat.', 409)
    }
    await agent.retry(chat().turns[0].key)
    // No second turn saying "still working": the stream is started anew and the first turn comes back.
    expect(chat().turns).toHaveLength(1)
    expect(state().drafts.checkout ?? '').toBe('')
    expect(fake.said).toEqual([expect.stringMatching(/still working on an earlier message/)])
    fake.signal(id, { type: 'hello', running: '1', turns: 1 })
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, { type: 'text', turn: '1', delta: 'part 2', seq: 2 })
    expect(chat().turns[0]).toMatchObject({ status: 'working', message: 'Write for a long time' })
    expect(turnText(chat().turns[0])).toBe('part 1 part 2')
    expect(agent.isWorking()).toBe(true)
    await agent.stop()
    expect(fake.stops).toEqual([id])
  })

  it('starts a quiet stream anew when the server has more of the turn than has arrived', async () => {
    const { agent, fake, chat, time } = setup()
    await agent.check()
    await agent.send('Write for a long time')
    const id = chat().chatId
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 })
    // The stream went dead without a word; the agent wrote on.
    fake.records.set(id, { chatId: id, diagram: 'checkout', harness: 'claude', running: '1', turns: [{ turn: '1', message: 'Write for a long time', parts: [{ type: 'text', text: 'part 1 part 2 part 3 ' }], error: null, done: false, ok: false, stopped: false }] })
    await time.advance(8000)
    await Promise.resolve()
    expect(fake.opens).toEqual([id, id])
    expect(chat().turns[0].status).toBe('working')
    // An agent that is only thinking is left alone, blank lines before a tool and all.
    fake.records.set(id, { chatId: id, diagram: 'checkout', harness: 'claude', running: '1', turns: [{ turn: '1', message: 'Write for a long time', parts: [{ type: 'text', text: 'part 1 part 2 part 3 ' }, { type: 'text', text: '\n\n' }, { type: 'activity', line: 'Read the diagram', kind: 'read' }], error: null, done: false, ok: false, stopped: false }] })
    // The server sends the turn again as it sent it the first time, event for event: the one that had arrived
    // is left out, the rest is new.
    fake.signal(id, { type: 'hello', running: '1', turns: 1 })
    fake.emit(id, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, { type: 'text', turn: '1', delta: 'part 2 part 3 ', seq: 2 }, { type: 'text', turn: '1', delta: '\n\n', seq: 3 }, { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read', seq: 4 })
    expect(chat().turns[0].items).toEqual([{ type: 'text', text: 'part 1 part 2 part 3 \n\n' }, { type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }])
    await time.advance(8000)
    await Promise.resolve()
    await time.advance(8000)
    await Promise.resolve()
    expect(fake.opens).toHaveLength(2)
    expect(fake.asked.length).toBeGreaterThanOrEqual(3)
  })

  it('says who stopped a turn: the person, or the server shutting down', async () => {
    const { agent, fake, chat } = setup()
    await agent.check()
    await agent.send('Never finishes')
    const id = chat().chatId
    // The server is shut down: it says so, and ends the turn as stopped. Nobody pressed Stop.
    fake.emit(id, { type: 'error', turn: '1', message: 'The server was shut down, so the agent was stopped.', seq: 1 }, { type: 'done', turn: '1', ok: false, stopped: true, seq: 2 })
    expect(chat().turns[0]).toMatchObject({ status: 'stopped', stopAsked: false })
    expect(stoppedWords(chat().turns[0])).toBe('The server was shut down, so the agent was stopped. What it had changed by then stays; undo takes it back.')
  })
})

describe('chats per diagram', () => {
  it('keeps one chat per diagram and comes back to each', async () => {
    const { agent, fake, world, chat } = setup()
    await agent.check()
    await agent.send('About checkout')
    const first = chat().chatId
    fake.emit(first, { type: 'done', turn: '1', ok: true, stopped: false })

    world.diagram = 'billing'
    await agent.openChat('billing')
    expect(chat().turns).toEqual([])
    expect(chat().chatId).not.toBe(first)
    await agent.send('About billing')
    expect(fake.turns[1]).toMatchObject({ chatId: chat().chatId, request: { diagram: 'billing' } })

    world.diagram = 'checkout'
    expect(chat().chatId).toBe(first)
    expect(chat().turns[0].message).toBe('About checkout')
  })

  it('brings the chat back after a reload, the running turn from the stream', async () => {
    const before = setup()
    await before.agent.check()
    await before.agent.send('Explain this diagram')
    const id = before.chat().chatId
    expect(JSON.parse(before.session.getItem('superglass.agent.chats')!)).toEqual({ checkout: id })

    // The page is loaded again: a new store, the same session storage, and the server remembers.
    const after = setup({ session: before.session })
    after.fake.records.set(id, {
      chatId: id,
      diagram: 'checkout',
      harness: 'claude',
      running: '2',
      turns: [
        { turn: '1', message: 'Explain this diagram', parts: [{ type: 'text', text: 'It is a checkout.' }], error: null, done: true, ok: true, stopped: false },
        { turn: '2', message: 'Add a cache', parts: [{ type: 'text', text: 'Adding ' }], error: null, done: false, ok: false, stopped: false },
      ],
    })
    await after.agent.check()
    await after.agent.openChat('checkout')
    expect(after.chat().chatId).toBe(id)
    expect(after.chat().turns.map((t) => [t.message, t.status, turnText(t)])).toEqual([
      ['Explain this diagram', 'done', 'It is a checkout.'],
      ['Add a cache', 'working', ''],
    ])
    expect(after.agent.isWorking()).toBe(true)
    after.fake.emit(id, { type: 'text', turn: '2', delta: 'Adding ' }, { type: 'text', turn: '2', delta: 'a cache.' }, { type: 'done', turn: '2', ok: true, stopped: false })
    expect(turnText(after.chat().turns[1])).toBe('Adding a cache.')
  })

  it('starts a new chat on a server that keeps none: a new id, the old stream closed, the old chat forgotten', async () => {
    const { agent, fake, chat, session } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    const old = chat().chatId
    agent.newChat()
    expect(chat().chatId).not.toBe(old)
    expect(chat().turns).toEqual([])
    // Forgetting a chat stops its agent on the server.
    expect(fake.forgotten).toEqual([old])
    expect(fake.streams.get(old)?.closed).toBe(true)
    // The chat that was forgotten is not asked for after a reload; the new one is remembered from its first turn.
    expect(JSON.parse(session.getItem('superglass.agent.chats')!)).toEqual({})
    expect(agent.isWorking()).toBe(false)
    await agent.send('Start again')
    expect(JSON.parse(session.getItem('superglass.agent.chats')!)).toEqual({ checkout: chat().chatId })
  })

  it('never asks the server for a chat it cannot know: one without a turn, or one it has forgotten', async () => {
    const first = setup()
    await first.agent.check()
    await first.agent.openChat('checkout')
    expect(first.chat().turns).toEqual([])
    // Reloaded before anything was said: nothing to bring back, nothing asked.
    const reloaded = setup({ session: first.session })
    await reloaded.agent.check()
    await reloaded.agent.openChat('checkout')
    expect([first.fake.asked, reloaded.fake.asked]).toEqual([[], []])

    // A chat with a turn is asked for once after a reload; when the server has restarted and lost it, never again.
    await reloaded.agent.send('Explain this diagram')
    const id = reloaded.chat().chatId
    const afterRestart = setup({ session: first.session })
    await afterRestart.agent.check()
    await afterRestart.agent.openChat('checkout')
    expect(afterRestart.fake.asked).toEqual([id])
    expect(afterRestart.chat().turns).toEqual([])
    const again = setup({ session: first.session })
    await again.agent.check()
    await again.agent.openChat('checkout')
    expect(again.fake.asked).toEqual([])
  })

  it('saves a browser-only diagram to the workspace and carries the draft over', async () => {
    const { agent, world, state, chat } = setup()
    world.diagram = null
    await agent.check()
    agent.setDraft('Explain this diagram')
    await agent.send('Explain this diagram')
    expect(agent.currentChat()).toBeNull()
    await agent.save()
    expect(world.diagram).toBe('saved-diagram')
    expect(state()).toMatchObject({ saving: false, saveError: null })
    expect(state().drafts['saved-diagram']).toBe('Explain this diagram')
    expect(chat().diagram).toBe('saved-diagram')

    const failing = setup({
      saveToWorkspace: async () => {
        throw new Error('A diagram called "checkout" already exists in the workspace.')
      },
    })
    await failing.agent.save()
    expect(failing.state().saveError).toBe('A diagram called "checkout" already exists in the workspace.')
  })
})

describe('a chat about the tutorial in hand', () => {
  const LINES = ['Tutorial “First steps”.', '1. Zoom in. THIS IS THE TASK IN HAND.']

  /** A practice tab: no diagram of the workspace, and a tutorial in hand whose lines a test may change. */
  function practiceTab() {
    const said = { lines: LINES, inHand: true }
    const tutorial = (): Told | null => (said.inHand ? { title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in.', byPerson: false }, finished: false, left: false, lines: () => said.lines } : null)
    const world = setup({ tutorial })
    world.world.diagram = null
    return { ...world, said }
  }

  it('sends a turn that carries what the app says of the tutorial, no diagram, and nothing of what the person looks at', async () => {
    const { agent, fake } = practiceTab()
    await agent.check()
    await agent.send('What do I do now?')
    expect(fake.turns.map((turn) => turn.request)).toEqual([{ tutorial: { lines: LINES }, message: 'What do I do now?', harness: 'claude' }])
  })

  it('reads the lines as each message is sent: the second says the task as it stands then', async () => {
    const { agent, fake, chat, said } = practiceTab()
    await agent.send('What do I do now?')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
    said.lines = ['Tutorial “First steps”.', '1. Zoom in. Done.', '2. Select Pack. THIS IS THE TASK IN HAND.']
    await agent.send('I did it. What next?')
    expect(fake.turns.map((turn) => turn.request.tutorial?.lines)).toEqual([LINES, said.lines])
    // Both are turns of one chat.
    expect(new Set(fake.turns.map((turn) => turn.chatId)).size).toBe(1)
  })

  it('keeps its chat and what is typed for it under one key of its own, and carries nothing to a diagram', async () => {
    const { agent, state, world } = practiceTab()
    agent.setDraft('Why two shapes?')
    expect(state().drafts).toEqual({ [TUTORIAL_CHAT]: 'Why two shapes?' })
    expect(agent.currentDraft()).toBe('Why two shapes?')
    await agent.send('What do I do now?')
    expect(Object.keys(state().chats)).toEqual([TUTORIAL_CHAT])
    // Another diagram comes onto the stage and is saved to the workspace: its box is empty.
    world.diagram = 'saved-diagram'
    expect(agent.currentDraft()).toBe('')
    expect(agent.currentChat()).toBeNull()
  })

  it('sends nothing from a tab with no diagram once no tutorial is in hand', async () => {
    const { agent, fake, said } = practiceTab()
    said.inHand = false
    await agent.send('What do I do now?')
    expect(fake.turns).toEqual([])
    expect(agent.currentChat()).toBeNull()
  })

  it('leaves a turn about a diagram of the workspace as it always was, whatever is said of a tutorial', async () => {
    const { agent, fake, world } = practiceTab()
    world.diagram = 'checkout'
    await agent.send('Make these red')
    expect(fake.turns.map((turn) => turn.request)).toEqual([{ diagram: 'checkout', message: 'Make these red', ui: UI }])
  })

  it('knows from the server\'s list whether it takes a turn about a tutorial', async () => {
    const { agent, fake, state } = practiceTab()
    expect(state().tutorials).toBe(false)
    await agent.check()
    expect(state().tutorials).toBe(false)
    fake.harnessAnswer = () => ({ ...HARNESSES, tutorials: true })
    await agent.check(true)
    expect(state().tutorials).toBe(true)
  })

  it('shows a line of the app\'s own where it was said, and sends nothing for it', async () => {
    const { agent, fake, chat } = practiceTab()
    agent.appSays('Task 1 of 9: Zoom in.')
    await agent.send('What do I do now?')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
    agent.appSays('Task 2 of 9: Select Pack.', true)
    expect(chat().said?.map((line) => [line.after, line.text, line.byPerson])).toEqual([
      [0, 'Task 1 of 9: Zoom in.', false],
      [1, 'Task 2 of 9: Select Pack.', true],
    ])
    expect(fake.turns).toHaveLength(1)
  })
})

describe('the harness', () => {
  it('remembers the choice in the browser, and forgets it when the default is chosen again', async () => {
    const { agent, fake, local, state, chat } = setup()
    await agent.check()
    agent.chooseHarness('kiro')
    expect(local.getItem('superglass.agent.harness')).toBe('kiro')
    expect(harnessInUse(state())?.id).toBe('kiro')
    await agent.send('Explain this diagram')
    expect(fake.turns[0].request.harness).toBe('kiro')
    expect(chat().turns[0].harness).toBe('Kiro CLI')

    agent.chooseHarness('claude')
    expect(local.getItem('superglass.agent.harness')).toBeNull()
    agent.chooseHarness('no-such-harness')
    expect(harnessInUse(state())?.id).toBe('claude')

    // The next visit starts with the remembered one; one that is no longer listed falls back to the default.
    const again = setup({ local: memory({ 'superglass.agent.harness': 'codex' }) })
    await again.agent.check()
    expect(harnessInUse(again.state())).toMatchObject({ id: 'codex', installed: false })
    const stale = setup({ local: memory({ 'superglass.agent.harness': 'gone' }) })
    await stale.agent.check()
    expect(harnessInUse(stale.state())?.id).toBe('claude')
  })
})

describe('looking again by itself', () => {
  /** Lets what a look awaits come in: it asks twice, one question after the other. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 12; i++) await Promise.resolve()
  }
  const SIGNED_OUT: AgentHarnessList = { default: 'claude', harnesses: [{ ...HARNESSES.harnesses[0], signedOut: true, note: 'Not signed in yet.' }, ...HARNESSES.harnesses.slice(1)] }

  it('believes that nobody is there only when it is said twice, where the page expects a server (a probe lost while the page was busy)', async () => {
    const { agent, fake, state } = setup()
    // The first probe gave up before the busy page got to its answer; the second is answered.
    Object.defineProperty(fake, 'there', { get: () => fake.probes > 1 })
    await agent.check()
    expect([state().service, fake.probes]).toEqual(['ready', 2])
    expect(harnessInUse(state())?.id).toBe('claude')

    // A server that is not there is asked twice, and then believed.
    const none = setup()
    none.fake.there = false
    await none.agent.check()
    expect([none.state().service, none.fake.probes]).toEqual(['absent', 2])

    // A page that expects no server asks once, when the person asks.
    const plain = setup({ mayAskServer: () => false })
    plain.fake.there = false
    await plain.agent.check(true)
    expect([plain.state().service, plain.fake.probes]).toEqual(['absent', 1])
  })

  it('never looks before the first look, nor while what it found is fresh; it looks once that is half a minute old, a moment after it was asked to', async () => {
    const { agent, fake, time, state } = setup()
    let lists = 0
    fake.harnessAnswer = () => {
      lists += 1
      return HARNESSES
    }
    // Nobody has looked yet: that is the tab's to do, or a view's (`check`).
    agent.lookAgain()
    await time.advance(4 * LOOK_AGAIN_MS)
    expect([state().service, fake.probes, lists]).toEqual(['unknown', 0, 0])

    await agent.check()
    expect(lists).toBe(1)
    // Fresh: however often it is asked, the one look waits until it is due.
    agent.lookAgain()
    agent.lookAgain()
    await time.advance(LOOK_AGAIN_MS - 1)
    await settle()
    expect(lists).toBe(1)
    await time.advance(1)
    await settle()
    expect(lists).toBe(2)
    // Nobody pressed "Check again": the server may answer from what it remembers.
    expect(fake.refreshes).toBe(0)

    // With nobody asking nothing is looked at again, however long the page stays open.
    await time.advance(20 * LOOK_AGAIN_MS)
    await settle()
    expect(lists).toBe(2)
    // Old: the next call has it look, a moment later and not during the call (a component may be drawing).
    agent.lookAgain()
    expect(lists).toBe(2)
    await time.advance(0)
    await settle()
    expect(lists).toBe(3)
  })

  it('looks quietly: nothing says that it is under way, a list that says the same changes nothing, and a sign-out is seen', async () => {
    const { agent, fake, time, state } = setup()
    await agent.check()
    const before = state().harnesses
    const refreshing: boolean[] = []
    let changes = 0
    const stop = agent.store.subscribe((now, was) => {
      refreshing.push(now.refreshing)
      if (now.harnesses !== was.harnesses || now.service !== was.service || now.defaultHarness !== was.defaultHarness) changes += 1
    })
    // The server gives the same agents again, as a new list.
    fake.harnessAnswer = () => structuredClone(HARNESSES)
    await time.advance(LOOK_AGAIN_MS)
    agent.lookAgain()
    await time.advance(0)
    await settle()
    expect(refreshing).not.toContain(true)
    expect(state().harnesses).toBe(before)
    expect(changes).toBe(0)

    // Somebody signed the agent in use out in a terminal meanwhile: the next look says so (check 13 of the chapter's T12).
    fake.harnessAnswer = () => structuredClone(SIGNED_OUT)
    await time.advance(LOOK_AGAIN_MS)
    agent.lookAgain()
    await time.advance(0)
    await settle()
    stop()
    expect(harnessInUse(state())).toMatchObject({ id: 'claude', signedOut: true })
    expect(canAnswer(harnessInUse(state()) ?? { installed: true })).toBe(false)
    expect(changes).toBe(1)
    expect(refreshing).not.toContain(true)

    // A look the person asks for still says that it is under way, and takes the list as the server gives it.
    const again = agent.check(true)
    expect(state().refreshing).toBe(true)
    await again
    expect(state().refreshing).toBe(false)
  })

  it('looks once where a look finds another list, though a control that is drawn again for the answer reads it as the store tells of it', async () => {
    const { agent, fake, time, state } = setup()
    /** Lets an answer that takes a moment come in, and what follows it. */
    const land = async (): Promise<void> => {
      for (let i = 0; i < 3; i++) await settle()
    }
    let lists = 0
    // The server takes a moment to answer, as a real one does: a look ends after the timer that began it has run.
    fake.harnessAnswer = () => {
      lists += 1
      const list = structuredClone(lists === 1 ? HARNESSES : SIGNED_OUT)
      return settle().then(() => list) as never
    }
    await agent.check()
    // The Bottleneck view's card: told by the store that the agents changed, it is drawn again and reads whether
    // an agent can be asked, which has the chat look again (`agentCanBeAsked` of asking.ts).
    let reads = 0
    const stop = agent.store.subscribe((now, was) => {
      if (now.harnesses === was.harnesses) return
      reads += 1
      agent.lookAgain()
    })
    // Somebody signs the agent out in a terminal; half a minute after the first look a read has the chat look.
    await time.advance(LOOK_AGAIN_MS)
    agent.lookAgain()
    await time.advance(0)
    await land()
    expect(harnessInUse(state())).toMatchObject({ id: 'claude', signedOut: true })
    expect([lists, reads]).toEqual([2, 1])
    // The read made as the answer came in was made while that look was still the one under way: no second look
    // follows the first, at once (one did: the look did not yet count as made while the store told of what it
    // found) or later, however long the page stays open with nobody reading.
    await time.advance(0)
    await land()
    expect(lists).toBe(2)
    await time.advance(20 * LOOK_AGAIN_MS)
    await land()
    expect(lists).toBe(2)
    // The person presses a key and the card is drawn again: the answer is old by now, so the chat looks. It finds
    // the same, so nobody is told, nothing is drawn again, and nothing more is looked at.
    agent.lookAgain()
    await time.advance(0)
    await land()
    expect([lists, reads]).toEqual([3, 1])
    await time.advance(20 * LOOK_AGAIN_MS)
    await land()
    expect(lists).toBe(3)
    stop()
  })

  it('counts a look that ended since it was asked to look as the look it was asked for: none follows a "Check again" at once, nor a look that was under way', async () => {
    const { agent, fake, time } = setup()
    let lists = 0
    fake.harnessAnswer = () => {
      lists += 1
      return HARNESSES
    }
    await agent.check()
    // A read arms the look for when the answer is half a minute old. A second before that the person presses
    // "Check again": the look that was armed is made by then, and does not follow it a second later.
    agent.lookAgain()
    await time.advance(LOOK_AGAIN_MS - 1000)
    await agent.check(true)
    expect(lists).toBe(2)
    await time.advance(1000)
    await settle()
    expect(lists).toBe(2)

    // A read while a look is under way (the answer it reads is old by then): the look under way is the one it
    // asks for, also when that look ends before the moment the read armed comes.
    await time.advance(LOOK_AGAIN_MS)
    const underWay = agent.check(true)
    agent.lookAgain()
    await underWay
    expect(lists).toBe(3)
    await time.advance(0)
    await settle()
    expect(lists).toBe(3)
    // And the next read is of that look: it arms one for half a minute after it.
    agent.lookAgain()
    await time.advance(LOOK_AGAIN_MS - 1)
    await settle()
    expect(lists).toBe(3)
    await time.advance(1)
    await settle()
    expect(lists).toBe(4)
  })

  it('makes a look that found no server again soon once the app is in touch with one: that look was lost', async () => {
    const world = { seen: false }
    const { agent, fake, time, state } = setup({ serverSeen: () => world.seen })
    fake.there = false
    await agent.check()
    expect(state().service).toBe('absent')
    const asked = fake.probes
    // The app is in touch with no server: what was found stands for half a minute, as anything found does.
    agent.lookAgain()
    await time.advance(LOOK_LOST_MS)
    await settle()
    expect(fake.probes).toBe(asked)
    // It has found its server (the diagram came from it): the look is due three seconds after the lost one.
    world.seen = true
    fake.there = true
    agent.lookAgain()
    await time.advance(0)
    await settle()
    expect(state().service).toBe('ready')
    expect(LOOK_LOST_MS).toBeLessThan(LOOK_AGAIN_MS)
  })

  it('asks nothing of a page that may not ask a server, and leaves what is known alone, until a look the person asked for has found one', async () => {
    const { agent, fake, time, state } = setup({ mayAskServer: () => false })
    await agent.check()
    expect([state().service, fake.probes]).toEqual(['absent', 0])
    await time.advance(LOOK_AGAIN_MS)
    agent.lookAgain()
    await time.advance(0)
    await settle()
    expect([state().service, fake.probes]).toEqual(['absent', 0])
    // The person presses "Check again" and a server is there: from then on it may be asked again.
    await agent.check(true)
    expect([state().service, fake.probes]).toEqual(['ready', 1])
    await time.advance(LOOK_AGAIN_MS)
    agent.lookAgain()
    await time.advance(0)
    await settle()
    expect([state().service, fake.probes]).toEqual(['ready', 2])
  })

  it('has the server look again when the agent could not finish a turn it took: somebody may have signed out of it', async () => {
    const { agent, fake, chat, state } = setup()
    await agent.check()
    await agent.send('Explain this diagram')
    // Signed out in a terminal while the page was open: the list here still says that it can answer.
    fake.harnessAnswer = () => structuredClone(SIGNED_OUT)
    fake.emit(chat().chatId, { type: 'error', turn: '1', message: 'Claude Code exited with code 1.' }, { type: 'done', turn: '1', ok: false, stopped: false })
    await settle()
    expect(fake.refreshes).toBe(1)
    expect(harnessInUse(state())).toMatchObject({ id: 'claude', signedOut: true })

    // A turn that was stopped, and one that was answered by an agent that is signed in, ask for nothing.
    const calm = setup()
    await calm.agent.check()
    await calm.agent.send('Explain this diagram')
    calm.fake.emit(calm.chat().chatId, { type: 'done', turn: '1', ok: false, stopped: true })
    await calm.agent.send('And now?')
    calm.fake.emit(calm.chat().chatId, { type: 'text', turn: '2', delta: 'Three layers.' }, { type: 'done', turn: '2', ok: true, stopped: false })
    await settle()
    expect(calm.chat().turns.map((turn) => turn.status)).toEqual(['stopped', 'done'])
    expect(calm.fake.refreshes).toBe(0)
  })
})
