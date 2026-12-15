import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentClient } from '../../remote/agent'
import { forgetServer, pageHealth } from '../../remote/health'
import { createAgent, harnessInUse, LOOK_AGAIN_MS, LOOK_LOST_MS } from './store'
import type { Agent, AgentDeps, AgentService } from './store'
import { HARNESSES, memory, UI } from './testing/fakeAgent'

/**
 * The chat where the page stopped waiting for its server (docs/ARCHITECTURE.md §4.16): a browser gives one
 * address a few connections, and with the app open in many tabs a question of the chat can wait for one until the
 * chat gives up. That is no answer, and the chat says that it waits, never that no server is running; it looks
 * again by itself while the page is seen, and is back with no press once it gets through.
 *
 * Tried on the chat's real client over a stand-in for `fetch` that never answers but obeys its signal, with the
 * clock in the test's hands: what the store makes of who ended the wait, from the request to the state.
 */

type Answer = 'silent' | 'refused' | { status: number; body?: unknown }

/** A Superglass server's answer to the question whether it is there, and to the one for its agents. */
const THERE: Answer = { status: 200, body: { ok: true, name: 'arch3d' } }
const LIST: Answer = { status: 200, body: HARNESSES }

/**
 * A stand-in for the browser's `fetch`. `silent`: the request never ends by itself, and ends as the browser ends
 * one whose asker gave up. `refused`: it fails by itself at once, as a connection to a server that is not running.
 */
function standIn() {
  const net = { health: 'silent' as Answer, harnesses: 'silent' as Answer, asked: [] as string[], givenUp: 0, fetch: undefined as unknown as typeof fetch }
  net.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).split('?')[0]
    net.asked.push(path)
    const answer: Answer = path === '/api/health' ? net.health : path === '/api/agent/harnesses' ? net.harnesses : { status: 404 }
    if (answer === 'refused') return Promise.reject(new TypeError('Failed to fetch'))
    if (answer !== 'silent') return Promise.resolve(new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status }))
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        net.givenUp += 1
        reject(new DOMException('The operation was aborted.', 'AbortError'))
      })
    })
  }) as typeof fetch
  return net
}

const agents: Agent[] = []

/** The chat on its real client over the stand-in, on a page that expects a server and is seen, until the test says otherwise. */
function chat(overrides: Partial<AgentDeps> = {}) {
  const net = standIn()
  const world = { seen: true, mayAsk: true, hearing: [] as Array<() => void> }
  const agent = createAgent({
    api: createAgentClient({ fetch: net.fetch }),
    now: () => Date.now(),
    diagramId: () => 'checkout',
    uiContext: () => UI,
    mayAskServer: () => world.mayAsk,
    exampleOnStage: () => false,
    saveToWorkspace: async () => 'checkout',
    session: memory(),
    local: memory(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    pageSeen: () => world.seen,
    whenPageSeen: (heard) => {
      world.hearing.push(heard)
      return () => void (world.hearing = world.hearing.filter((one) => one !== heard))
    },
    ...overrides,
  })
  agents.push(agent)
  /** Every state the chat went through, in order. */
  const went: AgentService[] = []
  agent.store.subscribe((state, before) => {
    if (state.service !== before.service) went.push(state.service)
  })
  return {
    agent,
    net,
    world,
    went,
    state: agent.store.getState,
    /** How often the server was asked whether it is there. */
    asked: () => net.asked.filter((path) => path === '/api/health').length,
    /** The person comes back to the tab. */
    seenAgain: () => {
      world.seen = true
      for (const heard of [...world.hearing]) heard()
    },
  }
}

/** Time passes, and what came due is done. */
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
/** What an answer sets going comes in: the body is read, the list is asked for, the store is told. */
const land = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await pass(0)
}

/** A chat whose first look got no answer: it asked twice, four seconds each, and waits. */
async function waiting(overrides: Partial<AgentDeps> = {}) {
  const made = chat(overrides)
  const looked = made.agent.check()
  await pass(8000)
  await looked
  expect([made.state().service, made.asked()]).toEqual(['unanswered', 2])
  return made
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  for (const agent of agents.splice(0)) agent.dispose()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  forgetServer()
})

