// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentCommands } from '../../commands/defs/agent'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { initPersistence, shutdownPersistence } from '../../persistence'
import { inPractice, leavePracticePage } from '../../persistence/practice'
import { visit } from '../../persistence/testing/app'
import type { AgentHarness } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { NOW_IN_BROWSER } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { leaveChatIfStillOpen } from '../chrome/TopActions'
import { focusAgentChat } from './actions'
import { agent } from './agent'
import { AgentPanel } from './AgentPanel'
import type { AgentService } from './store'
import { keyOn, LEFT, TAKEN } from './testing/keyOn'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'
import { paste, SHOT } from './testing/picturesPage'

/**
 * The chat opens ready to type, with nothing to save first before an agent can be asked: a
 * drawing that lives only in this browser is saved to the workspace as its chat opens, and where a state with no
 * message box still stands, what is typed or pasted in the chat's panel is never the drawing's. In a DOM without
 * layout; the real keys, both interfaces and the server's own save are seen in e2e/agent-opens-ready.spec.ts.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The save itself and what the drawing was before it: each case says what the server answers. */
const workspace = vi.hoisted(() => ({ saveToWorkspace: vi.fn<() => Promise<string>>(), exampleOnStage: vi.fn(() => false) }))
vi.mock('./workspace', () => workspace)

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
const COMMANDS = agentCommands()
const COMMAND_IDS = COMMANDS.map((command) => command.id)
const SAVE = 'Save to the workspace and continue'
const LIVES_HERE = 'This diagram lives only in this browser'
const NOT_ANSWERING = 'The local Superglass server is not answering, so the diagram was not saved.'

let host: HTMLDivElement
let root: Root
const untouched = agent.store.getState()
const drawingAtStart = useDoc.getState().doc

const panel = () => host.querySelector<HTMLElement>('[data-agent-panel]')!
const buttons = () => [...panel().querySelectorAll<HTMLButtonElement>('button')]
const nameOf = (button: HTMLButtonElement) => button.querySelector('.k-btn__label')?.textContent ?? button.getAttribute('aria-label') ?? ''
const button = (name: string) => buttons().find((one) => nameOf(one) === name)
const box = () => panel().querySelector<HTMLTextAreaElement>('[data-agent-message]')
const wait = () => panel().querySelector<HTMLElement>('[data-agent-wait]')
/** What the app said last: as a toast, and to a screen reader. */
const saidLast = () => [useUI.getState().toasts.at(-1)?.message, agent.store.getState().announcement.text]
const thingsToAsk = () => panel().querySelectorAll('[aria-label="Things to ask"] button').length
const draft = () => agent.store.getState().drafts[''] ?? ''

/** The server takes the drawing and this tab is linked to it under `id`, as `saveToWorkspace` does: once the server has answered. */
const saved = (id = 'checkout') => async () => {
  await Promise.resolve()
  useRemote.setState({ documentId: id })
  return id
}

/** What a save and the keyboard's way to the box take to arrive. */
const arrived = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
    vi.advanceTimersByTime(100)
  })

/** The Agent tab in front on a drawing of the browser: `alone` where the server says it answers this computer alone. */
function show(alone: boolean, service: AgentService = 'ready'): void {
  act(() => {
    agent.store.setState({ service, serviceError: null, harnesses: [CLAUDE], defaultHarness: 'claude', takesFolders: alone })
    root.render(<AgentPanel active />)
  })
}

/** As a person comes to the chat by its key from the Design tab, and the moment the keyboard takes to arrive. */
function comeByChatKey(): void {
  act(() => useUI.getState().setSidePanel('design'))
  act(() => {
    runCommand('agent.chat')
    vi.advanceTimersByTime(100)
  })
}

