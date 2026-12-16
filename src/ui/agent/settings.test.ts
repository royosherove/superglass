import { afterEach, describe, expect, it } from 'vitest'
import { AgentApiError, createAgentClient, parseChatRecord, parseHarnessList } from '../../remote/agent'
import type { AgentChatRecord, AgentClient, AgentEvent, AgentHarnessList, AgentStreamSignal, AgentTurnRequest } from '../../remote/agent'
import { applyEvent, beginTurn, chatFromRecord, conversationText, emptyChat, turnAccepted, turnAnsweredBy } from './chat'
import { answering, canAnswer, createAgent, effortInUse, modelInUse } from './store'
import type { Agent, AgentDeps } from './store'
import { answeredBy, cannotAnswerLine, cannotAnswerWords, effortWords, SET_IT_UP, SET_IT_UP_DOES } from './words'

/**
 * The agent, its model and its effort (docs/agent.md, "Choosing the agent, the model and the effort"), without a
 * browser: what the server's list says a person may choose, the choice kept for each agent by itself, what a
 * turn's request names, what a turn remembers of it, and the words for all of it.
 */

const MODELS = [
  { id: 'fable', name: 'Fable' },
  { id: 'opus', name: 'Opus' },
  { id: 'sonnet', name: 'Sonnet' },
]
const EFFORTS = [
  { id: 'low', name: 'Low' },
  { id: 'high', name: 'High' },
  { id: 'xhigh', name: 'Extra high' },
]

