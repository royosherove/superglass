// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { phasesOf } from '../../model/phases'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI, withView } from '../../store/uiStore'
import { ExamplesDialog } from '../../ui/ExamplesDialog'
import { useGallery } from '../../ui/patterns/store'
import { exampleTabs, loadThumbnails, START } from './catalog'
import { findExamples, SEARCH_EXAMPLES } from './search'

// The search itself, counted: one row reads that the dialog asks nothing of it until a letter is typed.
vi.mock('./search', async (original) => {
  const search = await original<typeof import('./search')>()
  return { ...search, findExamples: vi.fn(search.findExamples) }
})

/**
 * The examples browser wired to the real stores, in a DOM without layout. Where the cards sit is faked (three
 * to a row); what needs a real browser (the focus ring, scrolling, Enter activating a button) is checked
 * against the running app instead.
 */

const FACTORIES = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'agentcore-on-aws', 'ticket-in-three-phases', 'built-the-old-way', 'built-the-fast-lane']

/** The cards under the tab "AI factories": four rows of three. */
const AI_FACTORIES = [...FACTORIES, 'factory-pack', 'ai-software-factory', 'line-to-finish']

/** The cards of "Start here": the first example of each kind that is marked for it, then the blank diagram. */
const START_HERE = ['agent-platform-2027', 'layered-system', 'event-pipeline', 'workflow-3d', 'release-in-steps', 'blank']

let host: HTMLDivElement
let root: Root
const original = {
  rect: HTMLElement.prototype.getBoundingClientRect,
  scroll: HTMLElement.prototype.scrollIntoView,
}

const doc = () => useDoc.getState().doc
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const cards = () => [...document.querySelectorAll<HTMLButtonElement>('.ex-card')]
const card = (id: string) => document.querySelector<HTMLButtonElement>(`.ex-card[data-example="${id}"]`)!
/** The ids of the cards on the page, in their order. */
const shown = () => cards().map((c) => c.getAttribute('data-example'))
const tabStops = () => cards().filter((c) => c.tabIndex === 0).map((c) => c.getAttribute('data-example'))
const focused = () => document.activeElement?.getAttribute('data-example')
const open = () => act(() => useUI.getState().openDialog('examples'))
const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const inFront = () => document.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!
/** A press on a tab of the strip, by the pointer. */
const show = (name: string) => act(() => tabs().find((tab) => tab.textContent === name)!.click())

function press(key: string): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** The search's field, and what stands in the place of the strip while it holds a word. */
const field = () => document.querySelector<HTMLInputElement>('.ex-search input')
const found = () => document.querySelector('.ex-found')?.textContent ?? null
const facts = (id: string) => card(id).querySelector('.ex-card__meta')?.textContent
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

/** Typing as a browser does it: each letter is a key where the keyboard is, and a key that nothing took is laid in the field under the keyboard. */
function type(text: string): void {
  for (const key of text) {
    const at = document.activeElement
    let left = true
    act(() => {
      left = at?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) ?? true
    })
    if (!left || !(at instanceof HTMLInputElement)) continue
    act(() => {
      setValue.call(at, at.value + key)
      at.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // Where a card would be laid out: three to a row, in the order the cards of the tab in front are on the page.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const at = cards().indexOf(this as HTMLButtonElement)
    const box = at < 0 ? { left: 0, top: 0, width: 0, height: 0 } : { left: (at % 3) * 290, top: Math.floor(at / 3) * 300, width: 270, height: 280 }
    return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box }
  }
  HTMLElement.prototype.scrollIntoView = () => {}

  const own = createDocument('My diagram')
  const node = createNode({ id: 'n_mine', layerId: own.layers[0].id })
  own.nodes[node.id] = node
  useDoc.getState().setDocument(own)
  useSim.getState().stop()
  useUI.setState({ dialog: null, toasts: [], viewMode: '3d' })
  useGallery.setState({ tab: START, asked: null })

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExamplesDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  HTMLElement.prototype.getBoundingClientRect = original.rect
  HTMLElement.prototype.scrollIntoView = original.scroll
})

