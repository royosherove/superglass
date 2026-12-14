import { afterEach } from 'vitest'
import { AgentApiError } from '../../../remote/agent'
import type { AgentChatHead, AgentChatList, AgentChatRecord, AgentClient, AgentEvent, AgentHarnessList, AgentStreamSignal, AgentTurnRequest } from '../../../remote/agent'
import { createAgent } from '../store'
import type { Agent, AgentDeps } from '../store'

/**
 * The server's agent service as a test drives it by hand, and the chat's store on it: one place for the tests
 * of the store and of the chat history.
 */

export const HARNESSES: AgentHarnessList = {
  default: 'claude',
  harnesses: [
    { id: 'claude', name: 'Claude Code', installed: true, version: '2.0.31' },
    { id: 'kiro', name: 'Kiro CLI', installed: true },
    { id: 'codex', name: 'Codex CLI', installed: false, note: 'Install it with npm.' },
  ],
}

export const UI = { selection: { shapes: ['n1', 'n2'], connectors: [] }, shown: null, activeLayer: 'l1', openDiagram: null, viewMode: '3d' as const, focusLayers: [] }

/** A fake of the server's agent service that a test drives by hand. */
export function fakeApi() {
  const fake = {
    there: true,
    harnessAnswer: (() => HARNESSES) as () => AgentHarnessList,
    startAnswer: null as null | (() => { chatId: string; turn: string }),
    records: new Map<string, AgentChatRecord>(),
    turns: [] as Array<{ chatId: string; request: AgentTurnRequest }>,
    stops: [] as string[],
    forgotten: [] as string[],
    /** Every time the delete of all kept chats was asked for. */
    forgotAll: 0,
    /** What the server lists as kept; null for a server that has no such list. */
    kept: null as AgentChatList | null,
    /** Every time the list of kept chats was asked for. */
    lists: 0,
    asked: [] as string[],
    refreshes: 0,
    probes: 0,
    /** True while the server gives no answer before the page stops waiting for one: nothing says that it is not there. */
    silent: false,
    /** True while the server does not answer when asked for a chat. */
    down: false,
    /** True while the server cannot delete a chat. The client's delete ends quietly all the same, as the real one does. */
    cannotDelete: false,
    /** When set, the server takes this long over a message: it answers once this resolves. */
    slow: null as Promise<void> | null,
    /** When set, the server takes this long to say how a chat stands: it answers once this resolves. */
    pondering: null as Promise<void> | null,
    /** When set, the server takes this long over the list of kept chats. */
    listing: null as Promise<void> | null,
    /** Every time a chat's stream was opened. */
    opens: [] as string[],
    said: [] as string[],
    streams: new Map<string, { onEvent: (e: AgentEvent) => void; onSignal: (s: AgentStreamSignal) => void; closed: boolean }>(),
    n: 0,
    /** Sends events to whoever follows the chat. */
    emit(chatId: string, ...events: AgentEvent[]) {
      const stream = fake.streams.get(chatId)
      if (!stream || stream.closed) throw new Error(`Nobody is following ${chatId}`)
      for (const event of events) stream.onEvent(event)
    },
    signal(chatId: string, signal: AgentStreamSignal) {
      fake.streams.get(chatId)?.onSignal(signal)
    },
  }
  const api: AgentClient = {
    serverIsThere: async () => {
      fake.probes += 1
      return fake.there && !fake.silent
    },
    serverAnswers: async () => {
      fake.probes += 1
      return fake.silent ? 'no-answer' : fake.there ? 'there' : 'not-there'
    },
    harnesses: async (refresh) => {
      if (refresh) fake.refreshes += 1
      return fake.harnessAnswer()
    },
    startTurn: async (chatId, request) => {
      fake.turns.push({ chatId, request })
      if (fake.slow) await fake.slow
      if (fake.startAnswer) return fake.startAnswer()
      fake.n += 1
      return { chatId, turn: String(fake.n) }
    },
    stopTurn: async (chatId) => {
      fake.stops.push(chatId)
    },
    chat: async (chatId) => {
      fake.asked.push(chatId)
      if (fake.pondering) await fake.pondering
      if (fake.down) throw new AgentApiError('no-server', 'The local Superglass server is not answering.')
      return fake.records.get(chatId) ?? null
    },
    forgetChat: async (chatId) => {
      fake.forgotten.push(chatId)
      if (fake.down || fake.cannotDelete) return
      if (fake.kept) fake.kept = { ...fake.kept, chats: fake.kept.chats.filter((chat) => chat.chatId !== chatId) }
    },
    chats: async () => {
      fake.lists += 1
      if (fake.listing) await fake.listing
      if (fake.down) throw new AgentApiError('no-server', 'The local Superglass server is not answering.')
      return fake.kept
    },
    forgetChats: async () => {
      fake.forgotAll += 1
      if (fake.down || fake.cannotDelete || !fake.kept) return 0
      const went = fake.kept.chats.length
      fake.kept = { ...fake.kept, chats: [] }
      return went
    },
    events: (chatId, onEvent, onSignal) => {
      const stream = { onEvent, onSignal: onSignal ?? (() => {}), closed: false }
      fake.opens.push(chatId)
      fake.streams.set(chatId, stream)
      stream.onSignal({ type: 'open' })
      return () => {
        stream.closed = true
      }
    },
  }
  return { fake, api }
}