/** Every letter typed with the keyboard where it stands; answers what became of each key. */
function typed(words: string): Array<{ taken: boolean; reachedTheApp: boolean }> {
  return [...words].map((letter) => keyOn(document.activeElement as HTMLElement, letter))
}

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  localStorage.clear()
  sessionStorage.clear()
  // The chat asks no server here: where its look stands is each case's to say.
  vi.spyOn(agent, 'check').mockResolvedValue()
  workspace.saveToWorkspace.mockReset().mockImplementation(saved())
  workspace.exampleOnStage.mockReset().mockReturnValue(false)
  registerCommands(splitDefs(COMMANDS))
  useRemote.setState({ connected: true, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  shutdownPersistence()
  leavePracticePage()
  visit()
  unregisterCommands(COMMAND_IDS)
  forgetCommandMeta(COMMAND_IDS)
  agent.store.setState(untouched, true)
  useDoc.setState({ doc: drawingAtStart })
  useRemote.setState({ connected: false, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'design' })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('a drawing that lives only in this browser, as its chat opens on a server that answers this computer alone', () => {
  it('is saved to the workspace once, with no state and no button in the way, and the message box has the keyboard', async () => {
    show(true)
    comeByChatKey()
    await arrived()
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(1)
    expect([panel().textContent?.includes(LIVES_HERE), button(SAVE)]).toEqual([false, undefined])
    expect([box() !== null, document.activeElement === box()]).toEqual([true, true])
  })

  it('says once where the drawing went, as a toast and to a screen reader, and the empty chat is what it was: no line in it, its things to ask, nothing to clear', async () => {
    show(true)
    await arrived()
    expect(saidLast()).toEqual(['Saved to the workspace as “checkout”.', 'Saved to the workspace as “checkout”.'])
    expect([panel().querySelectorAll('[data-agent-app-line]').length, useUI.getState().toasts.length]).toEqual([0, 1])
    expect(thingsToAsk()).toBeGreaterThan(0)
    expect(panel().querySelector<HTMLButtonElement>('[data-agent-new-chat]')?.disabled).toBe(true)
  })

  it.each([
    ['says the name the server gave it, with the number of a name that was taken', false, 'checkout-2', 'Saved to the workspace as “checkout-2”.'],
    ['says of an example nobody changed that it is a copy of it', true, 'agent-platform-2027-3', 'Saved to the workspace as “agent-platform-2027-3”: your copy of the example.'],
  ])('%s', async (_what, example, id, line) => {
    workspace.exampleOnStage.mockReturnValue(example)
    workspace.saveToWorkspace.mockImplementation(saved(id))
    show(true)
    await arrived()
    expect(saidLast()).toEqual([line, line])
  })

  it('shows that it waits while the save is on its way, with the keyboard on the wait, and what is typed meanwhile is in the box when it comes', async () => {
    let end: () => void = () => undefined
    workspace.saveToWorkspace.mockImplementation(() => new Promise((resolve) => (end = () => void saved()().then(resolve))))
    show(true)
    comeByChatKey()
    expect([panel().textContent, button(SAVE)]).toEqual(['Saving this diagram to the workspace', undefined])
    expect(document.activeElement).toBe(wait())
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await act(async () => end())
    await arrived()
    expect([box()?.value, document.activeElement === box()]).toEqual(['hi', true])
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(1)
  })

  it('keeps what was typed at the wait when a letter is typed into the box in the moment before the save has ended: the earlier words stand before it', async () => {
    // The tab is linked to the saved drawing, and its box comes, a moment before the drawing is opened from the workspace and the save ends.
    let end: () => void = () => undefined
    workspace.saveToWorkspace.mockImplementation(async () => {
      await Promise.resolve()
      useRemote.setState({ documentId: 'checkout' })
      await new Promise<void>((opened) => (end = opened))
      return 'checkout'
    })
    show(true)
    comeByChatKey()
    expect(typed('hel')).toEqual([TAKEN, TAKEN, TAKEN])
    await arrived()
    expect([box()?.value, document.activeElement === box()]).toEqual(['hel', true])
    act(() => agent.setDraft('hell'))
    await act(async () => end())
    await arrived()
    expect(box()?.value).toBe('hell')
  })

  it('shows the state with its reason and its button where the save fails, the keyboard on the button, and does not try again by itself', async () => {
    workspace.saveToWorkspace.mockRejectedValue(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    expect([panel().textContent?.includes(LIVES_HERE), panel().textContent?.includes(NOT_ANSWERING)]).toEqual([true, true])
    expect(document.activeElement).toBe(button(SAVE))
    await arrived()
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(1)
  })

  it('says in the app\'s own voice why the chat could not start where the save fails: once, as a toast of the error\'s tone and to a screen reader', async () => {
    workspace.saveToWorkspace.mockRejectedValue(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    const said = `The chat could not start on this diagram. ${NOT_ANSWERING}`
    expect(saidLast()).toEqual([said, said])
    expect(useUI.getState().toasts.map((toast) => toast.tone)).toEqual(['error'])
  })

  it('takes that saying down as a save of the drawing comes through: an error\'s pop-up stands until it is closed, and this one is no longer so', async () => {
    workspace.saveToWorkspace.mockRejectedValueOnce(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    expect(useUI.getState().toasts.map((toast) => toast.tone)).toEqual(['error'])
    act(() => runCommand('agent.chat'))
    await arrived()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Saved to the workspace as “checkout”.'])
  })

  it('keeps what is typed on the button of a card whose save failed, a space between the words too, and asks the server nothing for it', async () => {
    workspace.saveToWorkspace.mockRejectedValue(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    expect(typed('hi there')).toEqual(Array(8).fill(TAKEN))
    await arrived()
    expect([draft(), workspace.saveToWorkspace.mock.calls.length, document.activeElement === button(SAVE)]).toEqual(['hi there', 1, true])
  })

  it('leaves a space typed on that button before any word to the button, whose own press it is', async () => {
    workspace.saveToWorkspace.mockRejectedValue(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    expect([keyOn(button(SAVE)!, ' ').taken, draft()]).toEqual([false, ''])
  })

  it.each<[string, () => void]>([
    ['a press on its button', () => button(SAVE)!.click()],
    ['the chat\'s key', () => runCommand('agent.chat')],
  ])('asks the save again at %s of a card whose save failed, once, and what was typed there is in the box', async (_how, ask) => {
    workspace.saveToWorkspace.mockRejectedValueOnce(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    act(ask)
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, box()?.value, document.activeElement === box()]).toEqual([2, 'hi', true])
  })

  it('forgets why a save failed when the tab leaves the front: the way back is a door again, which saves by itself and shows no old reason', async () => {
    workspace.saveToWorkspace.mockRejectedValueOnce(new Error(NOT_ANSWERING))
    show(true)
    comeByChatKey()
    await arrived()
    act(() => root.render(<AgentPanel active={false} />))
    expect(agent.store.getState().saveError).toBeNull()
    act(() => root.render(<AgentPanel active />))
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, box() !== null]).toEqual([2, true])
  })

  it('is not saved again by itself once it lost its place in the workspace under the open chat', async () => {
    useRemote.setState({ documentId: 'checkout' })
    show(true)
    await arrived()
    // Its file was deleted in the workspace: the link ends, the drawing stays on the stage.
    act(() => useRemote.setState({ documentId: null }))
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, button(SAVE) !== undefined]).toEqual([0, true])
  })
})

describe('a drawing that takes the stage while the Agent tab is already in front', () => {
  /** The chat opened on a drawing (saved by itself), then File's "New diagram": the link ends and another drawing is on the stage. */
  async function newDrawingWithTheTabInFront(): Promise<void> {
    show(true)
    await arrived()
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(1)
    act(() => {
      useDoc.setState({ doc: { ...drawingAtStart, id: 'another-drawing' } })
      useRemote.setState({ documentId: null })
    })
    await arrived()
  }

  it('is not saved by itself: the save is made at a door and nowhere else, and the state stands with its button', async () => {
    await newDrawingWithTheTabInFront()
    expect([workspace.saveToWorkspace.mock.calls.length, panel().textContent?.includes(LIVES_HERE), button(SAVE) !== undefined]).toEqual([1, true, true])
  })

  it('is saved by the first letter typed on that button, which is in the box with the keyboard', async () => {
    await newDrawingWithTheTabInFront()
    act(() => button(SAVE)!.focus())
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, box()?.value, document.activeElement === box()]).toEqual([2, 'hi', true])
  })

  it('is saved by itself once its chat is opened again: the tab left and brought forward', async () => {
    await newDrawingWithTheTabInFront()
    act(() => root.render(<AgentPanel active={false} />))
    act(() => root.render(<AgentPanel active />))
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, button(SAVE)]).toEqual([2, undefined])
  })

  it('is not saved by itself either when it is the drawing the chat was opened on, back on the stage after another was saved: that door was used up', async () => {
    await newDrawingWithTheTabInFront()
    act(() => runCommand('agent.chat'))
    await arrived()
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(2)
    // File's "Reopen previous diagram": the first drawing takes the stage again as the copy this browser kept.
    act(() => {
      useDoc.setState({ doc: drawingAtStart })
      useRemote.setState({ documentId: null })
    })
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, button(SAVE) !== undefined]).toEqual([2, true])
  })

  describe('at that card every door of the chat does what a press on its button does', () => {
    /** What became of the drawing and of the chat: the saves made, the tab in front, whether the message box has the keyboard. */
    const stands = () => [workspace.saveToWorkspace.mock.calls.length, useUI.getState().sidePanel, box() !== null && document.activeElement === box()]

    it.each<[string, () => void]>([
      ['on the card\'s button', () => button(SAVE)!.focus()],
      ['elsewhere in the panel', () => (panel().setAttribute('tabindex', '-1'), panel().focus())],
      ['on the page', () => (document.activeElement as HTMLElement).blur()],
    ])('the chat\'s key with the keyboard %s saves the drawing and the message box has the keyboard: the chat is not left', async (_where, stand) => {
      await newDrawingWithTheTabInFront()
      act(stand)
      act(() => runCommand('agent.chat'))
      await arrived()
      expect(stands()).toEqual([2, 'agent', true])
    })

    it('the chat\'s command run from a button of the stage, as a press on "Ask the agent to draw a factory" runs it, saves and brings the box as well', async () => {
      await newDrawingWithTheTabInFront()
      const offer = document.body.appendChild(document.createElement('button'))
      act(() => offer.focus())
      act(() => runCommand('agent.chat'))
      await arrived()
      offer.remove()
      expect(stands()).toEqual([2, 'agent', true])
    })

    /** The card stands, and the save that is asked for there next is on its way until the case ends it. */
    let end: () => void
    async function atTheCardWithASaveThatTakesItsTime(): Promise<void> {
      await newDrawingWithTheTabInFront()
      workspace.saveToWorkspace.mockImplementation(() => new Promise((resolve) => (end = () => void saved()().then(resolve))))
    }

    it('keeps for the box what is typed at the wait while the save a door asked for is on its way', async () => {
      await atTheCardWithASaveThatTakesItsTime()
      act(() => (document.activeElement as HTMLElement).blur())
      act(() => runCommand('agent.chat'))
      await arrived()
      expect(document.activeElement).toBe(wait())
      expect(typed('hi')).toEqual([TAKEN, TAKEN])
      await act(async () => end())
      await arrived()
      expect([box()?.value, ...stands()]).toEqual(['hi', 2, 'agent', true])
    })

    it('makes way for the wait while that save is on its way: no button stands there, and the keyboard is on the wait, which is no control of the kit to be let go of after a press', async () => {
      await atTheCardWithASaveThatTakesItsTime()
      act(() => runCommand('agent.chat'))
      await arrived()
      expect([wait()?.textContent, button(SAVE)]).toEqual(['Saving this diagram to the workspace', undefined])
      expect([document.activeElement === wait(), wait()?.matches('[data-k-control]')]).toEqual([true, false])
    })

    it('keeps a space typed while the card saves as it keeps a letter: "hi there" is whole in the box, and nothing is pressed', async () => {
      await atTheCardWithASaveThatTakesItsTime()
      act(() => runCommand('agent.chat'))
      await arrived()
      expect(typed('hi there')).toEqual(Array(8).fill(TAKEN))
      await act(async () => end())
      await arrived()
      expect([box()?.value, ...stands()]).toEqual(['hi there', 2, 'agent', true])
    })

    it('hands the keyboard to the wait at a press of the pointer on the card\'s own button, wherever the keyboard stood: what is typed after the press is in the box', async () => {
      await atTheCardWithASaveThatTakesItsTime()
      act(() => (document.activeElement as HTMLElement).blur())
      act(() => button(SAVE)!.click())
      expect(document.activeElement).toBe(wait())
      expect(typed('hi')).toEqual([TAKEN, TAKEN])
      await act(async () => end())
      await arrived()
      expect([box()?.value, ...stands()]).toEqual(['hi', 2, 'agent', true])
    })

    it('takes down what the link said of the new drawing as the save is said: "It is kept in this browser from here on." does not stand over "Saved to the workspace as …"', async () => {
      await newDrawingWithTheTabInFront()
      act(() => useUI.getState().toast(`This tab now shows another diagram, so it is no longer linked to "checkout" in the workspace. ${NOW_IN_BROWSER}`))
      act(() => runCommand('agent.chat'))
      await arrived()
      expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Saved to the workspace as “checkout”.'])
    })

    it('"Agent" in the top bar, which runs the chat\'s command and then leaves a chat that is still open, saves the drawing and brings the box as every door does; from that box it leaves the chat as it always did', async () => {
      await newDrawingWithTheTabInFront()
      const pressAgentInTheTopBar = () =>
        act(() => {
          runCommand('agent.chat')
          leaveChatIfStillOpen()
        })
      pressAgentInTheTopBar()
      await arrived()
      expect(stands()).toEqual([2, 'agent', true])
      pressAgentInTheTopBar()
      expect(stands()).toEqual([2, 'design', false])
    })

    it('the chat\'s key leaves the chat from the message box that a door brought, as it always did', async () => {
      await newDrawingWithTheTabInFront()
      act(() => runCommand('agent.chat'))
      await arrived()
      act(() => runCommand('agent.chat.fromField'))
      expect(stands()).toEqual([2, 'design', false])
    })
  })
})