describe('ExamplesDialog', () => {
  it('is not there until the examples dialog is asked for', () => {
    expect(dialog()).toBeNull()
    open()
    expect(dialog()).not.toBeNull()
    expect(dialog()?.textContent).toContain('Examples')
  })

  it('opens on “Start here”: the first example of each kind that is marked for it, its kind said before its facts, then a blank diagram', () => {
    open()
    expect(tabs().map((tab) => [tab.textContent, tab.getAttribute('aria-selected')])).toEqual([
      ['Start here', 'true'],
      ['AI factories', 'false'],
      ['Architecture', 'false'],
      ['Data', 'false'],
      ['Security', 'false'],
      ['Process', 'false'],
      ['Operations', 'false'],
      ['Patterns', 'false'],
    ])
    expect(shown()).toEqual(START_HERE)
    expect(card('agent-platform-2027').querySelector('.ex-card__meta')?.textContent).toMatch(/^AI factories\. 8 layers, \d+ shapes$/)
    expect(card('layered-system').querySelector('.ex-card__meta')?.textContent).toMatch(/^Architecture\. 3 layers, \d+ shapes$/)
    expect(card('event-pipeline').querySelector('.ex-card__meta')?.textContent).toMatch(/^Data\. 2 layers, \d+ shapes$/)
    expect(card('workflow-3d').querySelector('.ex-card__meta')?.textContent).toBe('Process. 3 layers, 20 shapes, 3 diagrams inside')
    expect(card('release-in-steps').querySelector('.ex-card__meta')?.textContent).toBe('Operations. 4 phases, 1 layer, 12 shapes')
    expect(card('blank').querySelector('.ex-card__name')?.textContent).toBe('Blank diagram')
    // An empty sheet has nothing to count and is of no kind: the blank card has no line of facts.
    expect(card('blank').querySelector('.ex-card__meta')).toBeNull()
  })

  it('shows every example under the tab of its kind, with its name, its sentence and its facts', () => {
    open()
    show('AI factories')
    expect(shown()).toEqual(AI_FACTORIES)
    const ticket = card('ticket-to-pull-request')
    expect(ticket.querySelector('.ex-card__name')?.textContent).toBe('Ticket to merged pull request')
    expect(ticket.querySelector('.ex-card__desc')?.textContent).toMatch(/^One ticket becomes a merged pull request/)
    expect(ticket.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 13 shapes')
    expect(card('agent-platform-2027').querySelector('.ex-card__meta')?.textContent).toMatch(/^8 layers, \d+ shapes$/)
    const factory = card('ai-software-factory')
    expect(factory.querySelector('.ex-card__name')?.textContent).toBe('AI software factory')
    expect(factory.querySelector('.ex-card__desc')?.textContent).toMatch(/^Four layers of an AI software factory/)
    expect(factory.querySelector('.ex-card__meta')?.textContent).toBe('4 layers, 42 shapes, 3 diagrams inside')
    // The example made with gaps says what it is and what to do with it.
    const toFinish = card('line-to-finish')
    expect(toFinish.querySelector('.ex-card__name')?.textContent).toBe('A line to finish')
    expect(toFinish.querySelector('.ex-card__desc')?.textContent).toBe('A ticket line with three things left to fix. Open the panel under the drawing (Y) and fix them.')
    expect(toFinish.querySelector('.ex-card__meta')?.textContent).toBe('1 layer, 11 shapes')
    for (const id of AI_FACTORIES) expect(card(id).querySelector('.ex-card__meta')?.textContent, id).toMatch(/shapes/)

    show('Process')
    expect(shown()).toEqual(['workflow-3d', 'dev-workflow', 'whiteboard-workflow'])
    const first = card('workflow-3d')
    expect(first.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow in layers')
    expect(first.querySelector('.ex-card__desc')?.textContent).toMatch(/^From a production issue/)
    expect(first.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 20 shapes, 3 diagrams inside')
    // The drawing the workflow started as has a card of its own.
    const whiteboard = card('whiteboard-workflow')
    expect(whiteboard.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow, as drawn on the whiteboard')
    expect(whiteboard.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 25 shapes, 3 diagrams inside')

    show('Architecture')
    expect(shown()).toEqual(['layered-system'])
    show('Data')
    expect(shown()).toEqual(['event-pipeline'])
  })

  it('shows the release rolled out in steps under “Operations”, its four phases said first of its facts', () => {
    open()
    show('Operations')
    expect(shown()).toEqual(['release-in-steps'])
    const release = card('release-in-steps')
    expect(release.querySelector('.ex-card__name')?.textContent).toBe('A release, rolled out in steps')
    expect(release.querySelector('.ex-card__desc')?.textContent).toBe('A new version takes over from the old one in phases: one server first, then half of them, then all.')
    expect(release.querySelector('.ex-card__meta')?.textContent).toBe('4 phases, 1 layer, 12 shapes')
  })

  it('shows the threats to a rider’s app under “Security” and not on “Start here”, its two phases said first of its facts', () => {
    open()
    expect(shown()).not.toContain('threats-and-fixes')
    show('Security')
    expect(shown()).toEqual(['threats-and-fixes'])
    const threats = card('threats-and-fixes')
    expect(threats.querySelector('.ex-card__name')?.textContent).toBe("Threats to a rider's app, and the fixes")
    expect(threats.querySelector('.ex-card__desc')?.textContent).toBe("A threat model of a bike share: two trust boundaries, four security threats as they were found, and the same drawing once they are fixed.")
    expect(threats.querySelector('.ex-card__meta')?.textContent).toBe('2 phases, 1 layer, 16 shapes')
  })

  it('lists the showcase of the software factory pack as "Shape pack", and leaves out what is only for developers', () => {
    open()
    show('AI factories')
    const pack = card('factory-pack')
    expect(pack.querySelector('.ex-card__name')?.textContent).toBe('Shape pack')
    expect(pack.querySelector('.ex-card__desc')?.textContent).toMatch(/^Every shape of the software factory pack/)
    expect(pack.querySelector('.ex-card__meta')?.textContent).toMatch(/^1 layer, \d+ shapes$/)
    expect(card('art-test')).toBeNull()
  })

  it('draws the cards of the tab in front alone, under no heading, as one group named by its tab', () => {
    open()
    for (const tab of exampleTabs()) {
      show(tab.name)
      expect(shown(), tab.name).toEqual(tab.cards.map((c) => c.id))
      // A card of “Start here” that is also under its kind’s tab is on the page once: the other tab is not drawn.
      const groups = [...document.querySelectorAll('.ex-grid')]
      expect(groups.map((group) => [group.getAttribute('role'), group.getAttribute('aria-label')]), tab.name).toEqual([['group', tab.name]])
    }
    expect(dialog()?.querySelectorAll('h3')).toHaveLength(0)
  })

  it('lists only examples a person would open: the diagrams kept for tests have no card under any tab', () => {
    open()
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const id of ['tiny', 'kitchen', 'art-test']) expect(card(id), `${id} under ${tab.name}`).toBeNull()
      // Every card is a full one, with a sentence about the diagram.
      for (const each of cards()) expect(each.querySelector('.ex-card__desc')?.textContent, each.getAttribute('data-example')!).toMatch(/\.$/)
    }
    expect(dialog()?.textContent).not.toContain('For testing')
  })

  it('pictures every example once the thumbnails are drawn, on the background of its own diagram', async () => {
    open()
    await act(async () => {
      await loadThumbnails()
    })
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const each of tab.cards) {
        expect(card(each.id).querySelector('.ex-card__thumb > svg') !== null, `${each.id} under ${tab.name}`).toBe(each.id !== 'blank')
      }
    }
    const thumb = (id: string) => card(id).querySelector<HTMLElement>('.ex-card__thumb')!
    show('Process')
    expect(thumb('workflow-3d').style.getPropertyValue('--ex-thumb-bg')).toBe('#f3f5f9')
    // The pictures are decoration: the card's text names it.
    expect(thumb('workflow-3d').getAttribute('aria-hidden')).toBe('true')
    show('AI factories')
    for (const id of FACTORIES) expect(thumb(id).style.getPropertyValue('--ex-thumb-bg'), id).toBe('#0f2440')
    expect(thumb('ai-software-factory').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
    show('Architecture')
    expect(thumb('layered-system').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
  })

  it('pictures the blank diagram on the background it would start on: Paper in the light theme, Blueprint in the dark one', () => {
    const blankThumb = () => card('blank').querySelector<HTMLElement>('.ex-card__thumb')!
    const before = useUI.getState().theme
    try {
      act(() => useUI.setState({ theme: 'light' }))
      open()
      expect(blankThumb().style.getPropertyValue('--ex-thumb-bg')).toBe('#f3f5f9')
      // And the card opens what it shows.
      act(() => card('blank').click())
      expect(doc().settings.background).toBe('#f3f5f9')

      act(() => useUI.setState({ theme: 'dark' }))
      open()
      expect(blankThumb().style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
      act(() => card('blank').click())
      expect(doc().settings.background).toBe('#0f2440')
    } finally {
      act(() => useUI.setState({ theme: before }))
    }
  })

  it('puts the focus on the first example, and makes the grid a single Tab stop', () => {
    open()
    // The first card is the reference.
    expect(focused()).toBe('agent-platform-2027')
    expect(tabStops()).toEqual(['agent-platform-2027'])
    press('ArrowRight')
    expect(tabStops()).toEqual(['layered-system'])
  })

  it('keeps the tab chosen last in front while the page lives, with the keyboard on its first card as it opens', () => {
    open()
    show('Process')
    act(() => useUI.getState().openDialog(null))
    open()
    expect(inFront().textContent).toBe('Process')
    expect(focused()).toBe('workflow-3d')
  })

  it('makes the first card of a tab that comes in front its Tab stop, wherever the keyboard was before', () => {
    open()
    press('ArrowRight')
    press('ArrowRight')
    expect(focused()).toBe('event-pipeline')
    show('AI factories')
    expect(tabStops()).toEqual(['agent-platform-2027'])
    show('Start here')
    expect(tabStops()).toEqual(['agent-platform-2027'])
  })

  it('changes the tab by Left and Right on the strip and goes round: Left from “Start here” is Patterns', () => {
    open()
    act(() => inFront().focus())
    press('ArrowRight')
    expect(inFront().textContent).toBe('AI factories')
    expect(document.activeElement).toBe(inFront())
    expect(shown()).toEqual(AI_FACTORIES)
    press('ArrowLeft')
    press('ArrowLeft')
    expect(inFront().textContent).toBe('Patterns')
    expect(document.activeElement).toBe(inFront())
    expect(document.querySelectorAll('.ex-card[data-example]')).toHaveLength(0)
    press('ArrowRight')
    expect(inFront().textContent).toBe('Start here')
    expect(shown()).toEqual(START_HERE)
  })

  it('moves between the cards with the arrow keys, Home and End', () => {
    open()
    show('AI factories')
    // A press on a tab leaves the keyboard on the strip: Tab then goes to the tab's first card.
    act(() => card('agent-platform-2027').focus())
    press('ArrowRight')
    expect(focused()).toBe('ticket-to-pull-request')
    press('ArrowDown')
    expect(focused()).toBe('alarm-at-night')
    press('ArrowLeft')
    expect(focused()).toBe('emails-filtered')
    press('ArrowUp')
    expect(focused()).toBe('agent-platform-2027')
    // Down the second column to the last row, along it and back up.
    press('ArrowRight')
    press('ArrowDown')
    press('ArrowDown')
    expect(focused()).toBe('built-the-old-way')
    press('ArrowDown')
    expect(focused()).toBe('ai-software-factory')
    press('ArrowDown')
    expect(focused()).toBe('ai-software-factory')
    press('ArrowLeft')
    expect(focused()).toBe('factory-pack')
    press('ArrowUp')
    expect(focused()).toBe('ticket-in-three-phases')
    // The last card is the one to finish.
    press('End')
    expect(focused()).toBe('line-to-finish')
    press('ArrowRight')
    expect(focused()).toBe('line-to-finish')
    press('ArrowUp')
    expect(focused()).toBe('built-the-fast-lane')
    press('Home')
    expect(focused()).toBe('agent-platform-2027')
    press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('has twenty cards in all, and the arrow keys walk the cards of the tab in front from end to end and leave it by neither', () => {
    open()
    const all = new Set<string | null>()
    for (const tab of exampleTabs()) {
      show(tab.name)
      for (const id of shown()) all.add(id)
    }
    expect(all.size).toBe(20)

    show('AI factories')
    act(() => card('agent-platform-2027').focus())
    // Down the first column of its four rows, and no further.
    const down: Array<string | null | undefined> = [focused()]
    for (let i = 0; i < 4; i++) {
      press('ArrowDown')
      down.push(focused())
    }
    expect(down).toEqual(['agent-platform-2027', 'emails-filtered', 'ticket-in-three-phases', 'factory-pack', 'factory-pack'])
    // And back up the same way, to the reference.
    const up: Array<string | null | undefined> = []
    for (let i = 0; i < 4; i++) {
      press('ArrowUp')
      up.push(focused())
    }
    expect(up).toEqual(['ticket-in-three-phases', 'emails-filtered', 'agent-platform-2027', 'agent-platform-2027'])
    // Left and right run on through all twelve and stop at the ends.
    const along: Array<string | null | undefined> = [focused()]
    for (let i = 0; i < 12; i++) {
      press('ArrowRight')
      along.push(focused())
    }
    expect(along).toEqual([...AI_FACTORIES, 'line-to-finish'])
    for (let i = 0; i < 12; i++) press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
    expect(inFront().textContent).toBe('AI factories')
    // One card is the Tab stop the whole time: the one in focus.
    expect(tabStops()).toEqual(['agent-platform-2027'])
  })

  it('leaves the arrow keys alone when a modifier is held', () => {
    open()
    act(() => {
      card('agent-platform-2027').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }))
    })
    expect(focused()).toBe('agent-platform-2027')
  })

  it('opens the chosen example, closes and says so', () => {
    open()
    act(() => card('layered-system').click())
    expect(doc().name).toBe('Layered system')
    expect(doc().nodes.n_mine).toBeUndefined()
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Layered system'])
  })

  it('opens the release rolled out in steps from its card, for a person in Build: in the view “Phases”, on “Before”, and one message says so', () => {
    act(() => useUI.setState({ appMode: 'factory', ...withView('build') }))
    open()
    show('Operations')
    act(() => card('release-in-steps').click())
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('A release, rolled out in steps')
    const { appMode, factoryView, phaseAt, toasts } = useUI.getState()
    expect([appMode, factoryView]).toEqual(['factory', 'phases'])
    expect(phasesOf(doc()).find((phase) => phase.id === phaseAt)?.name).toBe('Before')
    expect(toasts.map((t) => t.message)).toEqual(['Opened A release, rolled out in steps on “Before”, phase 1 of 4. You are in the view “Phases”. The arrows beside the phase names show the next.'])
  })

  it('opens the reference in 3D from the flat view, as it says it opens, and never points at the key for 3D', () => {
    registerCommands([{ id: 'view.3d', title: '3D view', group: 'View', keys: ['3'], run: () => {} }])
    act(() => useUI.setState({ viewMode: '2d' }))
    open()
    // The card in focus when the dialog opens is the reference: Enter there is this click.
    expect(focused()).toBe('agent-platform-2027')
    act(() => card('agent-platform-2027').click())
    expect(doc().name).toBe('Agent platform 2027')
    expect(useUI.getState().viewMode).toBe('3d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Agent platform 2027'])
    expect(dialog()).toBeNull()

    // An example that does not say how it opens keeps the view the stage is in: flat stays flat, with the hint.
    act(() => useUI.setState({ viewMode: '2d', toasts: [] }))
    open()
    show('AI factories')
    act(() => card('ticket-to-pull-request').click())
    expect(useUI.getState().viewMode).toBe('2d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Ticket to merged pull request. Press 3 to see its 3 layers in 3D.'])
    // And the one to finish, one layer: nothing to lift apart. Its tab, chosen last, is still in front.
    open()
    act(() => card('line-to-finish').click())
    expect(doc().name).toBe('A line to finish')
    expect(useUI.getState().viewMode).toBe('2d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened A line to finish'])
  })

  it('takes its message about the last example down when it is opened again, and leaves other messages up', () => {
    open()
    act(() => card('layered-system').click())
    act(() => useUI.getState().toast('Saved to this browser', 'success'))
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Layered system', 'Saved to this browser'])
    // Messages are drawn over the dialog, where its last row of cards is: one left up would take their clicks.
    open()
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Saved to this browser'])
  })

  it('starts a blank diagram from the blank card', () => {
    open()
    act(() => card('blank').click())
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(dialog()).toBeNull()
  })

  it('closes on Escape and leaves the diagram alone', () => {
    open()
    press('Escape')
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('My diagram')
    expect(doc().nodes.n_mine).toBeDefined()
  })

  it('says no sentence at its head and promises no way back, also where the menu has one: the foot says where an opening lands', () => {
    registerCommands([{ id: 'file.reopenPrevious', title: 'Reopen previous diagram', group: 'File', run: () => {} }])
    open()
    expect(dialog()?.querySelector('.k-dialog__desc')).toBeNull()
    expect(dialog()?.textContent).not.toContain('is kept')
    expect(dialog()?.querySelector('.doc-tabs-rule')?.textContent).toContain('then it opens in a new tab')
  })

  it('the card of the AWS example ends where it says that a recorded request plays on it', () => {
    open()
    show('AI factories')
    expect(card('agentcore-on-aws').querySelector('.ex-card__desc')?.textContent).toMatch(/, so a recorded request plays on it\.$/)
  })

  it('explains its keys', () => {
    open()
    const legend = document.querySelector('.ex-keys')!
    expect(legend.textContent).toMatch(/Move.*Open.*The tabs.*Close/)
    expect(legend.querySelectorAll('kbd kbd').length).toBeGreaterThanOrEqual(8)
  })
})