export function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

/** Timers a test fires by hand. */
export function clock() {
  let now = 10_000
  let ids = 0
  const pending = new Map<number, { at: number; fn: () => void }>()
  return {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      ids += 1
      pending.set(ids, { at: now + ms, fn })
      return ids
    },
    clearTimeout: (handle: unknown) => void pending.delete(handle as number),
    /** Moves time on and runs what came due, in order. */
    async advance(ms: number) {
      const until = now + ms
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        pending.delete(due[0])
        now = due[1].at
        due[1].fn()
        await Promise.resolve()
        await Promise.resolve()
      }
      now = until
    },
  }
}

const agents: Agent[] = []
afterEach(() => {
  for (const agent of agents.splice(0)) agent.dispose()
})

export function setup(overrides: Partial<AgentDeps> = {}) {
  const { fake, api } = fakeApi()
  const time = clock()
  const session = memory()
  const local = memory()
  const world = { diagram: 'checkout' as string | null }
  const agent = createAgent({
    api,
    now: time.now,
    diagramId: () => world.diagram,
    uiContext: () => UI,
    mayAskServer: () => true,
    exampleOnStage: () => false,
    saveToWorkspace: async () => {
      world.diagram = 'saved-diagram'
      return 'saved-diagram'
    },
    session,
    local,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    notify: (text) => void fake.said.push(text),
    ...overrides,
  })
  agents.push(agent)
  const chat = () => agent.currentChat()!
  return { agent, api, fake, time, session, local, world, chat, state: agent.store.getState }
}

/** A chat of one finished turn as the server keeps it. */
export function keptRecord(chatId: string, over: Partial<AgentChatRecord> = {}): AgentChatRecord {
  return {
    chatId,
    diagram: 'checkout',
    harness: 'Claude Code',
    running: null,
    turns: [{ turn: '1', message: 'Explain this diagram', parts: [{ type: 'text', text: 'It is a checkout.' }], error: null, done: true, ok: true, stopped: false }],
    ...over,
  }
}

/** A kept chat as the server's list says it. */
export function keptHead(chatId: string, over: Partial<AgentChatHead> = {}): AgentChatHead {
  return { chatId, diagram: 'checkout', diagramName: 'Checkout', first: `About ${chatId}`, startedAt: '2026-11-25T07:00:00.000Z', endedAt: '2026-11-25T07:10:00.000Z', turns: 2, harnessName: 'Claude Code', running: false, ...over }
}

/** The same list from a server that keeps chats. */
export const KEEPING: AgentHarnessList = { ...HARNESSES, keepsChats: true }

/** What the server says Claude Code is given in a folder of the person's. */
export const CLAUDE_FOLDER_NOTE = 'Claude Code is given tools that read files and none that changes one or runs a command. This was written from its documentation: nobody has tried it with a whole turn yet.'

/** The same list from a server that keeps chats and starts the agent in a folder a message names: for the cases of the folder alone. */
export const TAKING_FOLDERS: AgentHarnessList = {
  ...KEEPING,
  folders: true,
  harnesses: KEEPING.harnesses.map((harness) => (harness.id === 'claude' ? { ...harness, folderNote: CLAUDE_FOLDER_NOTE } : harness)),
}

/** The same list from a server that keeps chats and takes pictures with a message: for the cases of the pictures alone. */
export const TAKING_PICTURES: AgentHarnessList = { ...KEEPING, pictures: true }