describe('a server that is expected and gives no answer', () => {
  it('the chat waits and never says that no server is there: the first look asks twice, four seconds each', async () => {
    const { agent, net, went, state, asked } = chat()
    const looked = agent.check()
    await pass(3999)
    expect([state().service, asked(), net.givenUp]).toEqual(['checking', 1, 0])
    await pass(4000)
    expect([state().service, asked(), net.givenUp]).toEqual(['checking', 2, 1])
    await pass(1)
    await looked
    expect([state().service, state().refreshing, asked(), net.givenUp]).toEqual(['unanswered', false, 2, 2])
    expect(went).toEqual(['checking', 'unanswered'])
  })

  it('the same where the server said that it is there and the page then gave up on its list of agents', async () => {
    const { agent, net, went, state, asked } = chat()
    net.health = THERE
    const looked = agent.check()
    await pass(19_999)
    expect(state().service).toBe('checking')
    await pass(1)
    await looked
    expect([state().service, asked(), net.givenUp]).toEqual(['unanswered', 1, 1])
    // And it comes back from there as from any wait: the next look by itself gets the list.
    net.harnesses = LIST
    await pass(LOOK_LOST_MS)
    await land()
    expect(state().service).toBe('ready')
    expect(went).toEqual(['checking', 'unanswered', 'ready'])
  })

  it('the chat of a page whose server answered as the page started waits as well: its first look asks anew, twice, four seconds each', async () => {
    // The page's own client: it asks by the browser's fetch, and reads what the page knows of its server.
    const { agent, net, went, state, asked } = chat({ api: createAgentClient() })
    vi.stubGlobal('fetch', net.fetch)
    net.health = THERE
    expect([(await pageHealth()).answer, asked()]).toEqual(['there', 1])
    // Since then every connection of the browser is taken: no request of the page gets through.
    net.health = 'silent'
    const looked = agent.check()
    await pass(8000)
    expect([state().service, asked(), net.givenUp]).toEqual(['unanswered', 3, 2])
    await looked
    expect(went).toEqual(['checking', 'unanswered'])
    // Only the question whether the server is there was sent: the list of agents is asked of a server that answers.
    expect(net.asked.filter((path) => path !== '/api/health')).toEqual([])
  })

  it('a server that is not running is still said to be not running, at once: a refused connection, also one that takes two seconds to be refused', async () => {
    const refused = chat()
    refused.net.health = 'refused'
    await refused.agent.check()
    expect([refused.state().service, refused.asked(), refused.went]).toEqual(['absent', 2, ['checking', 'absent']])
    expect(vi.getTimerCount()).toBe(0)

    const slow = chat({
      api: createAgentClient({ fetch: (() => new Promise<Response>((_resolve, reject) => setTimeout(() => reject(new TypeError('Failed to fetch')), 2100))) as typeof fetch }),
    })
    const looked = slow.agent.check()
    await pass(4200)
    await looked
    expect(slow.went).toEqual(['checking', 'absent'])
  })

  it('a server that was stopped while the chat waits is said to be not running at the next look, which asks once; nothing is armed after it', async () => {
    const { net, state, asked, went } = await waiting()
    net.health = 'refused'
    await pass(LOOK_LOST_MS)
    await land()
    expect([state().service, asked()]).toEqual(['absent', 3])
    expect(went).toEqual(['checking', 'unanswered', 'absent'])
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the chat comes back by itself', () => {
  it('a look that got no answer arms the next one three seconds on, look after look, each asking once; when the server answers at last the chat is ready with no press', async () => {
    const { net, state, asked, went } = await waiting()
    for (const look of [1, 2, 3]) {
      await pass(LOOK_LOST_MS - 1)
      expect(asked()).toBe(1 + look)
      await pass(1)
      expect(asked()).toBe(2 + look)
      // Nobody asked for this look: nothing on the screen says that it is under way.
      expect([state().service, state().refreshing]).toEqual(['unanswered', false])
      await pass(4000)
      expect([state().service, state().refreshing, net.givenUp]).toEqual(['unanswered', false, 2 + look])
    }
    net.health = THERE
    net.harnesses = LIST
    await pass(LOOK_LOST_MS)
    await land()
    expect([state().service, asked()]).toEqual(['ready', 6])
    expect(harnessInUse(state())?.id).toBe('claude')
    expect(went).toEqual(['checking', 'unanswered', 'ready'])
    // Ready: nothing more is armed, however long the page stays open.
    expect(vi.getTimerCount()).toBe(0)
    await pass(10 * LOOK_AGAIN_MS)
    expect(asked()).toBe(6)
  })

  it('"Check again" pressed five times during one look is one look that asks once, and the button says "Checking" until it ends', async () => {
    const { agent, state, asked } = await waiting()
    const presses = [1, 2, 3, 4, 5].map(() => agent.check(true))
    expect([state().refreshing, asked()]).toEqual([true, 3])
    await pass(3999)
    expect([state().service, state().refreshing, asked()]).toEqual(['unanswered', true, 3])
    await pass(1)
    await Promise.all(presses)
    expect([state().service, state().refreshing, asked()]).toEqual(['unanswered', false, 3])
    // The look after it is armed from its end.
    await pass(LOOK_LOST_MS - 1)
    expect(asked()).toBe(3)
    await pass(1)
    expect(asked()).toBe(4)
  })

  it('a press that joins a look the chat made by itself shows "Checking" until that look ends, and asks nothing more', async () => {
    const { agent, state, asked } = await waiting()
    await pass(LOOK_LOST_MS)
    expect([state().refreshing, asked()]).toEqual([false, 3])
    const press = agent.check(true)
    expect(state().refreshing).toBe(true)
    await pass(4000)
    await press
    expect([state().service, state().refreshing, asked()]).toEqual(['unanswered', false, 3])
  })

  it('looks only while the page is seen: a hidden tab arms nothing, and a tab that is seen again looks at once', async () => {
    const { world, state, asked, seenAgain } = await waiting()
    // The person goes to another tab: the look that was armed is not made, and none is armed after it.
    world.seen = false
    await pass(LOOK_LOST_MS)
    expect([asked(), vi.getTimerCount()]).toEqual([2, 0])
    await pass(10 * LOOK_AGAIN_MS)
    expect(asked()).toBe(2)
    // They come back: the chat looks at once, and goes on looking from there.
    seenAgain()
    expect(asked()).toBe(3)
    await pass(4000)
    expect(state().service).toBe('unanswered')
    await pass(LOOK_LOST_MS)
    expect(asked()).toBe(4)
    // A look that ends while the tab is hidden arms nothing either.
    world.seen = false
    await pass(4000)
    expect([state().service, vi.getTimerCount()]).toEqual(['unanswered', 0])
  })

  it('a chat that is ready stays ready through a look nobody asked for that got no answer, and arms nothing', async () => {
    const { agent, net, state, asked, went } = chat()
    net.health = THERE
    net.harnesses = LIST
    await agent.check()
    const list = state().harnesses
    expect(state().service).toBe('ready')
    // The server no longer gets through to the page; a control that reads the answer has the chat look again.
    net.health = 'silent'
    agent.lookAgain()
    await pass(LOOK_AGAIN_MS)
    expect(asked()).toBe(2)
    await pass(8000)
    await land()
    expect([state().service, state().harnesses === list, asked(), net.givenUp]).toEqual(['ready', true, 3, 2])
    expect(vi.getTimerCount()).toBe(0)
    // The same where the server says that it is there and the list is given up on.
    net.health = THERE
    net.harnesses = 'silent'
    agent.lookAgain()
    await pass(LOOK_AGAIN_MS + 20_000)
    await land()
    expect([state().service, state().harnesses === list, asked(), net.givenUp]).toEqual(['ready', true, 4, 3])
    expect(went).toEqual(['checking', 'ready'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a chat that ended arms nothing: not as a look that was under way ends, and what was armed before is put away', async () => {
    const ended = chat()
    const looked = ended.agent.check()
    await pass(4000)
    ended.agent.dispose()
    await pass(4000)
    await looked
    expect([ended.asked(), vi.getTimerCount(), ended.world.hearing.length]).toEqual([2, 0, 0])

    const armed = await waiting()
    expect([vi.getTimerCount(), armed.world.hearing.length]).toEqual([1, 1])
    armed.agent.dispose()
    expect([vi.getTimerCount(), armed.world.hearing.length]).toEqual([0, 0])
    await pass(10 * LOOK_AGAIN_MS)
    expect(armed.asked()).toBe(2)
  })
})

describe('a page that expects no server', () => {
  it('asks nothing unasked; pressed and waited for twice it still says that no server is there, and arms no look', async () => {
    const { agent, world, state, asked, went } = chat()
    world.mayAsk = false
    await agent.check()
    expect([state().service, asked()]).toEqual(['absent', 0])
    const pressed = agent.check(true)
    await pass(7999)
    expect(state().refreshing).toBe(true)
    await pass(1)
    await pressed
    expect([state().service, state().refreshing, asked()]).toEqual(['absent', false, 2])
    expect(went).toEqual(['checking', 'absent'])
    expect([vi.getTimerCount(), world.hearing.length]).toEqual([0, 0])
    await pass(10 * LOOK_AGAIN_MS)
    expect(asked()).toBe(2)
  })
})
