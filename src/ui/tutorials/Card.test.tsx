// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { ArchDocument } from '../../model/types'
import { useKeeping } from '../../persistence/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FROM_KEY } from '../../tutorials/address'
import { end, start } from '../../tutorials/engine'
import { TUTORIALS_KEY } from '../../tutorials/progress'
import { toCard, told, toLeave } from '../../tutorials/running'
import { useTutorial } from '../../tutorials/store'
import { LIMITS } from '../../tutorials/waiting'
import { agent } from '../agent/agent'
import { forgetSlash, typesSlashOnDigitRow } from '../chrome/paletteKey'
import { Card } from './Card'

/*
 * The tutorial's card on the page, in a DOM without layout: what it says at each moment, which buttons it has,
 * that it says each task once to a screen reader, and that it never takes the keyboard. Where it stands, how
 * tall it is and the ring are measured in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../persistence/practice', async () => {
  const { useDoc } = await import('../../store/docStore')
  return {
    practiceAsked: () => 'firstSteps',
    inPractice: () => true,
    putPractice: (drawing: ArchDocument) => {
      useDoc.setState({ doc: drawing, past: [], future: [], dirty: false })
      return true
    },
  }
})

/** What the card's fourth button says where nobody can be asked here, and where a tutorial's turn can be sent. */
const COPY = 'Copy the question'
const ASK = 'Ask the agent'
const chatAtStart = agent.store.getState()
const keepingAtStart = useKeeping.getState()
/** The chat has looked: a server that takes a turn about a tutorial, and an agent that can answer. */
const somebodyToAsk = () => agent.store.setState({ service: 'ready', tutorials: true, harnesses: [{ id: 'claude', name: 'Claude Code', installed: true }], defaultHarness: 'claude' })

let host: HTMLDivElement
let root: Root
let copied: string[]

