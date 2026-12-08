import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKeeping } from '../../persistence/status'
import type { BrowserCopy } from '../../persistence/status'
import type { AgentHarness } from '../../remote/agent'
import { agent } from './agent'
import { fillRunning } from '../../tutorials/running'
import { agentCanBeAsked, canBeAsked, canBeAskedHere, lookForAgent, onCanBeAskedChanged, practising, questionToCopy } from './asking'
import type { AskingState } from './asking'
import { LOOK_AGAIN_MS } from './store'
import type { AgentService } from './store'

/**
 * Whether a question can be put to an agent now: the chat's one answer for a control outside it (the Bottleneck
 * view's "Ask the agent", which reads "Copy the question" with nobody signed in: ai-factory-toc.md,
 * T5.2: a first press does something).
 */

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.330' }
const KIRO_SIGNED_OUT: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, signedOut: true, note: 'Not signed in yet: run "kiro-cli login".' }
const KIRO_MISSING: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: false, note: 'Install it, then check again.' }

function state(service: AgentService, harnesses: AgentHarness[] = [], choice: string | null = null, standard: string | null = harnesses[0]?.id ?? null): AskingState {
  return { service, harnesses, harnessChoice: choice, defaultHarness: standard }
}

const start = agent.store.getState()
const keeping = useKeeping.getState()

afterEach(() => {
  agent.store.setState(start, true)
  useKeeping.setState(keeping, true)
})