const HARNESSES: AgentHarnessList = {
  default: 'claude',
  harnesses: [
    { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.330', models: MODELS, efforts: EFFORTS },
    { id: 'mine', name: 'My agent', installed: true, models: [{ id: 'small', name: 'Small' }, { id: 'opus', name: 'Their Opus' }] },
    { id: 'kiro', name: 'Kiro CLI', installed: true },
  ],
}

const UI = { selection: { shapes: [], connectors: [] }, shown: null, activeLayer: 'l1', openDiagram: null, viewMode: '3d' as const, focusLayers: [] }

function fakeApi() {
  const fake = {
    list: HARNESSES,
    turns: [] as AgentTurnRequest[],
    refuse: null as AgentApiError | null,
    records: new Map<string, AgentChatRecord>(),
    streams: new Map<string, { onEvent: (e: AgentEvent) => void; onSignal: (s: AgentStreamSignal) => void }>(),
    checks: 0,
    /** When set, the server takes this long over its list: it answers once this resolves. */
    hold: null as Promise<void> | null,
    n: 0,
  }
  const api: AgentClient = {
    serverIsThere: async () => true,
    harnesses: async () => {
      fake.checks += 1
      if (fake.hold) await fake.hold
      return fake.list
    },
    startTurn: async (chatId, request) => {
      fake.turns.push(request)
      if (fake.refuse) throw fake.refuse
      fake.n += 1
      return { chatId, turn: String(fake.n) }
    },
    stopTurn: async () => {},
    chat: async (chatId) => fake.records.get(chatId) ?? null,
    forgetChat: async () => {},
    chats: async () => null,
    forgetChats: async () => 0,
    events: (chatId, onEvent, onSignal) => {
      fake.streams.set(chatId, { onEvent, onSignal: onSignal ?? (() => {}) })
      return () => {}
    },
  }
  return { fake, api }
}

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

const agents: Agent[] = []
afterEach(() => {
  for (const agent of agents.splice(0)) agent.dispose()
})

function setup(local = memory(), list: AgentHarnessList = HARNESSES) {
  const { fake, api } = fakeApi()
  fake.list = list
  const said: string[] = []
  const deps: AgentDeps = {
    api,
    now: () => 1000,
    diagramId: () => 'checkout',
    uiContext: () => UI,
    mayAskServer: () => true,
    exampleOnStage: () => false,
    saveToWorkspace: async () => 'checkout',
    session: memory(),
    local,
    setTimeout: () => 0,
    clearTimeout: () => {},
    notify: (text) => void said.push(text),
  }
  const agent = createAgent(deps)
  agents.push(agent)
  const state = agent.store.getState
  const chat = () => state().chats.checkout
  return { agent, fake, local, said, state, chat }
}

describe('what the server says a person may choose', () => {
  it('reads each agent\'s models and efforts, tolerantly', () => {
    const list = parseHarnessList({
      default: 'claude',
      harnesses: [
        { id: 'claude', name: 'Claude Code', installed: true, models: [...MODELS, { id: 'opus', name: 'Again' }, { name: 'no id' }, 7, { id: 'bare' }], efforts: EFFORTS },
        { id: 'kiro', name: 'Kiro CLI', installed: true, models: [], efforts: 'none' },
      ],
    })
    expect(list.harnesses[0].models).toEqual([...MODELS, { id: 'bare', name: 'bare' }])
    expect(list.harnesses[0].efforts).toEqual(EFFORTS)
    // No list, or an empty one, is no choice: the chat shows no select for it.
    expect(list.harnesses[1]).toEqual({ id: 'kiro', name: 'Kiro CLI', installed: true })
  })

  it('a turn\'s request names the model and the effort by id, and a refusal keeps the server\'s word for it', async () => {
    const calls: Array<{ body: unknown }> = []
    let refuse = false
    const fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ body: JSON.parse(String(init?.body)) })
      return refuse
        ? new Response(JSON.stringify({ error: 'Claude Code has no model called "gpt-9".', code: 'unknown-model', harness: 'claude' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
        : new Response(JSON.stringify({ chatId: 'c1', turn: 1 }), { status: 202, headers: { 'Content-Type': 'application/json' } })
    }) as typeof globalThis.fetch
    const client = createAgentClient({ fetch })
    await client.startTurn('c1', { diagram: 'd', message: 'm', harness: 'claude', model: 'opus', effort: 'high' })
    expect(calls[0].body).toEqual({ diagram: 'd', message: 'm', harness: 'claude', model: 'opus', effort: 'high' })
    refuse = true
    const failure = (await client.startTurn('c1', { diagram: 'd', message: 'm', harness: 'claude', model: 'gpt-9' }).catch((e: unknown) => e)) as AgentApiError
    expect(failure).toMatchObject({ reason: 'refused', status: 400, code: 'unknown-model', message: 'Claude Code has no model called "gpt-9".' })
  })

  it('reads what a turn was asked with out of the chat the server remembers', () => {
    const record = parseChatRecord('c1', {
      chatId: 'c1',
      diagram: 'checkout',
      harness: 'claude',
      running: null,
      turns: [
        { turn: 1, message: 'a', text: 'A.', done: true, ok: true, harness: 'claude', harnessName: 'Claude Code', model: 'opus', modelName: 'Opus', effort: 'xhigh', effortName: 'Extra high' },
        { turn: 2, message: 'b', text: 'B.', done: true, ok: true, harness: 'claude', harnessName: 'Claude Code' },
        // A server from before the names: nothing is made up.
        { turn: 3, message: 'c', text: 'C.', done: true, ok: true, harness: 'claude' },
      ],
    })
    expect(record.turns.map((turn) => [turn.harness, turn.model, turn.effort])).toEqual([
      ['Claude Code', 'Opus', 'Extra high'],
      ['Claude Code', undefined, undefined],
      [undefined, undefined, undefined],
    ])
    const chat = chatFromRecord(record, 'checkout', 0)
    expect(chat.turns.map(turnAnsweredBy)).toEqual(['Claude Code · Opus · extra high effort', 'Claude Code, as it is set up', 'claude, as it is set up'])
  })
})