describe('a drawing that lives only in this browser is not saved by itself', () => {
  it('on a server that does not say it answers this computer alone: the state stands as it did, with the keyboard on its button', async () => {
    show(false)
    comeByChatKey()
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, panel().textContent?.includes(LIVES_HERE)]).toEqual([0, true])
    expect(document.activeElement).toBe(button(SAVE))
  })

  it('on such a server the chat\'s key pressed again at the card is the way back to Design, and no door saves', async () => {
    show(false)
    comeByChatKey()
    await arrived()
    act(() => runCommand('agent.chat'))
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, useUI.getState().sidePanel]).toEqual([0, 'design'])
  })

  it('while it is a tutorial\'s practice drawing: saving it would end the tutorial', async () => {
    visit('?tutorial=firstSteps')
    initPersistence()
    expect(inPractice()).toBe(true)
    show(true)
    comeByChatKey()
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, panel().querySelector('[data-agent-practice]') !== null]).toEqual([0, true])
  })
})

describe('what is written in the chat\'s panel where it shows no message box', () => {
  it('on the button that saves is kept for the box and presses the button: "hello" makes one save, stands in the box with the keyboard, and no letter reaches the app', async () => {
    show(false)
    comeByChatKey()
    expect(typed('hello')).toEqual([TAKEN, TAKEN, TAKEN, TAKEN, TAKEN])
    await arrived()
    expect(workspace.saveToWorkspace).toHaveBeenCalledTimes(1)
    expect([box()?.value, document.activeElement === box()]).toEqual(['hello', true])
  })

  it('pasted on the button that saves is kept for the box as well, and is no shape on the drawing', async () => {
    show(false)
    comeByChatKey()
    expect(paste(button(SAVE)!, [], '/Users/me/code')).toBe(true)
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, box()?.value]).toEqual([1, '/Users/me/code'])
  })

  it('leaves a picture pasted on the button that saves to the page, as it was, and saves nothing', async () => {
    show(false)
    comeByChatKey()
    expect(paste(button(SAVE)!, [SHOT])).toBe(false)
    await arrived()
    expect([workspace.saveToWorkspace.mock.calls.length, draft()]).toEqual([0, ''])
  })

  it('keeps what was typed where the save fails, and the button that then saves brings it into the box', async () => {
    workspace.saveToWorkspace.mockRejectedValue(new Error(NOT_ANSWERING))
    show(false)
    comeByChatKey()
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await arrived()
    expect([draft(), panel().textContent?.includes(NOT_ANSWERING), document.activeElement === button(SAVE)]).toEqual(['hi', true, true])
    workspace.saveToWorkspace.mockImplementation(saved())
    act(() => button(SAVE)!.click())
    await arrived()
    expect([box()?.value, document.activeElement === box()]).toEqual(['hi', true])
  })

  it.each<[string, AgentService, boolean, string]>([
    ['on a tutorial\'s practice drawing', 'ready', true, 'Back to the Design tab'],
    ['with no server', 'absent', false, 'Check again'],
    ['while the chat waits for its server', 'unanswered', false, 'Check again'],
    ['on a server without the agent chat', 'unavailable', false, 'Check again'],
    ['where the agent chat could not start', 'failed', false, 'Check again'],
  ])('is dropped %s, where no box can follow: no letter and no pasted word reaches the app or is kept', (_where, service, practice, wayOut) => {
    if (practice) {
      visit('?tutorial=firstSteps')
      initPersistence()
    }
    show(true, service)
    const on = button(wayOut)!
    act(() => on.focus())
    expect(typed('hello')).toEqual([TAKEN, TAKEN, TAKEN, TAKEN, TAKEN])
    expect(paste(on, [], 'hello')).toBe(true)
    expect([draft(), workspace.saveToWorkspace.mock.calls.length]).toEqual(['', 0])
  })

  it('takes no key that types nothing: Return and Space press the button as they did, and a chord is the app\'s', () => {
    show(false)
    comeByChatKey()
    const on = button(SAVE)!
    // Whether Return and Space go on to the app is the button's own rule (the kit keeps them): the panel takes neither.
    expect([keyOn(on, 'Enter').taken, keyOn(on, ' ').taken, keyOn(on, 'k', { metaKey: true })]).toEqual([false, false, LEFT])
    expect([draft(), workspace.saveToWorkspace.mock.calls.length]).toEqual(['', 0])
  })
})