describe('whether a question can be put to an agent now', () => {
  it('is yes while the chat has not looked yet or is looking: the question goes into its box, and the tab says what is missing', () => {
    expect(canBeAsked(state('unknown'))).toBe(true)
    expect(canBeAsked(state('checking'))).toBe(true)
    // Whatever an earlier look left in the list.
    expect(canBeAsked(state('checking', [KIRO_SIGNED_OUT]))).toBe(true)
  })

  it('is no with no server behind the page, with a server that has no agent chat, and with one that could not say', () => {
    for (const service of ['absent', 'unavailable', 'failed'] as const) {
      expect(canBeAsked(state(service)), service).toBe(false)
      // A list from an earlier look does not make it yes.
      expect(canBeAsked(state(service, [CLAUDE])), service).toBe(false)
    }
  })

  it('is whether the agent a message would go to can answer: on this computer, and with somebody signed in', () => {
    expect(canBeAsked(state('ready', [CLAUDE]))).toBe(true)
    // Nobody signed in to the agent in use.
    expect(canBeAsked(state('ready', [KIRO_SIGNED_OUT]))).toBe(false)
    // Not installed.
    expect(canBeAsked(state('ready', [KIRO_MISSING]))).toBe(false)
    // The server offers no agent at all.
    expect(canBeAsked(state('ready', []))).toBe(false)
  })

  it('reads the agent in use: the person\'s choice when it is on the list, else the server\'s default', () => {
    const both = [CLAUDE, KIRO_SIGNED_OUT]
    expect(canBeAsked(state('ready', both, null, 'claude'))).toBe(true)
    expect(canBeAsked(state('ready', both, 'kiro', 'claude'))).toBe(false)
    expect(canBeAsked(state('ready', both, null, 'kiro'))).toBe(false)
    expect(canBeAsked(state('ready', both, 'claude', 'kiro'))).toBe(true)
    // A choice that is no longer on the list is the default again.
    expect(canBeAsked(state('ready', both, 'gone', 'claude'))).toBe(true)
  })

  it('is asked of the app\'s own chat as it stands', () => {
    expect(agent.store.getState().service).toBe('unknown')
    expect(agentCanBeAsked()).toBe(true)
    agent.store.setState({ service: 'ready', harnesses: [KIRO_SIGNED_OUT], defaultHarness: 'kiro', harnessChoice: null })
    expect(agentCanBeAsked()).toBe(false)
    // Somebody signs in, and the chat looks again.
    agent.store.setState({ harnesses: [{ ...KIRO_SIGNED_OUT, signedOut: false }] })
    expect(agentCanBeAsked()).toBe(true)
    agent.store.setState({ service: 'absent' })
    expect(agentCanBeAsked()).toBe(false)
  })

  it('in a tutorial\'s practice tab is yes only where the tab has a message box: a tutorial in hand, a server that takes a turn about one, an agent that can answer', () => {
    const ready = { ...state('ready', [CLAUDE]), tutorials: true }
    expect(canBeAskedHere(ready, true, true)).toBe(true)
    // No tutorial in hand (it was left, or has ended and another diagram is not on the stage yet).
    expect(canBeAskedHere(ready, true, false)).toBe(false)
    // A server from before it took such a turn.
    expect(canBeAskedHere({ ...ready, tutorials: false }, true, true)).toBe(false)
    expect(canBeAskedHere({ ...state('ready', [KIRO_SIGNED_OUT]), tutorials: true }, true, true)).toBe(false)
    // Nothing is guessed there before the chat has looked: a question in a tab with no box would be shown nowhere.
    expect(canBeAskedHere({ ...state('unknown'), tutorials: false }, true, true)).toBe(false)
    expect(canBeAskedHere({ ...state('checking', [CLAUDE]), tutorials: true }, true, true)).toBe(false)
  })

  it('on a diagram is what the chat knows, whatever is said of a tutorial', () => {
    expect(canBeAskedHere({ ...state('unknown'), tutorials: false }, false, false)).toBe(true)
    expect(canBeAskedHere({ ...state('ready', [CLAUDE]), tutorials: false }, false, true)).toBe(true)
    expect(canBeAskedHere({ ...state('absent'), tutorials: true }, false, true)).toBe(false)
  })

  it('is asked of the app\'s own chat HERE: in a practice tab it follows the tutorial in hand', () => {
    agent.store.setState({ service: 'ready', harnesses: [CLAUDE], defaultHarness: 'claude', harnessChoice: null, tutorials: true })
    expect(agentCanBeAsked()).toBe(true)
    useKeeping.setState({ browserCopy: 'practice' })
    expect(agentCanBeAsked()).toBe(false)
    const back = fillRunning({ told: () => ({ title: 'First steps', task: null, finished: false, left: false, lines: () => [] }) })
    expect(agentCanBeAsked()).toBe(true)
    back()
    expect(agentCanBeAsked()).toBe(false)
    // What the chat knows has not moved: where the tab stands is the other half of the answer.
    expect(canBeAsked(agent.store.getState())).toBe(true)
  })
})

describe('being told when the answer changes, for what is no component', () => {
  it('tells the listener once for each change of the answer, whoever changed it: the chat, a practice drawing, a tutorial in hand; and no more once it is stopped', () => {
    agent.store.setState({ service: 'ready', harnesses: [CLAUDE], defaultHarness: 'claude', harnessChoice: null, tutorials: true })
    let times = 0
    const stop = onCanBeAskedChanged(() => void (times += 1))
    // What the chat learns that leaves the answer as it was is not a change.
    agent.store.setState({ harnessChoice: 'claude' })
    expect(times).toBe(0)
    // A tutorial's practice drawing comes onto the stage: nobody can be asked there with no tutorial in hand.
    useKeeping.setState({ browserCopy: 'practice' })
    expect(times).toBe(1)
    const back = fillRunning({ told: () => ({ title: 'First steps', task: null, finished: false, left: false, lines: () => [] }) })
    expect(times).toBe(2)
    back()
    expect(times).toBe(3)
    useKeeping.setState({ browserCopy: 'kept' })
    expect(times).toBe(4)
    agent.store.setState({ service: 'absent' })
    expect(times).toBe(5)
    stop()
    agent.store.setState({ service: 'ready' })
    useKeeping.setState({ browserCopy: 'practice' })
    expect(times).toBe(5)
  })
})