describe('the words for what answers', () => {
  it('reads at a glance', () => {
    expect(answeredBy('Claude Code', 'Opus', 'High')).toBe('Claude Code · Opus · high effort')
    expect(answeredBy('Claude Code', null, null)).toBe('Claude Code, as it is set up')
    expect(answeredBy('Claude Code', 'Opus', null)).toBe('Claude Code · Opus')
    expect(answeredBy('Claude Code', null, 'Extra high')).toBe('Claude Code · extra high effort')
    expect(effortWords('Max')).toBe('max effort')
    // An abbreviation keeps its capitals; a model's name is never touched.
    expect(effortWords('XL')).toBe('XL effort')
    expect(answeredBy('My agent', 'GPT 5.2', 'XL')).toBe('My agent · GPT 5.2 · XL effort')
  })

  it('an agent that cannot answer is not said to: short words, and the reason is left to the sentence that has the way out', () => {
    expect(cannotAnswerWords('Kiro CLI')).toBe('Kiro CLI cannot answer yet')
    // The line of an empty chat says the same and where another agent is chosen: it names no model and no effort.
    expect(cannotAnswerLine('Kiro CLI')).toBe('Kiro CLI cannot answer yet. Change the agent above.')
    expect(cannotAnswerLine('Claude Code')).toBe('Claude Code cannot answer yet. Change the agent above.')
  })

  it('the button after those words says "Set it up" with the ellipsis of a command that opens a window, and where it leads in one sentence', () => {
    expect(SET_IT_UP).toBe('Set it up…')
    expect(SET_IT_UP_DOES).toBe('Opens Settings at Connections: the commands to run in a terminal, each with a button that copies it.')
    expect(SET_IT_UP_DOES.length).toBeLessThanOrEqual(120)
  })
})

describe('an agent that cannot answer as things stand', () => {
  const NOTE = 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.'

  it('is one that is not installed, or one that says nobody is signed in; a note alone does not say so', () => {
    expect(canAnswer({ installed: true })).toBe(true)
    expect(canAnswer({ installed: false })).toBe(false)
    expect(canAnswer({ installed: true, signedOut: true })).toBe(false)
    const list = parseHarnessList({
      default: 'claude',
      harnesses: [
        { id: 'claude', name: 'Claude Code', installed: true },
        { id: 'kiro', name: 'Kiro CLI', installed: true, note: NOTE, signedOut: true },
        // A recipe that was never tried has a note too, and may well answer.
        { id: 'codex', name: 'Codex CLI', installed: true, note: 'This recipe was written from the documentation and has not been tried on a real installation.' },
        // Only the server's own `true` counts, and only for a program that is there.
        { id: 'gemini', name: 'Gemini CLI', installed: true, signedOut: 'yes' },
        { id: 'gone', name: 'Gone', installed: false, signedOut: true },
      ],
    })
    expect(list.harnesses.map((harness) => [harness.id, harness.signedOut ?? null, canAnswer(harness)])).toEqual([
      ['claude', null, true],
      ['kiro', true, false],
      ['codex', null, true],
      ['gemini', null, true],
      ['gone', null, false],
    ])
  })

  it('once it has answered, the server is asked to look again: somebody signed in since', async () => {
    const signedOut: AgentHarnessList = { default: 'kiro', harnesses: [{ id: 'kiro', name: 'Kiro CLI', installed: true, note: NOTE, signedOut: true }, HARNESSES.harnesses[0]] }
    const { agent, fake, chat, state } = setup(memory(), signedOut)
    await agent.check()
    expect(canAnswer(answering(state())?.harness ?? { installed: false })).toBe(false)
    // The person signs in in a terminal and tries again, as the note says.
    fake.list = { default: 'kiro', harnesses: [{ id: 'kiro', name: 'Kiro CLI', installed: true }, HARNESSES.harnesses[0]] }
    await agent.send('Hello')
    expect(fake.checks).toBe(1)
    // Nobody asks here but the store itself: the answers of the fake server are a few turns of the event loop away.
    const settled = async (): Promise<void> => {
      for (let i = 0; i < 20; i++) await Promise.resolve()
    }
    fake.streams.get(chat().chatId)?.onEvent({ type: 'text', turn: '1', delta: 'Hello.' })
    fake.streams.get(chat().chatId)?.onEvent({ type: 'done', turn: '1', ok: true, stopped: false })
    await settled()
    expect(fake.checks).toBe(2)
    expect(answering(state())?.harness).toEqual({ id: 'kiro', name: 'Kiro CLI', installed: true })
    expect(canAnswer(answering(state())?.harness ?? { installed: false })).toBe(true)

    // An agent that could answer all along is not looked at again after each answer.
    await agent.send('And again')
    fake.streams.get(chat().chatId)?.onEvent({ type: 'done', turn: '2', ok: true, stopped: false })
    await settled()
    expect(fake.checks).toBe(2)
  })
})

