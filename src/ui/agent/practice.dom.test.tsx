// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { agentCommands } from '../../commands/defs/agent'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { chordTokens, registerCommands, runCommand, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { PUT_IN_THE_CHAT } from '../../factory/bottleneck/plays/most'
import { IN_THE_FOLDER } from '../../files/words'
import { initPersistence, shutdownPersistence, startNewDocument } from '../../persistence'
import { inPractice, leavePracticePage } from '../../persistence/practice'
import { visit } from '../../persistence/testing/app'
import { agentApi } from '../../remote/agent'
import type { AgentEvent, AgentHarness } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { fillRunning, runningChanged } from '../../tutorials/running'
import type { Told } from '../../tutorials/running'
import { askAgent, askWords } from '../factory/bottleneck/session'
import { keyboardOutOfChat } from './actions'
import { agent } from './agent'
import { AgentPanel } from './AgentPanel'
import { useAgentCanBeAsked } from './asking'
import { TUTORIAL_CHAT } from './store'
import type { AgentService } from './store'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'

/**
 * The Agent tab in a practice session, the session a tutorial runs in (src/persistence/practice.ts). Before
 * these held, the tab said "This diagram lives only in this browser" there, with one button, "Save to the
 * workspace and continue", and the keyboard on it: the chat's key, then Enter, wrote the practice drawing into
 * the workspace folder as a file, linked the tab to it and ended the tutorial.
 *
 * What these hold: in every state of the tab in a practice session nothing offers that save, the keyboard is
 * never put on a control that saves, and nothing that can be pressed saves; the state of a practice drawing says
 * what it is, where an agent does draw, and has the way back, whose key does what the button says at its first
 * press; a control outside the tab that hands the agent a question copies it there; and outside a practice
 * session the tab offers the save as it always did. A DOM without layout: how it looks, and a real server with
 * real keys, are tried in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
const COMMANDS = agentCommands()
const COMMAND_IDS = COMMANDS.map((command) => command.id)

/** The save of main's state, word for word. */
const SAVE = 'Save to the workspace and continue'
const BACK = 'Back to the Design tab'
/** The brief's sentence, and after it where an agent does draw: a tutorial's last card may name the chat's key. */
const NOT_SEEN = 'It is not saved, and the agent does not see it.'
const WHERE_AN_AGENT_DRAWS = 'The agent draws on a diagram of your own: File, New diagram starts one in place of this practice drawing.'
const QUESTION = 'What holds this factory back, and what would you try first?'

/** Every state of the tab with no diagram of the workspace on the stage: what the chat knows, its title, its buttons. */
const STATES: Array<[AgentService, string, string[]]> = [
  ['unknown', 'Looking for the local Superglass server', []],
  ['checking', 'Looking for the local Superglass server', []],
  ['absent', 'The local Superglass server is not running', ['Copy the command', 'Check again']],
  ['unanswered', 'Waiting for Superglass', ['Check again']],
  ['unavailable', 'The agent chat is not available on this server yet', ['Check again']],
  ['failed', 'The agent chat could not start', ['Check again']],
  ['ready', "This is a tutorial's practice drawing", [BACK]],
]

let host: HTMLDivElement
let root: Root
let saves: MockInstance<() => Promise<void>>
let copied: string[]
const chat = agent.store.getState()

const panel = () => host.querySelector<HTMLElement>('[data-agent-panel]')
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-agent-panel] button')]
const nameOf = (button: HTMLButtonElement) => button.querySelector('.k-btn__label')?.textContent ?? button.getAttribute('aria-label') ?? ''
const button = (name: string) => buttons().find((one) => nameOf(one) === name)
/** The state's own words: its title and the sentence under it. */
const title = () => panel()?.querySelector('.k-empty__title, .k-status')?.textContent ?? null
const hint = () => panel()?.querySelector('.k-empty__hint')?.textContent ?? null
const keyboardOn = () => (document.activeElement instanceof HTMLButtonElement ? nameOf(document.activeElement) : null)
const cap = () => button(BACK)?.querySelector('kbd')?.textContent

/** A page whose address asks for a tutorial: a practice session from its first moment, as in the app. */
function practise(): void {
  visit('?tutorial=firstSteps')
  initPersistence()
  expect(inPractice()).toBe(true)
}

