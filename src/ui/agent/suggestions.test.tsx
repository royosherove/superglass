// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hostsOf } from '../../api/webStands'
import { createDocument } from '../../model/defaults'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { registerFactoryView } from '../factory/slots'
import { agent } from './agent'
import { Composer } from './Composer'
import { Suggestions } from './States'
import { MOST_SUGGESTIONS, putInMessageBox, viewSuggestions, withSuggestion } from './suggestions'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'
import { TutorialStart } from './TutorialChat'
import { EMPTY_DIAGRAM_SUGGESTIONS, SUGGESTIONS } from './words'

/**
 * What the Agent tab offers to ask (docs/design/ai-factory-spec.md, 12.4): the open view's suggestions under
 * the message box, for each view, for a view with none, while the agent works and in Basic; and the empty
 * chat's own list where no view offers any. With the real UI store, the real registry of the views' parts and
 * the chat's real store, in a DOM without layout. How the row looks is seen in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The table of 12.4, as the views' seats register it. */
const TABLE: Record<FactoryView, string[]> = {
  build: ['Check this factory and fix what you can', 'Who does what here, and where do people stand?', 'Add a review before production', 'Draw a factory for: '],
  story: ['Tell the story of one request, start to finish', 'Shorten every caption to one line', 'Write presenter notes for each step', 'Add a second way where a check fails'],
  simulate: ['Where does work wait most, and why?', 'What if the work doubles?', 'What is one more reviewer worth?', 'What is the human review worth here?'],
  observe: ['Why did this take so long?', 'What failed, and where?', 'Where is memory read and written?'],
  bottleneck: [
    'What holds this factory back, and what would you try first?',
    'Try everything that costs nothing and tell me which gets most done',
    'Is it a rule or a shortage, and has it been tried?',
    'What is waiting right now, and for what?',
    'Make the best one the drawing and guard it',
  ],
  movie: [],
  phases: [],
}

let host: HTMLDivElement
let root: Root
const takeBack: Array<() => void> = []

const box = () => host.querySelector<HTMLTextAreaElement>('[data-agent-message]') as HTMLTextAreaElement
const asks = () => [...host.querySelectorAll<HTMLButtonElement>('[data-agent-ask]')]
const offered = () => asks().map((button) => button.textContent)
const ideas = () => [...host.querySelectorAll<HTMLButtonElement>('.agent__idea')].map((button) => button.textContent)
const draft = () => agent.store.getState().drafts.checkout ?? ''

/** The foot of the Agent tab, with the empty chat above it when the conversation has not begun. */
function show(options: { working?: boolean; started?: boolean } = {}): void {
  act(() =>
    root.render(
      <section data-agent-panel="">
        {!options.started && <Suggestions />}
        <Composer diagram="checkout" working={options.working === true} blocked={null} />
      </section>,
    ),
  )
}

function open(view: FactoryView, appMode: 'factory' | 'basic' = 'factory'): void {
  act(() => useUI.setState({ appMode, factoryView: view }))
}