describe('choosing the model and the effort', () => {
  it('starts as it is set up, and a turn then names neither', async () => {
    const { agent, fake, state, chat } = setup()
    await agent.check()
    expect(modelInUse(state())).toBeNull()
    expect(effortInUse(state())).toBeNull()
    expect(answering(state())).toMatchObject({ harness: { id: 'claude' }, model: null, effort: null })
    await agent.send('Hello')
    expect(fake.turns[0]).toEqual({ diagram: 'checkout', message: 'Hello', harness: 'claude', ui: UI })
    expect(chat().turns[0]).toMatchObject({ harness: 'Claude Code', model: null, effort: null })
    expect(turnAnsweredBy(chat().turns[0])).toBe('Claude Code, as it is set up')
  })

  it('a chosen model and effort travel with the turn by id, and the turn keeps their names', async () => {
    const { agent, fake, state, chat } = setup()
    await agent.check()
    agent.chooseModel('opus')
    agent.chooseEffort('xhigh')
    expect(modelInUse(state())).toBe(MODELS[1])
    expect(effortInUse(state())).toBe(EFFORTS[2])
    await agent.send('Hello')
    expect(fake.turns[0]).toEqual({ diagram: 'checkout', message: 'Hello', harness: 'claude', model: 'opus', effort: 'xhigh', ui: UI })
    expect(chat().turns[0]).toMatchObject({ harness: 'Claude Code', model: 'Opus', effort: 'Extra high' })
    expect(turnAnsweredBy(chat().turns[0])).toBe('Claude Code · Opus · extra high effort')

    // Back to "as it is set up" for the model alone: the effort stays.
    fake.streams.get(chat().chatId)?.onEvent({ type: 'done', turn: '1', ok: true, stopped: false })
    agent.chooseModel(null)
    await agent.send('Again')
    expect(fake.turns[1]).toEqual({ diagram: 'checkout', message: 'Again', harness: 'claude', effort: 'xhigh', ui: UI })
    // The first turn says what it was asked with, whatever is chosen now.
    expect(chat().turns.map(turnAnsweredBy)).toEqual(['Claude Code · Opus · extra high effort', 'Claude Code · extra high effort'])
  })

  it('the lists stay while the server is asked again: they are never empty on the way, and a choice made meanwhile is kept', async () => {
    const { agent, fake, state } = setup()
    await agent.check()
    const lists: number[] = []
    const stop = agent.store.subscribe((s) => lists.push(s.harnesses.length))
    let answer: () => void = () => {}
    fake.hold = new Promise<void>((resolve) => (answer = resolve))
    const asked = agent.check(true)
    expect(state().refreshing).toBe(true)
    // The question is on its way: the lists are what they were, and are chosen from.
    agent.chooseModel('opus')
    agent.chooseEffort('high')
    expect(state().harnesses.map((harness) => harness.id)).toEqual(['claude', 'mine', 'kiro'])
    expect([modelInUse(state())?.name, effortInUse(state())?.name]).toEqual(['Opus', 'High'])
    // The answer is a new list of the same agents.
    fake.list = structuredClone(HARNESSES)
    answer()
    await asked
    stop()
    expect(state().refreshing).toBe(false)
    expect(state().service).toBe('ready')
    expect(lists.length).toBeGreaterThan(2)
    expect(lists.every((n) => n === 3)).toBe(true)
    expect(state().harnesses[0]).not.toBe(HARNESSES.harnesses[0])
    expect([modelInUse(state())?.id, effortInUse(state())?.id]).toEqual(['opus', 'high'])
  })

  it('an id that is not on the agent\'s list changes nothing', async () => {
    const { agent, state, local } = setup()
    await agent.check()
    agent.chooseModel('gpt-9')
    agent.chooseEffort('--dangerously-skip-permissions')
    expect(state().modelChoices).toEqual({})
    expect(state().effortChoices).toEqual({})
    expect(local.data.size).toBe(0)
  })

  it('is each agent\'s own, and is remembered in the browser as the agent is', async () => {
    const local = memory()
    const first = setup(local)
    await first.agent.check()
    first.agent.chooseModel('sonnet')
    first.agent.chooseEffort('low')
    first.agent.chooseHarness('mine')
    // Another agent starts as it is set up: Claude Code's choice is not its choice.
    expect(modelInUse(first.state())).toBeNull()
    first.agent.chooseModel('opus')
    expect(modelInUse(first.state())).toEqual({ id: 'opus', name: 'Their Opus' })
    // It has no list of efforts, so there is nothing to choose and nothing is kept.
    first.agent.chooseEffort('low')
    expect(first.state().effortChoices).toEqual({ claude: 'low' })
    expect(JSON.parse(local.data.get('superglass.agent.model') ?? '')).toEqual({ claude: 'sonnet', mine: 'opus' })
    expect(JSON.parse(local.data.get('superglass.agent.effort') ?? '')).toEqual({ claude: 'low' })
    expect(local.data.get('superglass.agent.harness')).toBe('mine')

    // After a reload: the agent, and each agent's own model and effort.
    const again = setup(local)
    await again.agent.check()
    expect(answering(again.state())).toMatchObject({ harness: { id: 'mine' }, model: { id: 'opus', name: 'Their Opus' }, effort: null })
    again.agent.chooseHarness('claude')
    expect(answering(again.state())).toMatchObject({ harness: { id: 'claude' }, model: { id: 'sonnet' }, effort: { id: 'low' } })
    await again.agent.send('Hello')
    expect(again.fake.turns[0]).toMatchObject({ harness: 'claude', model: 'sonnet', effort: 'low' })
    // Nothing was said: every choice is still on its list.
    expect(again.said).toEqual([])

    // "As it is set up" for both forgets the entry, and the last entry takes the key with it.
    again.agent.chooseEffort(null)
    expect(local.data.has('superglass.agent.effort')).toBe(false)
  })

  it('an option that is gone from the list falls back to "as it is set up" and says so once', async () => {
    const local = memory({ 'superglass.agent.model': JSON.stringify({ claude: 'claude-opus-4-7', mine: 'small', gone: 'x' }), 'superglass.agent.effort': JSON.stringify({ claude: 'max' }) })
    const { agent, fake, said, state } = setup(local)
    await agent.check()
    expect(said).toEqual([
      'Claude Code no longer has the model "claude-opus-4-7" on its list, so its model is as it is set up again.',
      'Claude Code no longer has the effort "max" on its list, so its effort is as it is set up again.',
    ])
    expect(state().announcement.text).toBe(said[1])
    expect(answering(state())).toMatchObject({ harness: { id: 'claude' }, model: null, effort: null })
    // What is still on a list stays, and so does the choice for an agent that is not on the server's list now.
    expect(state().modelChoices).toEqual({ mine: 'small', gone: 'x' })
    expect(JSON.parse(local.data.get('superglass.agent.model') ?? '')).toEqual({ mine: 'small', gone: 'x' })
    expect(local.data.has('superglass.agent.effort')).toBe(false)
    await agent.send('Hello')
    expect(fake.turns[0]).toEqual({ diagram: 'checkout', message: 'Hello', harness: 'claude', ui: UI })

    // Looking again says nothing more.
    await agent.check(true)
    expect(said).toHaveLength(2)
  })

  it('a choice the server refuses makes the chat look at the list again', async () => {
    const { agent, fake, said, chat, state } = setup()
    await agent.check()
    agent.chooseModel('opus')
    // The file on the server changed since the list was read: the model is gone there.
    fake.list = { ...HARNESSES, harnesses: [{ ...HARNESSES.harnesses[0], models: [MODELS[0]] }, ...HARNESSES.harnesses.slice(1)] }
    fake.refuse = new AgentApiError('refused', 'Claude Code has no model called "opus". Its models are fable. Or leave "model" out and it answers with the model it is set up with.', 400, 'unknown-model')
    await agent.send('Hello')
    expect(chat().turns[0]).toMatchObject({ status: 'failed', error: fake.refuse.message })
    await Promise.resolve()
    await Promise.resolve()
    await agent.check()
    expect(fake.checks).toBeGreaterThan(1)
    expect(said).toEqual(['Claude Code no longer has the model "opus" on its list, so its model is as it is set up again.'])
    expect(modelInUse(state())).toBeNull()
  })

  it('an agent whose id is a word every object has ("constructor") has no choice until one is made', async () => {
    // `agent.json` may give a harness this id (lower-case letters), and a plain object answers it with something
    // it inherited: that is nobody's choice, so there is nothing to fall back from and nothing to say.
    const list: AgentHarnessList = { default: 'constructor', harnesses: [{ id: 'constructor', name: 'Builder', installed: true, models: [{ id: 'small', name: 'Small' }], efforts: [{ id: 'low', name: 'Low' }] }] }
    const { agent, fake, local, said, state } = setup(memory(), list)
    await agent.check()
    await agent.check(true)
    await agent.check(true)
    expect(said).toEqual([])
    expect(state().announcement.n).toBe(0)
    expect(answering(state())).toMatchObject({ harness: { id: 'constructor' }, model: null, effort: null })
    await agent.send('Hello')
    expect(fake.turns[0]).toEqual({ diagram: 'checkout', message: 'Hello', harness: 'constructor', ui: UI })

    // A choice made for it is kept as any agent's is, and one that goes from its list is said once.
    agent.chooseModel('small')
    agent.chooseEffort('low')
    expect(answering(state())).toMatchObject({ model: { id: 'small' }, effort: { id: 'low' } })
    expect(JSON.parse(local.data.get('superglass.agent.model') ?? '')).toEqual({ constructor: 'small' })
    fake.list = { default: 'constructor', harnesses: [{ ...list.harnesses[0], models: [{ id: 'large', name: 'Large' }] }] }
    await agent.check(true)
    await agent.check(true)
    expect(said).toEqual(['Builder no longer has the model "small" on its list, so its model is as it is set up again.'])
    expect(answering(state())).toMatchObject({ model: null, effort: { id: 'low' } })
    expect(local.data.has('superglass.agent.model')).toBe(false)
  })

  it('saved choices that are not what they should be are dropped', async () => {
    const { agent, state } = setup(memory({ 'superglass.agent.model': '["opus"]', 'superglass.agent.effort': '{"claude": 7, "mine": "", "kiro": "low"}' }))
    await agent.check()
    expect(state().modelChoices).toEqual({})
    // Kiro CLI is on the list and offers no effort: its choice is gone, and said.
    expect(state().effortChoices).toEqual({})
  })
})