describe('the search of the examples dialog', () => {
  it('is one field, “Search examples”, above the strip of tabs; the first card keeps the keyboard as the dialog opens', () => {
    open()
    expect([field()?.placeholder, field()?.getAttribute('aria-label')]).toEqual([SEARCH_EXAMPLES, SEARCH_EXAMPLES])
    expect(field()!.compareDocumentPosition(tabs()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(focused()).toBe('agent-platform-2027')
    expect(found()).toBeNull()
  })

  it('takes a letter typed on a card: the keyboard goes to the field, the strip gives way to how many examples match, and the cards that are found stand under it, each with its kind first', () => {
    open()
    type('phases')
    expect(field()?.value).toBe('phases')
    expect(document.activeElement).toBe(field())
    expect(tabs()).toEqual([])
    expect(found()).toBe('3 examples match')
    expect(shown()).toEqual(['ticket-in-three-phases', 'release-in-steps', 'threats-and-fixes'])
    expect(facts('ticket-in-three-phases')).toMatch(/^AI factories\. 3 phases, /)
    expect(facts('release-in-steps')).toMatch(/^Operations\. 4 phases, /)
  })

  it('takes a letter or a digit from anywhere in the dialog: a tab of the strip, the button that closes it', () => {
    open()
    act(() => inFront().focus())
    type('2')
    expect([field()?.value, document.activeElement]).toEqual(['2', field()])
    press('Escape')
    act(() => dialog()!.querySelector<HTMLButtonElement>('.k-dialog__head button')!.focus())
    type('r')
    expect([field()?.value, document.activeElement]).toEqual(['r', field()])
  })

  it('leaves a letter alone that is typed with Ctrl, Cmd or Alt held', () => {
    open()
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true, ...held }))
      })
    }
    expect(field()?.value).toBe('')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('says “1 example matches” for one; where nothing is found it says what was typed and three words to try, and shows no card', () => {
    open()
    type('blank')
    expect([found(), shown()]).toEqual(['1 example matches', ['blank']])
    press('Escape')
    type('xyz')
    expect(found()).toBe('No example matches "xyz". Try "aws", "phases" or "review".')
    expect(cards()).toEqual([])
  })

  it('finds the threats to a rider’s app first by “security”, a word of its sentence, before the six examples that hold a shape of that name; alone by “threat”, a word of its name, and by “boundary”, a word of the names of its two zones', () => {
    open()
    type('security')
    expect([found(), shown()[0]]).toEqual(['7 examples match', 'threats-and-fixes'])
    for (const word of ['threat', 'boundary']) {
      press('Escape')
      type(word)
      expect([word, found(), shown()]).toEqual([word, '1 example matches', ['threats-and-fixes']])
    }
  })

  it('opens the first card found by Enter in the field', () => {
    open()
    type('phases')
    press('Enter')
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('Ticket to pull request in three phases')
  })

  it('goes from the field to the first card by Down: the first found while it holds a word, the first of the tab in front while it is empty', () => {
    open()
    type('phases')
    press('ArrowDown')
    expect(focused()).toBe('ticket-in-three-phases')
    press('Escape')
    expect(document.activeElement).toBe(field())
    press('ArrowDown')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('clears the field by Esc while it holds a word, from the field and from a found card: the tabs are back as they were, the keyboard in the field; Esc in the empty field closes the dialog', () => {
    open()
    show('Process')
    const process = shown()
    type('phases')
    press('Escape')
    expect(dialog()).not.toBeNull()
    expect([field()?.value, found(), inFront().textContent, shown()]).toEqual(['', null, 'Process', process])
    expect(document.activeElement).toBe(field())

    type('phases')
    press('ArrowDown')
    press('Escape')
    expect(dialog()).not.toBeNull()
    expect([field()?.value, found(), inFront().textContent, shown()]).toEqual(['', null, 'Process', process])
    expect(document.activeElement).toBe(field())

    press('Escape')
    expect(dialog()).toBeNull()
  })

  it('says “Clear” for Esc in its foot while the field holds a word, with no word of the tabs that are not there, and “Close” again once it is empty', () => {
    open()
    type('aws')
    const legend = () => document.querySelector('.ex-keys')!.textContent
    expect(legend()).toMatch(/Move.*Open.*Clear/)
    expect(legend()).not.toMatch(/The tabs|Close/)
    press('Escape')
    expect(legend()).toMatch(/Move.*Open.*The tabs.*Close/)
  })

  it('names one key in its foot where nothing is found, Esc with “Clear”: no card is there to move to or to open', () => {
    open()
    type('xyz')
    const legend = () => document.querySelector('.ex-keys')!
    expect(legend().querySelectorAll('.ex-keys__item')).toHaveLength(1)
    expect(legend().textContent).toMatch(/^Esc\s*Clear$/)
    press('Escape')
    type('aws')
    expect(legend().textContent).toMatch(/Move.*Open.*Clear/)
  })

  it('shows nothing under the sentence where nothing is found: the sentence is the last thing in the dialog’s body, and its sheet draws no rule under the last thing', () => {
    open()
    type('aws')
    const sentence = () => document.querySelector('.ex-found')!
    expect(sentence().nextElementSibling?.classList.contains('ex-cards')).toBe(true)
    press('Escape')
    type('xyz')
    expect(sentence().nextElementSibling).toBeNull()
  })

  it('has no field while Patterns is in front, and takes no letter and no digit typed there', () => {
    open()
    show('Patterns')
    expect(field()).toBeNull()
    type('a2')
    expect([field(), found(), inFront().textContent]).toEqual([null, null, 'Patterns'])
  })

  it('forgets what was typed when the dialog closes: it opens on its tabs', () => {
    open()
    type('phases')
    act(() => useUI.getState().openDialog(null))
    open()
    expect([field()?.value, found()]).toEqual(['', null])
    expect(inFront().textContent).toBe('Start here')
  })

  it('asks nothing of the search as the dialog opens and as its tabs change: the first typed letter does', () => {
    vi.mocked(findExamples).mockClear()
    open()
    show('AI factories')
    expect(findExamples).not.toHaveBeenCalled()
    type('p')
    expect(findExamples).toHaveBeenCalledWith('p')
  })
})