describe('from the door that opens the chat until the message box has the keyboard, however long the server takes', () => {
  /** The server's answers, each given by the case: the tab is linked to the saved drawing at `link`, the save has ended at `end`. */
  let link: () => void
  let end: () => void
  beforeEach(() => {
    workspace.saveToWorkspace.mockImplementation(async () => {
      await new Promise<void>((linked) => (link = linked))
      useRemote.setState({ documentId: 'checkout' })
      await new Promise<void>((opened) => (end = opened))
      return 'checkout'
    })
  })

  /** An answer of the server arrives and the panel is drawn anew: the clock stands still, so no later look for the box has come. */
  const answered = (answer: () => void) =>
    act(async () => {
      answer()
      for (let i = 0; i < 20; i++) await Promise.resolve()
    })

  /** As a press of the pointer on the tab "Agent" asks for the keyboard (../SidePanel.tsx), and the moment it takes to arrive. */
  function comeByThePressOnTheTab(): void {
    act(() => {
      focusAgentChat(true)
      vi.advanceTimersByTime(100)
    })
  }

  const wayOut = () => panel().querySelector<HTMLElement>('[data-agent-focus]')

  it('hands the keyboard from the wait to the message box in the redraw that brings the box: it is never on the page between them', async () => {
    show(true)
    comeByChatKey()
    expect(document.activeElement).toBe(wait())
    await answered(link)
    expect([box() !== null, document.activeElement === box()]).toEqual([true, true])
  })

  it('holds the keyboard on the wait for a press on the tab as for the key, and what is typed there is in the box', async () => {
    show(true)
    comeByThePressOnTheTab()
    expect(document.activeElement).toBe(wait())
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await answered(link)
    expect([box()?.value, document.activeElement === box()]).toEqual(['hi', true])
  })

  it('keeps the keyboard when the box goes again for a chat that is brought back, and gives it to the box that follows with what was typed meanwhile', async () => {
    useRemote.setState({ documentId: 'checkout' })
    show(true)
    comeByChatKey()
    await arrived()
    expect(document.activeElement).toBe(box())
    act(() => agent.store.setState({ restoring: { checkout: true } }))
    expect(document.activeElement).toBe(wait())
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    act(() => agent.store.setState({ restoring: {} }))
    expect([box()?.value, document.activeElement === box()]).toEqual(['hi', true])
  })

  it('gives the keyboard of the wait that the pressed button made way for to the box as the tab is linked, before the save has ended', async () => {
    show(false)
    comeByChatKey()
    act(() => button(SAVE)!.click())
    expect(document.activeElement).toBe(wait())
    await answered(link)
    expect([box() !== null, document.activeElement === box()]).toEqual([true, true])
    await answered(end)
  })

  it('gives the keyboard to the card\'s button where the save that a press on the tab asked for fails: a box follows that card, so the press stays in the chat as the key does, with what was typed', async () => {
    workspace.saveToWorkspace.mockImplementation(() => new Promise((_, refuse) => (end = () => refuse(new Error(NOT_ANSWERING)))))
    show(true)
    comeByThePressOnTheTab()
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await answered(end)
    expect([document.activeElement === button(SAVE), draft()]).toEqual([true, 'hi'])
  })

  it('gives the keyboard to the way out of a state that no box follows in the redraw that ends the wait, and drops what was typed: the next save lays nothing of it before another message', async () => {
    show(true, 'checking')
    comeByChatKey()
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    act(() => agent.store.setState({ service: 'absent' }))
    expect([wayOut() !== null, document.activeElement === wayOut(), draft()]).toEqual([true, true, ''])
    act(() => agent.store.setState({ service: 'ready' }))
    await answered(link)
    expect(box()?.value).toBe('')
  })

  it.each<[string, () => void]>([
    ['the chat\'s key', comeByChatKey],
    ['a press on the tab', () => comeByThePressOnTheTab()],
  ])('gives the keyboard to the way out of the state that follows when the box goes while a person writes: for someone who came by %s', async (_door, come) => {
    show(true)
    come()
    await answered(link)
    await answered(end)
    expect(document.activeElement).toBe(box())
    act(() => {
      useDoc.setState({ doc: { ...drawingAtStart, id: 'another-drawing' } })
      useRemote.setState({ documentId: null })
    })
    expect(document.activeElement).toBe(button(SAVE))
  })

  it('the chat\'s key leaves the chat from a wait, as it always did', () => {
    show(true)
    comeByChatKey()
    expect(document.activeElement).toBe(wait())
    act(() => runCommand('agent.chat'))
    expect(useUI.getState().sidePanel).toBe('design')
  })

  /** A press of the pointer on a place of the panel, as a browser begins it; answers whether the browser was kept from handing the keyboard on. */
  function pressBegins(on: HTMLElement): boolean {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void on.dispatchEvent(down))
    return down.defaultPrevented
  }

  it('keeps the keyboard on the wait at a press of the pointer on a bare place of the panel, and what is typed after it is in the box', async () => {
    show(true)
    comeByChatKey()
    expect([pressBegins(panel()), document.activeElement === wait()]).toEqual([true, true])
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    await answered(link)
    expect([box()?.value, document.activeElement === box()]).toEqual(['hi', true])
  })

  it('gives the keyboard to the wait at such a press for someone whose keyboard was on the page: who presses in the chat is in it', () => {
    show(true)
    comeByChatKey()
    act(() => wait()!.blur())
    expect([pressBegins(panel()), document.activeElement === wait()]).toEqual([true, true])
  })

  it('leaves a press on the wait itself to the browser, which gives it the keyboard, and a press on a bare place where a box or a card stands as it was', async () => {
    show(true)
    comeByChatKey()
    expect(pressBegins(wait()!)).toBe(false)
    await answered(link)
    expect(pressBegins(panel())).toBe(false)
  })

  it('lets the keyboard go after a press where the wait ends in a state with no box: it is not left on a button nobody tabbed to', () => {
    show(true, 'checking')
    comeByThePressOnTheTab()
    expect(document.activeElement).toBe(wait())
    act(() => agent.store.setState({ service: 'absent' }))
    expect(document.activeElement).toBe(document.body)
  })

  it('keeps a space typed at a wait as it keeps a letter', async () => {
    show(true)
    comeByChatKey()
    expect(typed('a b')).toEqual([TAKEN, TAKEN, TAKEN])
    await answered(link)
    expect(box()?.value).toBe('a b')
  })

  it('takes the last kept letter for Delete at a wait, and nothing where nothing was kept: the key is never the drawing\'s', async () => {
    useRemote.setState({ documentId: 'checkout' })
    agent.store.setState({ drafts: { checkout: 'see ' } })
    show(true, 'checking')
    comeByChatKey()
    expect(keyOn(wait()!, 'Backspace')).toEqual(TAKEN)
    expect(typed('ad')).toEqual([TAKEN, TAKEN])
    expect(keyOn(wait()!, 'Backspace')).toEqual(TAKEN)
    expect(typed('dd')).toEqual([TAKEN, TAKEN])
    act(() => agent.store.setState({ service: 'ready' }))
    // After the draft the box held from before: the order typed.
    expect([box()?.value, document.activeElement === box()]).toEqual(['see add', true])
  })

  it.each(['Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'])('drops %s at a wait: it does nothing and never reaches the app', async (key) => {
    show(true)
    comeByChatKey()
    expect(typed('hi')).toEqual([TAKEN, TAKEN])
    expect([keyOn(wait()!, key), keyOn(wait()!, key, { shiftKey: true })]).toEqual([TAKEN, TAKEN])
    await answered(link)
    expect([box()?.value, agent.store.getState().chats.checkout?.turns.length]).toEqual(['hi', 0])
  })

  it('keeps a function key at a wait from the app and leaves it its own doing in the browser', () => {
    show(true)
    comeByChatKey()
    expect(keyOn(wait()!, 'F5')).toEqual({ taken: false, reachedTheApp: false })
  })

  it('leaves Esc, a chord with Cmd, Ctrl or Option and a key that is only held for another to the app at a wait, as they were', () => {
    show(true)
    comeByChatKey()
    const on = wait()!
    expect([keyOn(on, 'Escape'), keyOn(on, 'j', { metaKey: true }), keyOn(on, 'j', { ctrlKey: true }), keyOn(on, 'j', { altKey: true }), keyOn(on, 'Shift', { shiftKey: true })]).toEqual([LEFT, LEFT, LEFT, LEFT, LEFT])
    expect(draft()).toBe('')
  })

  it('keeps words pasted at a wait for the box as it keeps typed ones', async () => {
    show(true)
    comeByChatKey()
    expect(paste(wait()!, [], '/Users/me/code')).toBe(true)
    await answered(link)
    expect(box()?.value).toBe('/Users/me/code')
  })
})
