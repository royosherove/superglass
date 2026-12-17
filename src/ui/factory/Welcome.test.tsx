// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { allCommands, installHotkeys, registerCommands, unregisterCommands } from '../../commands/registry'
import { PLAY_KEY } from '../../factory/words/playKey'
import { createDocument } from '../../model/defaults'
import { useKeeping } from '../../persistence/status'
import { FIRST_RUN_SAMPLE, loadSample } from '../../samples'
import { openSample } from '../../samples/browser/open'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerFactoryView } from './slots'
import { viewsSentence } from './views'
import { waitForCard } from './viewsTestkit'
import { Welcome } from './Welcome'
import { forgetWelcomeDecision, WELCOME_KEY, welcomeDue } from './welcomeOnce'

/**
 * The welcome card on the page (docs/design/ai-factory-spec.md, 2.11), in a DOM without layout: when it is
 * there, what it says, what its buttons and its keys do, and what dismisses it. Where it stands and how it
 * looks, and Enter and Space as real keys (a browser presses a button on them, this DOM does not), are checked
 * in the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const card = () => document.querySelector<HTMLElement>('[data-testid="factory-welcome"]')
const openButton = () => document.querySelector<HTMLButtonElement>('[data-testid="factory-welcome-open"]')!
const notNow = () => document.querySelector<HTMLButtonElement>('[data-testid="factory-welcome-dismiss"]')!
const seen = () => window.localStorage.getItem(WELCOME_KEY) !== null

/** A page load: how persistence says the app started, and then the card's place on the stage, in AI factory. */
function load(start: 'restored' | 'firstRun' | 'example'): void {
  // The page that was there is gone before the new one starts.
  unmount()
  useKeeping.setState({
    restored: start === 'restored',
    firstRunSample: start === 'firstRun' ? FIRST_RUN_SAMPLE : null,
    nothingToBringBack: start === 'firstRun',
    browserCopy: start === 'example' ? 'example' : 'kept',
  })
  forgetWelcomeDecision()
  mount()
}

/** The stage's overlay as the app has it while AI factory is on the screen: the card is in it. */
function mount(): void {
  act(() =>
    root.render(
      <div className="app__overlay">
        <Welcome />
      </div>,
    ),
  )
}

/** Basic, a hidden interface or presenting: the card's place is not on the page. */
function unmount(): void {
  act(() => root.render(<div className="app__overlay" />))
}

function key(el: Element, name: string, more: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })
  act(() => void el.dispatchEvent(event))
  return event
}

/** Space pressed on `el`, with what the page's hotkeys make of it: they listen on the window, after the card. */
function space(el: Element, more: KeyboardEventInit = {}): { event: KeyboardEvent; plays: boolean } {
  let plays = false
  registerCommands([{ id: 'test.play', title: 'Play', group: 'Factory', keys: [PLAY_KEY], run: () => void (plays = true) }])
  const uninstall = installHotkeys(window)
  const event = key(el, ' ', { code: 'Space', ...more })
  uninstall()
  unregisterCommands(['test.play'])
  return { event, plays }
}