describe('the question that is copied for a person with nobody to ask', () => {
  it('is a first line that says what this is, what an agent would be told, and the question last', () => {
    expect(questionToCopy(['Tutorial “First steps”.', '1. Zoom in.'])).toBe('I am doing a tutorial of the app Superglass.\nTutorial “First steps”.\n1. Zoom in.\nMy question: What do I do now?')
  })
})

describe('a tutorial\'s practice drawing on the stage', () => {
  it('is read from the one word persistence publishes for it, and from no other', () => {
    const others: BrowserCopy[] = ['kept', 'withoutPictures', 'example', 'full', 'unavailable']
    expect(practising({ browserCopy: 'practice' })).toBe(true)
    for (const browserCopy of others) expect(practising({ browserCopy }), browserCopy).toBe(false)
  })
})

describe('having the chat look before its tab is shown, and again once what it found is old', () => {
  /** Lets what a look awaits come in. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 12; i++) await Promise.resolve()
  }
  /** As if a look had found an agent somebody is signed in to. */
  const found = (): void => agent.store.setState({ service: 'ready', harnesses: [CLAUDE], defaultHarness: 'claude' })

  it('reading the answer starts no look before the chat\'s first: that one is the view\'s to ask for, or the tab\'s', async () => {
    vi.useFakeTimers()
    try {
      expect(agent.store.getState().service).toBe('unknown')
      expect(agentCanBeAsked()).toBe(true)
      await vi.advanceTimersByTimeAsync(4 * LOOK_AGAIN_MS)
      await settle()
      expect(agent.store.getState().service).toBe('unknown')
    } finally {
      vi.useRealTimers()
    }
  })

  it('looks at once when it has not looked yet; then again only once what it found is old, a moment after it is read and never during the read', async () => {
    vi.useFakeTimers()
    try {
      // No window here: the page may not ask for a server unasked (`mayAskServer`), so the first look ends at
      // once, with no request made, and the chat knows that there is nobody to ask.
      expect(agent.store.getState().service).toBe('unknown')
      lookForAgent()
      await agent.check()
      expect(agent.store.getState().service).toBe('absent')
      expect(agentCanBeAsked()).toBe(false)

      // Fresh: neither a read nor a view that opens starts a look for half a minute.
      found()
      expect(agentCanBeAsked()).toBe(true)
      lookForAgent()
      await vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS - 1)
      await settle()
      expect(agent.store.getState().service).toBe('ready')
      // Due: the look that was read for is made. (This page has no server, so the look finds none: what it
      // finds is what the button then says, as it would say "Copy the question" of an agent signed out since.)
      await vi.advanceTimersByTimeAsync(1)
      await settle()
      expect(agent.store.getState().service).toBe('absent')

      // With nobody reading nothing is looked at again, however long the page stays open.
      found()
      await vi.advanceTimersByTimeAsync(20 * LOOK_AGAIN_MS)
      await settle()
      expect(agent.store.getState().service).toBe('ready')
      // Old, and read (check 13 of the chapter's T12: the agent is signed out while the page is open): the read
      // says what is known and changes nothing while it is made…
      expect(agentCanBeAsked()).toBe(true)
      expect(agent.store.getState().service).toBe('ready')
      // …and a moment later the chat has looked: whoever follows its store draws the button again.
      await vi.advanceTimersByTimeAsync(0)
      await settle()
      expect(agent.store.getState().service).toBe('absent')
      expect(canBeAsked(agent.store.getState())).toBe(false)

      // A view that opens asks the same of a chat that has looked before.
      found()
      await vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS)
      lookForAgent()
      expect(agent.store.getState().service).toBe('ready')
      await vi.advanceTimersByTimeAsync(0)
      await settle()
      expect(agent.store.getState().service).toBe('absent')
    } finally {
      vi.useRealTimers()
    }
  })
})