const card = () => document.querySelector<HTMLElement>('[data-tutorial-card]')
const text = (selector: string) => card()?.querySelector(selector)?.textContent ?? null
const buttons = () => [...(card()?.querySelectorAll('button') ?? [])].map((button) => button.textContent?.trim())
const pack = () => Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Pack')!
const button = (name: string) => card()?.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`) ?? null
const press = (name: string) => act(() => button(name)!.click())
/** A change of the app's, and what the engine queued for after it. */
const change = async (make: () => void): Promise<void> => {
  await act(async () => {
    make()
    for (let i = 0; i < 4; i++) await Promise.resolve()
  })
}

beforeEach(async () => {
  LIMITS.wait = 0
  window.localStorage.clear()
  window.sessionStorage.clear()
  // As on a real page: a tutorial runs in a practice session, and the chat asks no server here (where its look
  // stands is each test's to say).
  useKeeping.setState({ browserCopy: 'practice' })
  vi.spyOn(agent, 'check').mockResolvedValue()
  copied = []
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void copied.push(text) }, configurable: true })
  useUI.setState({ zoomPercent: 100, viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null, sidePanel: 'design', showUI: true, toasts: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <div className="app__overlay">
        <Card />
      </div>,
    ),
  )
  await act(async () => {
    await start('firstSteps')
  })
})

afterEach(() => {
  act(() => end())
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  agent.store.setState(chatAtStart, true)
  useKeeping.setState(keepingAtStart, true)
})

describe('the card', () => {
  it('is a named region that floats on the stage, says the task and how far the tutorial is, and has a way out', () => {
    expect(card()?.getAttribute('role')).toBe('region')
    expect(card()?.getAttribute('aria-label')).toBe('Tutorial')
    expect(card()?.hasAttribute('data-stage-bar')).toBe(true)
    expect(card()?.parentElement?.className).toBe('app__overlay')
    expect(text('.tutorial-card__title')).toBe('First steps')
    expect(text('[data-tutorial-count]')).toBe('1 of 9')
    expect(text('[data-tutorial-say]')).toMatch(/^Zoom in: press .+, or scroll\.$/)
    expect(text('[data-tutorial-then]')).toBeNull()
    expect(buttons()).toEqual(['Back', 'Do it for me', COPY, 'Leave'])
  })

  it('never takes the keyboard: not as it appears, not as a task is done, not on a press of its button', async () => {
    expect(document.activeElement).toBe(document.body)
    await change(() => useUI.setState({ zoomPercent: 125 }))
    expect(text('[data-tutorial-count]')).toBe('2 of 9')
    expect(document.activeElement).toBe(document.body)
    press('leave')
    expect(card()?.contains(document.activeElement)).toBe(false)
  })

  it('says each task once to a screen reader, and "Done." when one is done', async () => {
    const polite = () => card()!.querySelector('[data-tutorial-polite]')!
    expect(polite().getAttribute('aria-live')).toBe('polite')
    expect(polite().textContent).toMatch(/^Zoom in: press .+, or scroll\.$/)
    const first = polite().lastElementChild
    await change(() => useUI.setState({ zoomPercent: 125 }))
    expect(polite().textContent).toMatch(/^Done\. Click the shape named Pack/)
    // New nodes each time: what is said again is heard again.
    expect(polite().lastElementChild).not.toBe(first)
    const done = polite().firstElementChild
    await change(() => useUI.setState({ selection: { nodeIds: [pack().id], edgeIds: [] } }))
    expect(polite().textContent).toMatch(/^Done\. Press .+\.$/)
    expect(polite().firstElementChild).not.toBe(done)
  })

  it('keeps what the task just done says to look at, with a tick, above the next sentence', async () => {
    expect(text('[data-tutorial-then]')).toBeNull()
    await change(() => useUI.setState({ zoomPercent: 125 }))
    expect(text('[data-tutorial-then]')).toBe('This is a practice drawing: nothing here is kept.')
    expect(card()!.querySelector('[data-tutorial-then] svg')).not.toBeNull()
    expect(text('[data-tutorial-say]')).toMatch(/^Click the shape named Pack/)
  })

  it('folds when it is left, says where, and goes on from there', async () => {
    await change(() => useUI.setState({ zoomPercent: 125 }))
    press('leave')
    expect(card()?.getAttribute('data-phase')).toBe('left')
    expect(text('[data-tutorial-count]')).toBe('Left at 2 of 9')
    expect(text('[data-tutorial-say]')).toBeNull()
    expect(buttons()).toEqual(['Continue', 'Close this tab'])
    expect(JSON.parse(window.localStorage.getItem(TUTORIALS_KEY)!).left).toEqual({ firstSteps: 2 })
    press('continue')
    expect(text('[data-tutorial-count]')).toBe('2 of 9')
    expect(buttons()).toEqual(['Back', 'Do it for me', COPY, 'Leave'])
  })

  it('has "Back" and "Do it for me" beside "Leave": no task is before the first, and nothing is offered to put back while the task can be done', () => {
    const button = (name: string) => card()!.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`)
    expect(button('taskBack')?.disabled).toBe(true)
    expect(button('doIt')?.disabled).toBe(false)
    expect(button('putBack')).toBeNull()
    expect(text('[data-tutorial-note]')).toBeNull()
  })

  it('says its one sentence, with "Put it back", where the task cannot be done as the app stands', async () => {
    await change(() => useUI.setState({ appMode: 'basic' }))
    expect(text('[data-tutorial-note="amiss"]')).toBe('This task is done in the AI factory interface.')
    expect(buttons()).toEqual(['Put it back', 'Back', 'Do it for me', COPY, 'Leave'])
    await change(() => useUI.setState({ appMode: 'factory' }))
    expect(text('[data-tutorial-note]')).toBeNull()
    expect(buttons()).toEqual(['Back', 'Do it for me', COPY, 'Leave'])
  })

  it('asks for the chat\'s look as it appears: what its fourth button says at the first reading is no guess', () => {
    expect(agent.check).toHaveBeenCalledTimes(1)
  })

  it('reads "Ask the agent" where a tutorial\'s turn can be sent, and "Copy the question" again where nobody can be asked', () => {
    expect(button('ask')?.textContent).toBe(COPY)
    act(() => somebodyToAsk())
    expect(buttons()).toEqual(['Back', 'Do it for me', ASK, 'Leave'])
    // The agent is signed out, or the server takes no turn about a tutorial.
    act(() => agent.store.setState({ harnesses: [{ id: 'claude', name: 'Claude Code', installed: true, signedOut: true }] }))
    expect(button('ask')?.textContent).toBe(COPY)
    act(() => somebodyToAsk())
    act(() => agent.store.setState({ tutorials: false }))
    expect(button('ask')?.textContent).toBe(COPY)
  })

  it('says what its button for a question will do before it is pressed, as the keyboard comes to it: with nobody to ask, and with somebody', async () => {
    // jsdom has no `:focus-visible`: here it stands for "the keyboard put the focus there".
    const matches = Element.prototype.matches
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' || matches.call(this, selector)
    })
    const saidAtFocus = async (): Promise<string | null> => {
      await act(async () => {
        button('ask')!.blur()
        button('ask')!.focus()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      return document.querySelector('[role="tooltip"]')?.textContent ?? null
    }
    expect(await saidAtFocus()).toBe('Copies “What do I do now?” with what this tutorial has shown so far, to paste into any assistant.')
    act(() => somebodyToAsk())
    expect(await saidAtFocus()).toBe('Opens a chat about this tutorial with “What do I do now?” ready. Nothing is sent until you press Enter.')
  })

  it('names, once the tutorial has ended, the key that brings the keyboard to its buttons and takes it back, and that key does both: the first of them, then the drawing', () => {
    const says = () => text('[data-tutorial-keys]')
    const during = says()
    act(() => useTutorial.setState({ phase: 'ended' }))
    const went = toCard()
    const on = document.activeElement?.getAttribute('data-tutorial-button')
    const back = toCard()

    expect(during).toBeNull()
    expect(says()).toMatch(/^Press .+, then .+ and .+, to choose one of these buttons; .+ again goes back to the drawing\.$/)
    expect([went, on, back, card()?.contains(document.activeElement)]).toEqual([true, 'next', true, false])
  })

  it('says those keys in a line of their own name, which the sheet draws as it draws a task’s sentence (./endedKeys.css.test.ts), and not as a small grey note', () => {
    act(() => useTutorial.setState({ phase: 'ended' }))

    expect(document.querySelector('[data-tutorial-keys]')?.className).toBe('tutorial-card__keys')
  })

  it('what an agent is told ends by naming the buttons the card has at that moment, in the card\'s own words: with a task in hand, where it cannot be done, once it was left and once it is finished', async () => {
    /** The buttons that what is told names after "On the card,"; and the card's own, but for the one that asks (whoever reads the line is the one asked). */
    const named = () => [...told()!.lines().join(' ').split('On the card, ').at(-1)!.matchAll(/“([^”]+)”/g)].map((match) => match[1]).sort()
    const onCard = () => buttons().filter((name) => name !== COPY).sort()
    expect([named(), onCard()]).toEqual([['Back', 'Do it for me', 'Leave'], ['Back', 'Do it for me', 'Leave']])
    await change(() => useUI.setState({ appMode: 'basic' }))
    expect([named(), onCard()]).toEqual([['Back', 'Do it for me', 'Leave', 'Put it back'], ['Back', 'Do it for me', 'Leave', 'Put it back']])
    await change(() => useUI.setState({ appMode: 'factory' }))
    press('leave')
    expect([named(), onCard()]).toEqual([['Close this tab', 'Continue'], ['Close this tab', 'Continue']])
    // Finished, in a tab of the tutorial's own; then in a tab that showed something before the tutorial took it.
    act(() => useTutorial.setState({ phase: 'ended' }))
    expect(named()).toEqual(onCard())
    expect(named()).toEqual(expect.arrayContaining(['All tutorials', 'Close this tab']))
    expect(named().some((name) => name.startsWith('Next: '))).toBe(true)
    window.sessionStorage.setItem(FROM_KEY, 'http://localhost/')
    act(() => useTutorial.setState({ phase: 'left' }))
    act(() => useTutorial.setState({ phase: 'ended' }))
    expect(named()).toEqual(onCard())
    expect(named()).toContain('Back to where I was')
  })

  it('"Copy the question" copies what an agent would be told with the question, says so, and leaves the tutorial at its task', async () => {
    const lines = told()!.lines()
    press('ask')
    await act(async () => {
      await Promise.resolve()
    })
    expect(copied).toEqual([['I am doing a tutorial of the app Superglass.', ...lines, 'My question: What do I do now?'].join('\n')])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toContain('Copied the question. Paste it into any assistant.')
    expect([card()?.getAttribute('data-phase'), text('[data-tutorial-count]'), useUI.getState().sidePanel]).toEqual(['task', '1 of 9', 'design'])
  })

  it('"Copy the question" says that the question was not copied where the browser refuses, and tells nobody to select a text that is not on the screen', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('refused')) }, configurable: true })
    press('ask')
    await act(async () => {
      await Promise.resolve()
    })
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['The browser did not let this page copy the question.'])
  })

  it('"Ask the agent" brings the Agent tab forward with "What do I do now?" in its message box, and sends nothing', () => {
    act(() => somebodyToAsk())
    const sent = vi.spyOn(agent, 'send')
    press('ask')
    expect([useUI.getState().sidePanel, agent.currentDraft()]).toEqual(['agent', 'What do I do now?'])
    expect(sent).not.toHaveBeenCalled()
    expect(copied).toEqual([])
    expect(text('[data-tutorial-count]')).toBe('1 of 9')
  })

  it('"Ask the agent" keeps what is typed in the message box', () => {
    act(() => somebodyToAsk())
    act(() => agent.setDraft('Why two shapes?'))
    press('ask')
    expect([useUI.getState().sidePanel, agent.currentDraft()]).toEqual(['agent', 'Why two shapes?'])
  })

  it('"Ask the agent" brings the panels back where they were hidden: the chat it fills is on the screen', () => {
    act(() => somebodyToAsk())
    act(() => useUI.getState().setShowUI(false))
    press('ask')
    expect([useUI.getState().showUI, useUI.getState().sidePanel]).toEqual([true, 'agent'])
  })

  it('its button for a question waits while the card carries the task\'s keys out, and the engine then names no task in hand: the command of the same name is greyed by that', async () => {
    await change(() => useTutorial.setState({ doing: true }))
    expect([button('ask')?.disabled, told()?.task]).toEqual([true, null])
    await change(() => useTutorial.setState({ doing: false }))
    expect([button('ask')?.disabled, told()?.task?.number]).toEqual([false, 1])
  })

  it('takes the keyboard to "Leave" when Escape has nothing else to do, says what Enter and Escape do there, and gives it back', () => {
    const leave = card()!.querySelector<HTMLButtonElement>('[data-tutorial-button="leave"]')!
    let moved = false
    act(() => void (moved = toLeave()))
    expect(moved).toBe(true)
    expect(document.activeElement).toBe(leave)
    expect(text('[data-tutorial-note="leave"]')).toBe('Enter leaves the tutorial. Esc goes back to the drawing.')
    // Escape once more: back to the drawing, and the card stops saying it.
    act(() => void toLeave())
    expect(document.activeElement).toBe(document.body)
    expect(text('[data-tutorial-note]')).toBeNull()
    // Enter on "Leave" is the button's own press: the tutorial is left.
    act(() => void toLeave())
    press('leave')
    expect(card()?.getAttribute('data-phase')).toBe('left')
    expect(toLeave()).toBe(false)
  })

  it('names for the list of commands the chord that is not the slash, from the key press on that shows that this keyboard types its slash on the row of digits', async () => {
    const list = 'help.palette'
    registerCommands([{ id: list, title: 'Find a command', group: 'Help', keys: ['Mod+K', '/'], run: () => {} }])
    forgetSlash()
    try {
      // The second task of the tutorial that teaches the list's key: "Press /, type …".
      await act(async () => {
        await start('factoryByKeys')
      })
      await change(() => useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes), edgeIds: [] }))
      const keyOfTheList = () => card()?.querySelector('[data-tutorial-say] kbd')?.textContent
      expect([useUI.getState().appMode, card()?.getAttribute('data-task'), keyOfTheList()]).toEqual(['factory', 'pick', '/'])
      // As a German or a Nordic keyboard sends its slash: in AI factory that key is another command's.
      const slash = new KeyboardEvent('keydown', { key: '/', code: 'Digit7', shiftKey: true })
      expect(typesSlashOnDigitRow(slash)).toBe(true)
      act(() => void window.dispatchEvent(slash))
      expect(keyOfTheList()).toMatch(/K$/)
      expect(text('[data-tutorial-say]')).not.toContain('/')
    } finally {
      unregisterCommands([list])
      forgetSlash()
    }
  })

  describe('while the drawing is put back', () => {
    const button = (name: string) => card()!.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`)

    /** "Back" at the second task: the drawing is being put back for the first, and goes on being: no stage comes here. */
    beforeEach(async () => {
      await change(() => useUI.setState({ zoomPercent: 125 }))
      LIMITS.wait = 60_000
      press('taskBack')
    })

    it('says so, with the task that is being opened in its head', () => {
      expect(card()?.getAttribute('data-phase')).toBe('opening')
      expect(card()?.textContent).toContain('Putting the drawing back')
      expect(text('[data-tutorial-count]')).toBe('1 of 9')
    })

    it.each([
      ['a dialog or the list', 'dialog', 'Waiting until you close what you opened'],
      ['a name that is being typed', 'name', 'Waiting until you finish the name'],
    ] as const)('says that it waits for the person, and for what, in place of that while the putting back waits for %s they hold', async (_what, held, line) => {
      await change(() => useTutorial.setState({ waitsFor: held }))
      expect(card()?.textContent).toContain(line)
      expect(card()?.textContent).not.toContain('Putting the drawing back')
      expect(card()?.querySelector('.k-spinner')).toBeNull()
    })

    it('never disables "Leave": the other buttons wait', () => {
      expect([button('taskBack')?.disabled, button('doIt')?.disabled, button('ask')?.disabled, button('leave')?.disabled]).toEqual([true, true, true, false])
    })

    it('takes the keyboard to "Leave" when Escape has nothing else to do, and says what Enter does there', () => {
      let moved = false
      act(() => void (moved = toLeave()))
      expect([moved, document.activeElement]).toEqual([true, button('leave')])
      expect(text('[data-tutorial-note="leave"]')).toBe('Enter leaves the tutorial. Esc goes back to the drawing.')
    })

    it('folds on "Leave" at the task that was being opened, and the browser remembers that task', () => {
      press('leave')
      expect(card()?.getAttribute('data-phase')).toBe('left')
      expect(text('[data-tutorial-count]')).toBe('Left at 1 of 9')
      expect(buttons()).toEqual(['Continue', 'Close this tab'])
      expect(JSON.parse(window.localStorage.getItem(TUTORIALS_KEY)!).left).toEqual({ firstSteps: 1 })
    })

    it('stays folded once it was left: the putting back that was under way has stopped', async () => {
      press('leave')
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30))
      })
      expect(card()?.getAttribute('data-phase')).toBe('left')
    })

    it('opens the task anew on "Continue" after it was left', async () => {
      press('leave')
      // No stage is waited for this time: the task begins as soon as the drawing is back.
      LIMITS.wait = 0
      press('continue')
      await vi.waitFor(() => expect(card()?.getAttribute('data-phase')).toBe('task'))
      expect(text('[data-tutorial-count]')).toBe('1 of 9')
      expect(buttons()).toEqual(['Back', 'Do it for me', COPY, 'Leave'])
    })
  })

  it('stays as it stood from the moment a press of the pointer begins inside it until the press has been delivered: nothing moves under a press', async () => {
    const button = (name: string) => card()!.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`)!
    await change(() => useUI.setState({ zoomPercent: 125 }))
    expect(text('[data-tutorial-count]')).toBe('2 of 9')
    // Escape moved the keyboard to "Leave": a line stands under the sentence.
    act(() => void toLeave())
    expect(text('[data-tutorial-note="leave"]')).not.toBeNull()
    // The pointer goes down on "Back": the press takes the keyboard from "Leave", and the line would go.
    act(() => void button('taskBack').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    act(() => button('leave').blur())
    expect(text('[data-tutorial-note="leave"]'), 'the line stays while the press lasts').not.toBeNull()
    // And the press itself may do the task it is made at: the card still shows that task, and the button is its.
    await change(() => useUI.setState({ selection: { nodeIds: [pack().id], edgeIds: [] } }))
    expect(text('[data-tutorial-count]')).toBe('2 of 9')
    // Released on the button it went down on: "Back" of task 2 is task 1, not task 2.
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup'))
      button('taskBack').click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(card()?.getAttribute('data-phase')).not.toBeNull()
    await vi.waitFor(() => expect(text('[data-tutorial-count]')).toBe('1 of 9'))
    expect(text('[data-tutorial-note]')).toBeNull()
  })

  it('keeps a task\'s sentence in the polite region while the drawing is put back for the same task: it is said once', async () => {
    const polite = () => card()!.querySelector('[data-tutorial-polite]')!
    const said = polite().lastElementChild
    expect(said?.textContent).toMatch(/^Zoom in/)
    await act(async () => {
      card()!.querySelector<HTMLButtonElement>('[data-tutorial-button="doIt"]')!.click()
      await Promise.resolve()
    })
    // Whether the drawing is still being put back or the task has begun again: the very node that was said.
    expect(polite().lastElementChild).toBe(said)
    await vi.waitFor(() => expect(card()?.getAttribute('data-phase')).toBe('task'))
    expect(polite().lastElementChild).toBe(said)
    expect(text('[data-tutorial-count]')).toBe('1 of 9')
  })

  it('goes with the tutorial when the tab stops being a practice drawing\'s', async () => {
    const { doc } = useDoc.getState()
    const practice = await import('../../persistence/practice')
    const spy = vi.spyOn(practice, 'inPractice').mockReturnValue(false)
    await change(() => useDoc.setState({ doc: { ...doc, id: 'd_other' } }))
    expect(card()).toBeNull()
    spy.mockRestore()
  })
})