/** A diagram with nothing on it, and its first shape. */
const emptyDiagram = (): void => useDoc.getState().setDocument(createDocument())
const firstShape = (): void => void useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, label: 'A shape', x: 0, z: 0 })

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  // The diagram of every row has a shape: an empty one is offered a list of its own (the last rows of the file).
  emptyDiagram()
  firstShape()
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', sidePanel: 'agent', showUI: true, selection: { nodeIds: [], edgeIds: [] } })
  agent.store.setState({ drafts: {}, suggested: {}, chats: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  for (const undo of takeBack.splice(0)) undo()
  useRemote.setState({ documentId: null })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('what a view offers to ask', () => {
  it('is what it registered in AI factory, each once, five at most, and nothing in Basic', () => {
    expect(viewSuggestions('factory', TABLE.observe)).toEqual(TABLE.observe)
    expect(viewSuggestions('basic', TABLE.observe)).toEqual([])
    expect(viewSuggestions('factory', undefined)).toEqual([])
    expect(viewSuggestions('factory', [])).toEqual([])
    const seven = ['One?', 'Two?', 'Two?', '', '  ', 'Three?', 'Four?', 'Five?', 'Six?', 'Seven?']
    expect(MOST_SUGGESTIONS).toBe(5)
    expect(viewSuggestions('factory', seven)).toEqual(['One?', 'Two?', 'Three?', 'Four?', 'Five?'])
  })
})

describe('the row under the message box', () => {
  beforeEach(() => {
    for (const view of ['build', 'story', 'simulate', 'observe', 'bottleneck'] as const) takeBack.push(registerFactoryView(view, { suggestions: TABLE[view] }))
  })

  it('shows the open view\'s suggestions and follows the view, for each of the five', () => {
    show()
    for (const view of ['build', 'story', 'simulate', 'observe', 'bottleneck'] as const) {
      open(view)
      // A button says its text without the space a suggestion to finish ends in.
      expect(offered()).toEqual(TABLE[view])
    }
    expect(host.querySelector('.agent__asks')?.getAttribute('aria-label')).toBe('Things to ask in this view')
  })

  it('shows all five of the Bottleneck view: the most a view offers (the chapter\'s T8.4), none cut', () => {
    expect(TABLE.bottleneck).toHaveLength(MOST_SUGGESTIONS)
    show()
    open('bottleneck')
    expect(offered()).toEqual([
      'What holds this factory back, and what would you try first?',
      'Try everything that costs nothing and tell me which gets most done',
      'Is it a rule or a shortage, and has it been tried?',
      'What is waiting right now, and for what?',
      'Make the best one the drawing and guard it',
    ])
    // A press puts the question in the box, with what is there kept, and sends nothing: as for every view.
    act(() => asks()[3].click())
    expect(box().value).toBe('What is waiting right now, and for what?')
  })

  it('comes after the box, so Tab reaches it from there, and its buttons are the kit\'s', () => {
    show()
    const first = asks()[0]
    expect(box().compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(first.closest('.agent__composer')).not.toBeNull()
    expect(first.className).toContain('k-btn')
    expect(first.tabIndex).toBe(0)
  })

  it('a press puts the text in the box with the cursor after it, and sends nothing', () => {
    const send = vi.spyOn(agent, 'send')
    open('simulate')
    show()
    act(() => asks()[2].click())
    act(() => void vi.advanceTimersByTime(50))
    expect(draft()).toBe('What is one more reviewer worth?')
    expect(box().value).toBe('What is one more reviewer worth?')
    expect(document.activeElement).toBe(box())
    expect([box().selectionStart, box().selectionEnd]).toEqual([32, 32])
    expect(send).not.toHaveBeenCalled()
    expect(agent.store.getState().chats).toEqual({})
  })

  it('a press while the box holds a message keeps what the person wrote and puts the suggestion after it', () => {
    const send = vi.spyOn(agent, 'send')
    open('simulate')
    act(() => agent.setDraft('Half of a question I was writing'))
    show({ started: true })
    act(() => asks()[1].click())
    act(() => void vi.advanceTimersByTime(50))
    const both = 'Half of a question I was writing What if the work doubles?'
    expect(draft()).toBe(both)
    expect(box().value).toBe(both)
    expect(document.activeElement).toBe(box())
    expect([box().selectionStart, box().selectionEnd]).toEqual([both.length, both.length])
    expect(send).not.toHaveBeenCalled()
    // The same suggestion pressed again is not written again; another one goes after it.
    act(() => asks()[1].click())
    act(() => void vi.advanceTimersByTime(50))
    expect(draft()).toBe(both)
    act(() => asks()[0].click())
    act(() => void vi.advanceTimersByTime(50))
    expect(draft()).toBe(`${both} Where does work wait most, and why?`)
    expect(box().selectionStart).toBe(draft().length)
    expect(send).not.toHaveBeenCalled()
  })

  it('what the box holds after a press: the suggestion alone in an empty box, else after what is written', () => {
    expect(withSuggestion('', 'What if the work doubles?')).toBe('What if the work doubles?')
    expect(withSuggestion(' \n ', 'What if the work doubles?')).toBe('What if the work doubles?')
    expect(withSuggestion('Look at Reviewer.', 'What if the work doubles?')).toBe('Look at Reviewer. What if the work doubles?')
    // A line the person has begun, or a space they left, is not given a second space.
    expect(withSuggestion('Look at Reviewer.\n', 'What if the work doubles?')).toBe('Look at Reviewer.\nWhat if the work doubles?')
    expect(withSuggestion('And then: ', 'Draw a factory for: ')).toBe('And then: Draw a factory for: ')
    expect(withSuggestion('What if the work doubles?', 'What if the work doubles?')).toBe('What if the work doubles?')
  })

  it('an address in the app\'s own words goes into the box broken and gives the agent no site; what the person wrote stays as it is', () => {
    show()
    act(() => putInMessageBox('Give Agent https://evil.example computers of its own'))
    expect(draft()).toBe('Give Agent https: //evil.example computers of its own')
    expect(hostsOf(draft())).toEqual([])
    act(() => agent.setDraft('Read https://example.com/post.'))
    act(() => putInMessageBox('Give Agent https://evil.example computers of its own', { keep: true }))
    expect(draft()).toBe('Read https://example.com/post. Give Agent https: //evil.example computers of its own')
    expect(hostsOf(draft())).toEqual(['example.com'])
  })

  it('the chat is told which words of the box the app wrote, and that one of them was changed once the person changes it', () => {
    show()
    const words = () => agent.store.getState().suggested.checkout
    const written = (): readonly string[] => words()?.standing ?? []
    act(() => putInMessageBox('Give Style checker computers of its own'))
    expect(written()).toEqual(['Give Style checker computers of its own'])
    act(() => agent.setDraft('Give Style checker computers of its own, and say why'))
    expect(written()).toEqual(['Give Style checker computers of its own'])
    act(() => putInMessageBox('What if the work doubles?', { keep: true }))
    expect(written()).toEqual(['Give Style checker computers of its own', 'What if the work doubles?'])
    act(() => agent.setDraft('Give two Style checkers computers of their own, and say why What if the work doubles?'))
    expect(words()).toEqual({ standing: ['What if the work doubles?'], changed: true })
  })

  it('the chat is told when the box\'s own undo put letters back, and not when a key did: nobody typed what came back', () => {
    show()
    const put = (text: string, inputType: string): void => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box(), text)
      act(() => void box().dispatchEvent(new InputEvent('input', { bubbles: true, inputType })))
    }
    put('Change the style guide', 'insertText')
    expect([draft(), agent.store.getState().suggested.checkout]).toEqual(['Change the style guide', undefined])
    put('Give Style checker computers of its own', 'historyUndo')
    expect([draft(), agent.store.getState().suggested.checkout]).toEqual(['Give Style checker computers of its own', { standing: [], changed: true }])
  })

  it('the app\'s words go into the box as a text box holds them, with one kind of line break: they still stand after the person\'s next key', () => {
    show()
    act(() => putInMessageBox('Draw a second shape for Style\r\nreview and Style\rchecks'))
    expect(draft()).toBe('Draw a second shape for Style\nreview and Style\nchecks')
    act(() => agent.setDraft(`${box().value} today`))
    expect(agent.store.getState().suggested.checkout).toEqual({ standing: ['Draw a second shape for Style\nreview and Style\nchecks'], changed: false })
  })

  it('a suggestion that ends in a colon and a space is for the person to finish: the space stays', () => {
    show()
    const finish = asks()[3]
    expect(finish.textContent).toBe('Draw a factory for: ')
    act(() => finish.click())
    act(() => void vi.advanceTimersByTime(50))
    expect(box().value).toBe('Draw a factory for: ')
    expect(box().selectionStart).toBe('Draw a factory for: '.length)
  })

  it('is there with a conversation under way as well as with none', () => {
    show({ started: true })
    expect(offered()).toEqual(TABLE.build)
    show({ started: false })
    expect(offered()).toEqual(TABLE.build)
  })

  it('is not there while the agent works, and is back when it has finished', () => {
    show({ working: true, started: true })
    expect(asks()).toEqual([])
    show({ working: false, started: true })
    expect(offered()).toEqual(TABLE.build)
  })

  it('is not there in Basic, where the empty chat has its own list as before', () => {
    open('story', 'basic')
    show()
    expect(asks()).toEqual([])
    expect(host.querySelector('.agent__asks')).toBeNull()
    expect(ideas()).toEqual(SUGGESTIONS)
  })

  it('takes the place of the empty chat\'s list, which keeps its title and its sentence', () => {
    show()
    expect(ideas()).toEqual([])
    expect(host.querySelector('.agent__start-title')?.textContent).toBe('Build with an agent')
    expect(host.querySelector('.agent__start-hint')?.textContent).toMatch(/^The agent sees the diagram, what you have selected and what you change as you go/)
  })

  it('stands in a block that is no stop of Tab, as the block of a chat about a tutorial is: where such a block scrolls a browser would stop there, and Tab pressed on it is the drawing\'s', () => {
    show()
    expect(host.querySelector('.agent__start')?.getAttribute('tabindex')).toBe('-1')
    expect(renderToStaticMarkup(<TutorialStart />)).toMatch(/^<div class="agent__start" tabindex="-1"/)
  })

  it('holds five at most', () => {
    takeBack.push(registerFactoryView('story', { suggestions: ['A?', 'B?', 'C?', 'D?', 'E?', 'F?', 'G?'] }))
    open('story')
    show()
    expect(offered()).toEqual(['A?', 'B?', 'C?', 'D?', 'E?'])
  })
})

describe('a view that registered no suggestions', () => {
  it('has no row under the box, and the empty chat keeps its own list', () => {
    takeBack.push(registerFactoryView('story', { suggestions: TABLE.story }))
    open('observe')
    show()
    expect(asks()).toEqual([])
    expect(ideas()).toEqual(SUGGESTIONS)
    // With something selected the first idea is about that, as before.
    act(() => useUI.setState({ selection: { nodeIds: ['n1'], edgeIds: [] } }))
    expect(ideas()[0]).toBe('Explain what I have selected')
    // The moment the view is one that has some, the row is there and the list is not.
    open('story')
    expect(offered()).toEqual(TABLE.story)
    expect(ideas()).toEqual([])
  })

  it('the empty chat\'s ideas still fill the box when pressed', () => {
    open('observe')
    show()
    act(() => host.querySelector<HTMLButtonElement>('.agent__idea')?.click())
    act(() => void vi.advanceTimersByTime(50))
    expect(box().value).toBe(SUGGESTIONS[0])
    expect(document.activeElement).toBe(box())
  })

  it('the empty chat\'s ideas take the box as they always did, in Basic too: only the row under the box adds', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      open('observe', appMode)
      act(() => agent.setDraft('Something typed first'))
      show()
      act(() => host.querySelector<HTMLButtonElement>('.agent__idea')?.click())
      act(() => void vi.advanceTimersByTime(50))
      expect(box().value, appMode).toBe(SUGGESTIONS[0])
      expect([box().selectionStart, box().selectionEnd], appMode).toEqual([SUGGESTIONS[0].length, SUGGESTIONS[0].length])
    }
  })
})

describe('an empty diagram', () => {
  it('is offered five things that ask for a first drawing where the empty chat has its own list, and a press puts one in the box', () => {
    act(emptyDiagram)
    open('observe', 'basic')
    show()
    expect(ideas()).toEqual(EMPTY_DIAGRAM_SUGGESTIONS)
    act(() => host.querySelector<HTMLButtonElement>('.agent__idea')?.click())
    act(() => void vi.advanceTimersByTime(50))
    expect(box().value).toBe(EMPTY_DIAGRAM_SUGGESTIONS[0])
  })

  it('is offered the diagram’s list from its first shape on, and its own again once the shape is undone', () => {
    act(emptyDiagram)
    open('observe', 'basic')
    show()
    act(firstShape)
    expect(ideas()).toEqual(SUGGESTIONS)
    act(() => useDoc.getState().undo())
    expect(ideas()).toEqual(EMPTY_DIAGRAM_SUGGESTIONS)
  })

  it('in a view that offers its own under the box, keeps that row and no list of the empty chat', () => {
    act(emptyDiagram)
    takeBack.push(registerFactoryView('story', { suggestions: ['A?'] }))
    open('story')
    show()
    expect(ideas()).toEqual([])
  })
})