beforeEach(() => {
  window.localStorage.clear()
  useDoc.getState().setDocument(createDocument('My own diagram'))
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, viewMode: '2d', toasts: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  forgetWelcomeDecision()
  useKeeping.setState({ restored: false, firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept' })
})

describe('when the card is there', () => {
  it('stands over a diagram this browser brought back, and is remembered the moment it appears', () => {
    expect(seen()).toBe(false)
    load('restored')
    expect(card()).not.toBeNull()
    expect(seen()).toBe(true)
  })

  it('is not brought back by a reload after it was only seen', () => {
    load('restored')
    expect(card()).not.toBeNull()
    // A reload: the page starts again on the restored diagram, and the browser remembers.
    unmount()
    load('restored')
    expect(card()).toBeNull()
  })

  it('counts a blank diagram at a first run, where the sample could not be had, as a first run too', () => {
    unmount()
    useKeeping.setState({ restored: false, firstRunSample: null, nothingToBringBack: true, browserCopy: 'kept' })
    forgetWelcomeDecision()
    mount()
    expect(card()).toBeNull()
    expect(seen()).toBe(true)
  })

  it('is not shown where the app starts on the first-run sample, and that counts as shown', () => {
    load('firstRun')
    expect(card()).toBeNull()
    expect(seen()).toBe(true)
    // The next visit restores what the first one left: still no card.
    load('restored')
    expect(card()).toBeNull()
  })

  it('is not shown over an example from a link and not remembered, so a later visit with a restored diagram shows it', () => {
    load('example')
    expect(card()).toBeNull()
    expect(seen()).toBe(false)
    load('restored')
    expect(card()).not.toBeNull()
  })

  it('is decided once a page load: what persistence says later does not decide it again', () => {
    load('restored')
    // Persistence says "not restored" from the moment the diagram it brought back is no longer the one on the stage.
    act(() => useKeeping.setState({ restored: false }))
    expect(card()).not.toBeNull()
    expect(welcomeDue()).toBe(true)
  })

  it('is decided from how the page started, also when its place comes onto the page only later', () => {
    // A browser that opens in Basic: the card has no place yet.
    forgetWelcomeDecision()
    useKeeping.setState({ restored: true, browserCopy: 'kept' })
    expect(welcomeDue()).toBe(true)
    // Nothing is remembered before it appears.
    expect(seen()).toBe(false)
    act(() => useKeeping.setState({ restored: false }))
    mount()
    expect(card()).not.toBeNull()
    expect(seen()).toBe(true)
  })

  it('is there again after Basic, a hidden interface or presenting, until it is dismissed', () => {
    load('restored')
    unmount()
    expect(card()).toBeNull()
    mount()
    expect(card()).not.toBeNull()
    act(() => notNow().click())
    unmount()
    mount()
    expect(card()).toBeNull()
  })
})

describe('what the card says', () => {
  beforeEach(() => load('restored'))

  it('says its title and its text word for word: five views from its first frame, before any view has registered', () => {
    expect(card()?.querySelector('h2')?.textContent).toBe('AI factory')
    expect(card()?.querySelector('p')?.textContent).toBe(
      'Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views. ' +
        'Shift+0 is Basic. Space plays one piece of work through what you drew.',
    )
    expect(openButton().querySelector('.k-btn__label')?.textContent).toBe('Open Agent platform 2027')
    expect(notNow().querySelector('.k-btn__label')?.textContent).toBe('Not now')
  })

  it('says the same five whatever the fifth view registers or takes back', () => {
    const FIVE = `${viewsSentence(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])} Shift+0 is Basic. Space plays one piece of work through what you drew.`
    let takeBack = () => {}
    act(() => {
      takeBack = registerFactoryView('bottleneck', { Card: () => null })
    })
    expect(card()?.querySelector('p')?.textContent).toBe(FIVE)
    act(() => takeBack())
    expect(card()?.querySelector('p')?.textContent).toBe(FIVE)
    expect(FIVE.startsWith('Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. ')).toBe(true)
  })

  it('names a view that waits for its card from the moment it is on the strip, and no longer when the card is taken back', () => {
    // No view of the table waits: the test makes the fifth view wait, on a page loaded then.
    const back = waitForCard('bottleneck')
    try {
      // The page of this group's start has shown the card once: this browser has not seen it yet again.
      window.localStorage.removeItem(WELCOME_KEY)
      load('restored')
      const FOUR =
        'Six views of this diagram: Build, Story, Simulate, Observe, Movie, Phases. Shift+1 to Shift+4 move between the first four; Movie and Phases are in the strip of tabs and in Factory, Views. ' +
        'Shift+0 is Basic. Space plays one piece of work through what you drew.'
      expect(card()?.querySelector('p')?.textContent).toBe(FOUR)
      let takeBack = () => {}
      act(() => {
        takeBack = registerFactoryView('bottleneck', { Card: () => null })
      })
      expect(card()?.querySelector('p')?.textContent).toBe(
        'Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views. ' +
          'Shift+0 is Basic. Space plays one piece of work through what you drew.',
      )
      // And four again when the card is taken back.
      act(() => takeBack())
      expect(card()?.querySelector('p')?.textContent).toBe(FOUR)
    } finally {
      back()
    }
  })

  it('shows each key on its button', () => {
    expect(openButton().getAttribute('aria-keyshortcuts')).toBe('Enter')
    expect(openButton().querySelector('kbd')?.textContent).not.toBe('')
    expect(notNow().getAttribute('aria-keyshortcuts')).toBe('Escape')
    expect(notNow().querySelector('kbd')?.textContent).toBe('Esc')
  })

  it('is named by its title, is not modal, and says that it floats on the stage', () => {
    const el = card()!
    expect(el.getAttribute('role')).toBe('dialog')
    expect(el.hasAttribute('aria-modal')).toBe(false)
    expect(document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('AI factory')
    // The selection toolbar keeps off whatever carries this.
    expect(el.hasAttribute('data-stage-bar')).toBe(true)
    // A direct child of the stage's overlay, which hands the pointer only to its children.
    expect(el.parentElement?.className).toBe('app__overlay')
  })
})

describe('the keyboard', () => {
  it('takes the keyboard as it appears: its first button has the focus', () => {
    load('restored')
    expect(document.activeElement).toBe(openButton())
  })

  it('does not take the keyboard again when it comes back after Basic or a hidden interface', () => {
    load('restored')
    unmount()
    expect(document.activeElement).toBe(document.body)
    mount()
    expect(card()).not.toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves the keyboard with someone who is typing', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    load('restored')
    expect(card()).not.toBeNull()
    expect(document.activeElement).toBe(field)
    field.remove()
  })

  it('dismisses on Esc while the keyboard is in the card, and keeps that Esc to itself', () => {
    load('restored')
    let reached = 0
    const listener = () => void reached++
    window.addEventListener('keydown', listener)
    const event = key(openButton(), 'Escape')
    window.removeEventListener('keydown', listener)
    expect(card()).toBeNull()
    // No command behind it clears the selection or cancels a tool on the same press.
    expect(event.defaultPrevented).toBe(true)
    expect(reached).toBe(0)
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves Enter to the button that has the focus: the card itself takes no Enter', () => {
    load('restored')
    const event = key(openButton(), 'Enter')
    // Not cancelled: the browser presses the focused button on it, as in a dialog.
    expect(event.defaultPrevented).toBe(false)
    expect(card()).not.toBeNull()
  })

  it('leaves Space to Play: it presses no button, the keyboard goes back to the stage, the card stays and Play turns', () => {
    load('restored')
    const { event, plays } = space(openButton())
    // No button has the focus when the key comes up, so none is pressed: the person's diagram stays.
    expect(document.activeElement).toBe(document.body)
    expect(card()).not.toBeNull()
    expect(useDoc.getState().doc.name).toBe('My own diagram')
    // The page's hotkeys take this very press, from a button that no longer has the keyboard, and swallow it.
    expect(plays).toBe(true)
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves Space to Play on "Not now" too; with Shift held nothing plays and no button is pressed', () => {
    load('restored')
    act(() => notNow().focus())
    expect(space(notNow()).plays).toBe(true)
    act(() => notNow().focus())
    const { plays } = space(notNow(), { shiftKey: true })
    expect(document.activeElement).toBe(document.body)
    expect(plays).toBe(false)
    expect(card()).not.toBeNull()
  })

  it('lets no Space press a button with Control, Alt or Meta held either, where no command has a use for the key', () => {
    load('restored')
    for (const held of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      act(() => openButton().focus())
      const { event, plays } = space(openButton(), held)
      // Cancelled, so the browser does not press the button it was on; and off the button when the key comes up.
      expect(event.defaultPrevented).toBe(true)
      expect(plays).toBe(false)
      expect(document.activeElement).toBe(document.body)
      expect(card()).not.toBeNull()
    }
  })

  it('has no key of its own while the keyboard is elsewhere, and registers no command', () => {
    load('restored')
    act(() => openButton().blur())
    const enter = key(document.body, 'Enter')
    const esc = key(document.body, 'Escape')
    expect(enter.defaultPrevented).toBe(false)
    expect(esc.defaultPrevented).toBe(false)
    expect(card()).not.toBeNull()
    expect(allCommands().filter((command) => /welcome/i.test(command.id))).toEqual([])
  })

  it('gives the keyboard back on a press on the stage, and stays where it is', () => {
    load('restored')
    const stage = document.createElement('canvas')
    document.body.append(stage)
    act(() => void stage.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(document.activeElement).toBe(document.body)
    expect(card()).not.toBeNull()
    stage.remove()
  })

  it('keeps the keyboard on a press inside the card', () => {
    load('restored')
    act(() => void card()!.querySelector('p')!.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(document.activeElement).toBe(openButton())
  })
})

describe('what its buttons do, and what else dismisses it', () => {
  beforeEach(() => load('restored'))

  it('opens the reference on "Open Agent platform 2027", and is gone for good', () => {
    const mine = useDoc.getState().doc.id
    act(() => openButton().click())
    const reference = loadSample(FIRST_RUN_SAMPLE)!
    expect(useDoc.getState().doc.name).toBe(reference.name)
    expect(useDoc.getState().doc.id).not.toBe(mine)
    // It sets no view mode itself: how the reference opens is the example's to say, and `openSample`'s to honour.
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(document.body)
    unmount()
    mount()
    expect(card()).toBeNull()
  })

  it('goes for good on "Not now", and the keyboard is back with the stage', () => {
    const before = useDoc.getState().doc
    act(() => notNow().click())
    expect(card()).toBeNull()
    expect(useDoc.getState().doc).toBe(before)
    expect(document.activeElement).toBe(document.body)
    // And a reload does not bring it back.
    load('restored')
    expect(card()).toBeNull()
  })

  it('goes for good on any edit of the diagram', () => {
    act(() => useDoc.getState().renameDocument('Mine, renamed'))
    expect(card()).toBeNull()
    act(() => useDoc.getState().undo())
    unmount()
    mount()
    expect(card()).toBeNull()
  })

  it('goes on an edit made while it is not on the screen, once it has appeared', () => {
    unmount()
    act(() => useDoc.getState().renameDocument('Renamed in Basic'))
    mount()
    expect(card()).toBeNull()
  })

  it('stays through what is not an edit: a change that undo does not take back', () => {
    act(() => useDoc.getState().apply((draft) => void (draft.name = 'A picture arrived'), { history: false }))
    expect(card()).not.toBeNull()
  })

  it('goes for good when another diagram takes the stage: it said "this diagram" of the one it appeared over', () => {
    act(() => useDoc.getState().setDocument(createDocument('Another diagram')))
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(document.body)
    // Back on the person's own diagram, after Basic or a hidden interface: still gone.
    act(() => useDoc.getState().setDocument(createDocument('My own diagram')))
    unmount()
    mount()
    expect(card()).toBeNull()
  })

  it('never stands over the reference offering to open it: the reference opened from the examples dismisses it', () => {
    act(() => void openSample(FIRST_RUN_SAMPLE))
    expect(useDoc.getState().doc.name).toBe(loadSample(FIRST_RUN_SAMPLE)!.name)
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})

describe('before it has appeared', () => {
  it('is not dismissed by an edit made in Basic: it is still due when AI factory is first on the screen', () => {
    forgetWelcomeDecision()
    useKeeping.setState({ restored: true, browserCopy: 'kept' })
    expect(welcomeDue()).toBe(true)
    act(() => useDoc.getState().renameDocument('Edited in Basic'))
    mount()
    expect(card()).not.toBeNull()
    expect(document.activeElement).toBe(openButton())
  })
})