/** The Agent tab in front, with the chat's look for its server standing where `service` says. */
function show(service: AgentService): void {
  act(() => {
    agent.store.setState({ service, serviceError: null, harnesses: [CLAUDE], defaultHarness: 'claude' })
    root.render(<AgentPanel active />)
  })
}

/** The chat's key, as J runs it, and the moment the keyboard takes to arrive. */
function pressChatKey(): void {
  act(() => {
    runCommand('agent.chat')
    vi.advanceTimersByTime(100)
  })
}

/** As a person comes to the tab by its key: the Design tab is in front, then the chat's key. */
function comeByChatKey(): void {
  act(() => useUI.getState().setSidePanel('design'))
  pressChatKey()
}

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  copied = []
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void copied.push(text) }, configurable: true })
  localStorage.clear()
  sessionStorage.clear()
  // The chat asks no server here: where its look stands is each test's to say, and a save would be seen.
  vi.spyOn(agent, 'check').mockResolvedValue()
  saves = vi.spyOn(agent, 'save').mockResolvedValue()
  registerCommands(splitDefs(COMMANDS))
  useRemote.setState({ connected: true, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  shutdownPersistence()
  // One page stands for many here: what a page that was a practice session answers from goes with it.
  leavePracticePage()
  visit()
  unregisterCommands(COMMAND_IDS)
  forgetCommandMeta(COMMAND_IDS)
  setSingleKeysEnabled(true)
  agent.store.setState(chat, true)
  useRemote.setState({ connected: false, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'design' })
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the Agent tab in a practice session', () => {
  it.each(STATES)('while the chat is %s it says "%s" and offers no save', (service, words, offered) => {
    practise()
    show(service)
    expect(title()).toBe(words)
    expect(buttons().map(nameOf)).toEqual(offered)
    expect(panel()?.textContent).not.toContain(SAVE)
  })

  it.each(STATES)('while the chat is %s the chat\'s key puts the keyboard on no control that saves, and nothing that can be pressed saves', async (service, _words, offered) => {
    practise()
    show(service)
    comeByChatKey()
    // On the state's way out where it has one (the first of its buttons), else nowhere.
    expect(keyboardOn()).toBe(offered[0] ?? null)
    // Enter on whatever has the keyboard, then every button the state has, each as a person presses it.
    const pressed = [document.activeElement, ...offered.map(button)].filter((one) => one instanceof HTMLButtonElement)
    for (const one of pressed) {
      await act(async () => {
        one.click()
        await vi.advanceTimersByTimeAsync(100)
      })
    }
    expect(pressed.length).toBe(offered.length === 0 ? 0 : offered.length + 1)
    expect(saves).not.toHaveBeenCalled()
    expect(inPractice()).toBe(true)
    expect(useRemote.getState().documentId).toBeNull()
  })

  it('says what a practice drawing is, in the two sentences of its state, and then where an agent does draw', () => {
    practise()
    show('ready')
    expect(panel()?.querySelector('[data-agent-practice]')).not.toBeNull()
    expect(title()).toBe("This is a tutorial's practice drawing")
    expect(hint()).toBe(`${NOT_SEEN} ${WHERE_AN_AGENT_DRAWS}`)
  })

  it('never offers the save while one is under way or has failed', () => {
    practise()
    show('ready')
    act(() => agent.store.setState({ saving: true, saveError: 'The local Superglass server is not answering, so the diagram was not saved.' }))
    expect(buttons().map(nameOf)).toEqual([BACK])
    expect(panel()?.textContent).not.toMatch(/Saving to the workspace|was not saved/)
  })

  it('shows the chat\'s key on its one button, the way back', () => {
    practise()
    show('ready')
    expect(cap()).toBe(chordTokens('J').join(''))
  })

  it('Enter on the way back brings the Design tab back and hands the keyboard to the stage', () => {
    practise()
    show('ready')
    comeByChatKey()
    expect(keyboardOn()).toBe(BACK)
    act(() => button(BACK)?.click())
    expect(useUI.getState().sidePanel).toBe('design')
    expect(document.activeElement).toBe(document.body)
  })

  it('the chat\'s key does the same with the keyboard on the way back', () => {
    practise()
    show('ready')
    comeByChatKey()
    expect(keyboardOn()).toBe(BACK)
    pressChatKey()
    expect(useUI.getState().sidePanel).toBe('design')
    expect(document.activeElement).toBe(document.body)
  })

  it('the chat\'s key, pressed once with the keyboard on the page, brings the Design tab back: the key on the button does what the button says', () => {
    practise()
    show('ready')
    expect(document.activeElement).toBe(document.body)
    pressChatKey()
    expect(useUI.getState().sidePanel).toBe('design')
    expect(document.activeElement).toBe(document.body)
  })

  it('a press on the way back brings the Design tab back with the keyboard elsewhere too', () => {
    practise()
    show('ready')
    expect(document.activeElement).toBe(document.body)
    act(() => button(BACK)?.click())
    expect(useUI.getState().sidePanel).toBe('design')
  })

  it('shows the key that works while single-key shortcuts are off', () => {
    practise()
    show('ready')
    act(() => setSingleKeysEnabled(false))
    expect(cap()).toBe(chordTokens('Mod+J').join(''))
  })
})