describe('what answered, on each turn', () => {
  const done = (chat: ReturnType<typeof emptyChat>, turn: string, text: string) =>
    [
      { type: 'text' as const, turn, delta: text },
      { type: 'done' as const, turn, ok: true, stopped: false },
    ].reduce((c, event) => applyEvent(c, event, 1000), chat)

  it('a turn keeps the names it was asked with', () => {
    const chat = beginTurn(emptyChat('c1', 'checkout'), 'Hello', 500, 'Claude Code', 'Opus', 'High')
    expect(chat.turns[0]).toMatchObject({ harness: 'Claude Code', model: 'Opus', effort: 'High' })
    expect(turnAnsweredBy(chat.turns[0])).toBe('Claude Code · Opus · high effort')
    // A turn that was started elsewhere and is only followed does not say what it does not know.
    const followed = applyEvent(emptyChat('c1', 'checkout'), { type: 'text', turn: '7', delta: 'Hi' }, 1000)
    expect(followed.turns[0]).toMatchObject({ harness: null, model: null, effort: null })
    expect(turnAnsweredBy(followed.turns[0])).toBeNull()
  })

  it('"Copy the conversation" says what answered each message', () => {
    let chat = beginTurn(emptyChat('c1', 'checkout'), 'Explain this', 500, 'Claude Code', 'Opus', 'High')
    chat = done(turnAccepted(chat, chat.turns[0].key, '1'), '1', 'It is a checkout.')
    chat = beginTurn(chat, 'And now?', 900, 'Claude Code', 'Sonnet', null)
    chat = done(turnAccepted(chat, chat.turns[1].key, '2'), '2', '- one\n- two')
    chat = beginTurn(chat, 'Once more', 1200, 'Kiro CLI')
    chat = done(turnAccepted(chat, chat.turns[2].key, '3'), '3', 'Done.')
    expect(conversationText(chat)).toBe(
      [
        'You: Explain this',
        'Agent (Claude Code · Opus · high effort): It is a checkout.',
        'You: And now?',
        'Agent (Claude Code · Sonnet):\n- one\n- two',
        'You: Once more',
        'Agent (Kiro CLI, as it is set up): Done.',
      ].join('\n\n'),
    )
  })
})