describe('a control outside the chat that hands the agent a question, in a practice session', () => {
  /** What a component that follows the chat's answer is told. */
  function Follower() {
    return <output data-can-be-asked={String(useAgentCanBeAsked())} />
  }
  const followerIsTold = () => host.querySelector('[data-can-be-asked]')?.getAttribute('data-can-be-asked')

  it('reads "Copy the question" though an agent could answer: the tab has no box to put a question in', () => {
    show('ready')
    expect(askWords()).toBe(PUT_IN_THE_CHAT)
    practise()
    expect(askWords()).toBe('Copy the question')
  })

  it('copies the question and says so; the tab in front stays, and no question is kept for a later diagram', async () => {
    practise()
    show('ready')
    act(() => useUI.getState().setSidePanel('design'))
    await act(async () => {
      askAgent(QUESTION)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(copied).toEqual([QUESTION])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Copied the question.'])
    expect(useUI.getState().sidePanel).toBe('design')
    expect(agent.currentDraft()).toBe('')
  })

  it('tells a component that follows it the same, and again when the session ends', () => {
    practise()
    show('ready')
    act(() => root.render(<Follower />))
    expect(followerIsTold()).toBe('false')
    act(() => {
      startNewDocument()
    })
    expect(followerIsTold()).toBe('true')
  })
})

describe('the Agent tab in a practice session with a tutorial in hand, on a server that takes a turn about one', () => {
  const LINES = ['Tutorial “First steps”: You join a new shape to another.', '1. Zoom in: press =, or scroll. THIS IS THE TASK IN HAND.']
  const ASKS = ['What do I do now?', 'Walk me through this tutorial, task by task.', 'What will I have learned at the end?']
  let inHand: Told | null
  let takeBack: () => void

  const box = () => panel()?.querySelector<HTMLTextAreaElement>('[data-agent-message]') ?? null
  const asks = () => [...(panel()?.querySelectorAll('[data-agent-ask]') ?? [])].map((ask) => ask.textContent)
  const appLines = () => [...(panel()?.querySelectorAll('[data-agent-app-line]') ?? [])].map((line) => line.textContent)
  /**
   * The task in hand becomes another, as the engine says it; of another tutorial where a title is given. The
   * person did the one before it themselves, unless said otherwise (the card did it, or they went a task back).
   */
  const taskBecomes = (number: number, say: string, title = 'First steps', byPerson = true) =>
    act(() => {
      inHand = { title, task: { number, of: 9, say, byPerson }, finished: false, left: false, lines: () => LINES }
      runningChanged()
    })
  /** The drawing is put back ("Back", "Do it for me", "Put it back"): no task is in hand for that moment. */
  const drawingIsPutBack = () =>
    act(() => {
      inHand = { title: inHand!.title, task: null, finished: false, left: false, lines: () => LINES }
      runningChanged()
    })
  /** The last task is done. */
  const tutorialEnds = () =>
    act(() => {
      inHand = { title: inHand!.title, task: null, finished: true, left: false, lines: () => LINES }
      runningChanged()
    })
  /** The person leaves it, in a tab of the tutorial's own: its card stays, folded. */
  const tutorialIsLeft = () =>
    act(() => {
      inHand = { title: inHand!.title, task: null, finished: false, left: true, lines: () => LINES }
      runningChanged()
    })
  /** The tab on a server that takes a turn about a tutorial, in front or behind another tab. */
  const showChat = (active = true, tutorials = true) =>
    act(() => {
      agent.store.setState({ service: 'ready', serviceError: null, harnesses: [CLAUDE], defaultHarness: 'claude', tutorials })
      root.render(<AgentPanel active={active} />)
    })

  beforeEach(() => {
    practise()
    inHand = { title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in: press =, or scroll.', byPerson: false }, finished: false, left: false, lines: () => LINES }
    takeBack = fillRunning({ running: () => inHand !== null, told: () => inHand })
  })

  afterEach(() => takeBack())

  it('is a chat about the tutorial: what it is about, a message box, three things to ask, and no save', () => {
    showChat()
    expect(panel()?.getAttribute('data-agent-state')).toBe('chat')
    expect(panel()?.querySelector('[data-agent-tutorial]')?.textContent).toBe("About the tutorial “First steps”. The agent reads the card's words and what the app shows, not your drawing.")
    expect(box()).not.toBeNull()
    expect(asks()).toEqual(ASKS)
    expect(panel()?.textContent).not.toContain(SAVE)
    expect(panel()?.textContent).not.toContain(BACK)
  })

  it('is the practice drawing\'s state where the server takes no such turn, and once no tutorial is in hand', () => {
    showChat(true, false)
    expect([title(), box()]).toEqual(["This is a tutorial's practice drawing", null])
    showChat()
    expect(box()).not.toBeNull()
    act(() => {
      inHand = null
      runningChanged()
    })
    expect([title(), box()]).toEqual(["This is a tutorial's practice drawing", null])
  })

  it('takes the keyboard into the message box at the chat\'s key', () => {
    showChat()
    comeByChatKey()
    expect(document.activeElement).toBe(box())
  })

  it('lets the keyboard be taken out of the box with the tab left in front: keys a tutorial carries out are not the chat\'s', () => {
    showChat()
    comeByChatKey()
    act(() => keyboardOutOfChat())
    expect([document.activeElement, useUI.getState().sidePanel]).toEqual([document.body, 'agent'])
  })

  it('a thing to ask fills the box and sends nothing', () => {
    const sent = vi.spyOn(agentApi, 'startTurn')
    showChat()
    act(() => panel()!.querySelectorAll<HTMLButtonElement>('[data-agent-ask]')[1].click())
    expect(box()?.value).toBe(ASKS[1])
    expect(sent).not.toHaveBeenCalled()
  })

  it('sends nothing at an Enter the keyboard repeats (the key was already down as the box took the keyboard), and sends at the next Enter a person presses', async () => {
    const sent = vi.spyOn(agentApi, 'startTurn').mockResolvedValue({ chatId: 'c1', turn: '1' })
    vi.spyOn(agentApi, 'events').mockReturnValue(() => {})
    showChat()
    act(() => panel()!.querySelectorAll<HTMLButtonElement>('[data-agent-ask]')[0].click())
    const enter = (repeat: boolean) => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat })
    const held = enter(true)
    await act(async () => {
      box()!.dispatchEvent(held)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect([sent.mock.calls.length, held.defaultPrevented, box()?.value]).toEqual([0, true, ASKS[0]])
    await act(async () => {
      box()!.dispatchEvent(enter(false))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(sent.mock.calls.map((call) => call[1].message)).toEqual([ASKS[0]])
  })

  it('sends a turn that carries the tutorial\'s lines as they read at that moment, and no diagram', async () => {
    const sent = vi.spyOn(agentApi, 'startTurn').mockResolvedValue({ chatId: 'c1', turn: '1' })
    vi.spyOn(agentApi, 'events').mockReturnValue(() => {})
    showChat()
    await act(async () => {
      await agent.send('What do I do now?')
    })
    expect(sent.mock.calls.map((call) => call[1])).toEqual([{ tutorial: { lines: LINES }, message: 'What do I do now?', harness: 'claude' }])
    expect(saves).not.toHaveBeenCalled()
    expect([inPractice(), useRemote.getState().documentId]).toEqual([true, null])
  })

  it('says a task that comes into hand as a line of the app\'s own, and the first thing to ask reads "I did it. What next?" until the person has written', async () => {
    let answer: (event: AgentEvent) => void = () => {}
    vi.spyOn(agentApi, 'startTurn').mockResolvedValue({ chatId: 'c1', turn: '1' })
    vi.spyOn(agentApi, 'events').mockImplementation((_chat, onEvent) => {
      answer = onEvent
      return () => {}
    })
    showChat()
    expect([appLines(), asks()[0]]).toEqual([[], 'What do I do now?'])
    taskBecomes(2, 'Click the shape named Pack.')
    expect(appLines()).toEqual(['The app: Task 2 of 9: Click the shape named Pack.'])
    expect(asks()).toEqual(['I did it. What next?', ...ASKS.slice(1)])
    await act(async () => {
      await agent.send('I did it. What next?')
    })
    // The agent has answered: the row under the box is back (it gives way while the agent works).
    act(() => answer({ type: 'done', turn: '1', ok: true, stopped: false }))
    expect(asks()).toEqual(ASKS)
    // The line stays where it was said: before the person's message.
    expect(appLines()).toEqual(['The app: Task 2 of 9: Click the shape named Pack.'])
  })

  it('offers "What do I do now?" first where the person did not do the task before: the card did it, or they went a task back', () => {
    showChat()
    taskBecomes(2, 'Click the shape named Pack.', 'First steps', false)
    expect([appLines(), asks()]).toEqual([['The app: Task 2 of 9: Click the shape named Pack.'], ASKS])
    // The last line decides: the next task done by the person's own hand is theirs to say.
    taskBecomes(3, 'Press the key.')
    expect(asks()[0]).toBe('I did it. What next?')
    taskBecomes(2, 'Click the shape named Pack.', 'First steps', false)
    expect(asks()).toEqual(ASKS)
  })

  it('says that the tutorial is finished, once, and offers no "I did it" there', () => {
    showChat()
    taskBecomes(9, 'Press Ctrl+Z.')
    tutorialEnds()
    expect(appLines()).toEqual(['The app: Task 9 of 9: Press Ctrl+Z.', 'The app: The tutorial “First steps” is finished.'])
    expect(asks()).toEqual(['What did I learn in this tutorial?', 'What should I try next?'])
    act(() => runningChanged())
    expect(appLines()).toHaveLength(2)
  })

  it('offers what can be asked of the tutorial as it stands: how to go on once it was left, the three again when it goes on, and what was learned and what to try next once it is finished', () => {
    showChat()
    tutorialIsLeft()
    expect(asks()).toEqual(['How do I go on with this tutorial?', 'What will I have learned at the end?'])
    taskBecomes(2, 'Click the shape named Pack.', 'First steps', false)
    expect(asks()).toEqual(ASKS)
    tutorialEnds()
    expect(asks()).toEqual(['What did I learn in this tutorial?', 'What should I try next?'])
  })

  it('says nothing of a tutorial that ended while another tab was in front: the card says it', () => {
    showChat(false)
    tutorialEnds()
    showChat(true)
    expect(appLines()).toEqual([])
  })

  it('says nothing of a task that changed while another tab was in front: the card says it', () => {
    showChat(false)
    taskBecomes(2, 'Click the shape named Pack.')
    showChat(true)
    expect(appLines()).toEqual([])
    taskBecomes(3, 'Press the key.')
    expect(appLines()).toEqual(['The app: Task 3 of 9: Press the key.'])
  })

  it('says the task that comes after "Back" too: the drawing is put back in between, with no task in hand for that moment', () => {
    showChat()
    taskBecomes(2, 'Click the shape named Pack.')
    drawingIsPutBack()
    taskBecomes(1, 'Zoom in: press =, or scroll.')
    expect(appLines()).toEqual(['The app: Task 2 of 9: Click the shape named Pack.', 'The app: Task 1 of 9: Zoom in: press =, or scroll.'])
  })

  it('says nothing where the same task is in hand again once the drawing was put back', () => {
    showChat()
    drawingIsPutBack()
    taskBecomes(1, 'Zoom in: press =, or scroll.')
    expect(appLines()).toEqual([])
  })

  it('says the first task of the next tutorial, whatever its number', () => {
    showChat()
    taskBecomes(1, 'Press / and choose a shape.', 'Build a drawing')
    expect(appLines()).toEqual(['The app: Task 1 of 9: Press / and choose a shape.'])
  })

  it('draws a line of the app\'s own after the turn it was said after', async () => {
    vi.spyOn(agentApi, 'startTurn').mockResolvedValue({ chatId: 'c1', turn: '1' })
    vi.spyOn(agentApi, 'events').mockReturnValue(() => {})
    showChat()
    await act(async () => {
      await agent.send('What do I do now?')
    })
    taskBecomes(2, 'Click the shape named Pack.')
    const inOrder = [...panel()!.querySelectorAll('[data-agent-turn], [data-agent-app-line]')].map((one) => (one.hasAttribute('data-agent-turn') ? 'a turn' : one.textContent))
    expect(inOrder).toEqual(['a turn', 'The app: Task 2 of 9: Click the shape named Pack.'])
  })

  it('says under the box how the keyboard gets back to the drawing', () => {
    showChat()
    expect(panel()?.querySelector('#agent-composer-hint')?.textContent).toBe('Enter sends. Esc goes back to the drawing.')
  })

  it('says under the box that the agent is working, and nothing of a diagram: the chat is about none', async () => {
    vi.spyOn(agentApi, 'startTurn').mockResolvedValue({ chatId: 'c1', turn: '1' })
    vi.spyOn(agentApi, 'events').mockReturnValue(() => {})
    showChat()
    await act(async () => {
      await agent.send('What do I do now?')
    })
    expect(panel()?.querySelector('#agent-composer-hint')?.textContent).toBe('The agent is working. Esc stops it.')
  })

  it('says "Bringing back this chat" while its chat is fetched: it is no diagram\'s', () => {
    showChat()
    act(() => agent.store.setState({ restoring: { [TUTORIAL_CHAT]: true } }))
    expect(title()).toBe('Bringing back this chat')
  })

  it('takes a question from a control outside the chat into its own box, and keeps none for a later diagram', () => {
    showChat()
    expect(askWords()).toBe(PUT_IN_THE_CHAT)
    act(() => {
      askAgent(QUESTION)
      vi.advanceTimersByTime(100)
    })
    expect([useUI.getState().sidePanel, box()?.value]).toEqual(['agent', QUESTION])
    expect(agent.store.getState().drafts['']).toBeUndefined()
    expect(copied).toEqual([])
  })
})

describe('the Agent tab outside a practice session', () => {
  it('keeps the tab in front at the chat\'s key from the page and takes the keyboard into it, as it always did', () => {
    show('ready')
    expect(document.activeElement).toBe(document.body)
    pressChatKey()
    expect(useUI.getState().sidePanel).toBe('agent')
    expect(keyboardOn()).toBe(SAVE)
  })

  it('offers the save of a diagram that lives only in this browser, word for word, with the keyboard on it', () => {
    show('ready')
    expect(title()).toBe('This diagram lives only in this browser')
    expect(hint()).toBe("The agent works on diagrams in the workspace folder. Saving puts this one there as a file and keeps it in step with what you draw.")
    expect(buttons().map(nameOf)).toEqual([SAVE])
    pressChatKey()
    expect(keyboardOn()).toBe(SAVE)
    act(() => button(SAVE)?.click())
    expect(saves).toHaveBeenCalledTimes(1)
  })

  it('where no server answers, says what the chat does and how to start the server, word for word', () => {
    show('absent')
    expect(hint()).toBe(`The agent chat starts your own agent (Claude Code, Kiro CLI and others) on this computer and lets it draw here. Run this in a terminal, ${IN_THE_FOLDER}, then carry on in the page it opens.`)
  })

  it('offers it again once the practice session has ended: the diagram on the stage is the person\'s own then', () => {
    practise()
    show('ready')
    expect(buttons().map(nameOf)).toEqual([BACK])
    // File, New in the tutorial's tab: another diagram takes the practice drawing's place.
    act(() => {
      startNewDocument()
    })
    expect(inPractice()).toBe(false)
    expect(title()).toBe('This diagram lives only in this browser')
    expect(buttons().map(nameOf)).toEqual([SAVE])
  })
})
