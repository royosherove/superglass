// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ExamplesDialog } from '../../ui/ExamplesDialog'
import { loadThumbnails } from './catalog'

/**
 * The examples browser wired to the real stores, in a DOM without layout. Where the cards sit is faked (three
 * to a row); what needs a real browser (the focus ring, scrolling, Enter activating a button) is checked
 * against the running app instead.
 */

const FACTORIES = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'agentcore-on-aws', 'ticket-in-three-phases', 'built-the-old-way', 'built-the-fast-lane']

const MORE = ['workflow-3d', 'dev-workflow', 'factory-pack', 'ai-software-factory', 'whiteboard-workflow', 'layered-system', 'event-pipeline', 'blank']

const TO_FINISH = ['line-to-finish']

const ORDER = [...FACTORIES, ...MORE, ...TO_FINISH]

/**
 * Where each card would be laid out, by its id. The AI factories: three full rows. Under the second
 * heading: two full rows, then the last example and the blank diagram. Under the third: the one to finish.
 */
const LAYOUT: Record<string, { left: number; top: number; width: number; height: number }> = {
  'agent-platform-2027': { left: 0, top: 0, width: 270, height: 280 },
  'ticket-to-pull-request': { left: 290, top: 0, width: 270, height: 280 },
  'review-bottleneck': { left: 580, top: 0, width: 270, height: 280 },
  'emails-filtered': { left: 0, top: 300, width: 270, height: 280 },
  'alarm-at-night': { left: 290, top: 300, width: 270, height: 280 },
  'agentcore-on-aws': { left: 580, top: 300, width: 270, height: 280 },
  'ticket-in-three-phases': { left: 0, top: 600, width: 270, height: 280 },
  'built-the-old-way': { left: 290, top: 600, width: 270, height: 280 },
  'built-the-fast-lane': { left: 580, top: 600, width: 270, height: 280 },
  'workflow-3d': { left: 0, top: 940, width: 270, height: 280 },
  'dev-workflow': { left: 290, top: 940, width: 270, height: 280 },
  'factory-pack': { left: 580, top: 940, width: 270, height: 280 },
  'ai-software-factory': { left: 0, top: 1240, width: 270, height: 280 },
  'whiteboard-workflow': { left: 290, top: 1240, width: 270, height: 280 },
  'layered-system': { left: 580, top: 1240, width: 270, height: 280 },
  'event-pipeline': { left: 0, top: 1540, width: 270, height: 280 },
  blank: { left: 290, top: 1540, width: 270, height: 280 },
  'line-to-finish': { left: 0, top: 1880, width: 270, height: 280 },
}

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
const focused = () => document.activeElement?.getAttribute('data-example')
const open = () => act(() => useUI.getState().openDialog('examples'))

function press(key: string): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const box = LAYOUT[this.getAttribute('data-example') ?? ''] ?? { left: 0, top: 0, width: 0, height: 0 }
    return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box }
  }
  HTMLElement.prototype.scrollIntoView = () => {}

  const own = createDocument('My diagram')
  const node = createNode({ id: 'n_mine', layerId: own.layers[0].id })
  own.nodes[node.id] = node
  useDoc.getState().setDocument(own)
  useSim.getState().stop()
  useUI.setState({ dialog: null, toasts: [], viewMode: '3d' })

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

  it('shows a card per example, with a blank diagram after the last of the finished ones', () => {
    open()
    expect(cards().map((c) => c.getAttribute('data-example'))).toEqual(ORDER)
    const ticket = card('ticket-to-pull-request')
    expect(ticket.querySelector('.ex-card__name')?.textContent).toBe('Ticket to merged pull request')
    expect(ticket.querySelector('.ex-card__desc')?.textContent).toMatch(/^One ticket becomes a merged pull request/)
    expect(ticket.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 13 shapes')
    expect(card('agent-platform-2027').querySelector('.ex-card__meta')?.textContent).toMatch(/^8 layers, \d+ shapes$/)
    const first = card('workflow-3d')
    expect(first.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow in layers')
    expect(first.querySelector('.ex-card__desc')?.textContent).toMatch(/^From a production issue/)
    expect(first.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 20 shapes, 3 diagrams inside')
    const factory = card('ai-software-factory')
    expect(factory.querySelector('.ex-card__name')?.textContent).toBe('AI software factory')
    expect(factory.querySelector('.ex-card__desc')?.textContent).toMatch(/^Four layers of an AI software factory/)
    expect(factory.querySelector('.ex-card__meta')?.textContent).toBe('4 layers, 42 shapes, 3 diagrams inside')
    // The drawing the workflow started as has a card of its own.
    const whiteboard = card('whiteboard-workflow')
    expect(whiteboard.querySelector('.ex-card__name')?.textContent).toBe('Delivery workflow, as drawn on the whiteboard')
    expect(whiteboard.querySelector('.ex-card__meta')?.textContent).toBe('3 layers, 25 shapes, 3 diagrams inside')
    expect(card('blank').querySelector('.ex-card__name')?.textContent).toBe('Blank diagram')
    // An empty sheet has nothing to count: the blank card has no line of facts.
    expect(card('blank').querySelector('.ex-card__meta')).toBeNull()
    // The example made with gaps says what it is and what to do with it.
    const toFinish = card('line-to-finish')
    expect(toFinish.querySelector('.ex-card__name')?.textContent).toBe('A line to finish')
    expect(toFinish.querySelector('.ex-card__desc')?.textContent).toBe('A ticket line with three things left to fix. Open the panel under the drawing (Y) and fix them.')
    expect(toFinish.querySelector('.ex-card__meta')?.textContent).toBe('1 layer, 11 shapes')
    for (const id of ORDER.filter((x) => x !== 'blank')) expect(card(id).querySelector('.ex-card__meta')?.textContent, id).toMatch(/shapes/)
  })

  it('lists the showcase of the software factory pack as "Shape pack", and leaves out what is only for developers', () => {
    open()
    const pack = card('factory-pack')
    expect(pack.querySelector('.ex-card__name')?.textContent).toBe('Shape pack')
    expect(pack.querySelector('.ex-card__desc')?.textContent).toMatch(/^Every shape of the software factory pack/)
    expect(pack.querySelector('.ex-card__meta')?.textContent).toMatch(/^1 layer, \d+ shapes$/)
    expect(card('art-test')).toBeNull()
  })

  it('lists the seven AI factories first, under a heading of their own, then the other examples and the blank diagram, then the one to finish', () => {
    open()
    const sections = [...document.querySelectorAll<HTMLElement>('.ex-section')]
    expect(sections.map((section) => section.querySelector('h3')?.textContent)).toEqual(['AI factories', 'More examples', 'To finish'])
    const inSection = (section: HTMLElement) => [...section.querySelectorAll('.ex-card')].map((c) => c.getAttribute('data-example'))
    expect(inSection(sections[0])).toEqual(FACTORIES)
    expect(inSection(sections[1])).toEqual(MORE)
    expect(inSection(sections[2])).toEqual(TO_FINISH)
    // Each group of cards is named by its heading, and each heading has an id of its own.
    for (const section of sections) {
      const heading = section.querySelector('h3')!
      expect(section.querySelector('[role="group"]')?.getAttribute('aria-labelledby')).toBe(heading.id)
    }
    expect(sections.map((section) => section.querySelector('h3')?.id)).toEqual(['ex-section-factories', 'ex-section-more', 'ex-section-finish'])
  })

  it('lists only examples a person would open: the diagrams kept for tests have no card and no heading', () => {
    open()
    for (const id of ['tiny', 'kitchen', 'art-test']) expect(card(id), id).toBeNull()
    expect(dialog()?.textContent).not.toContain('For testing')
    expect([...(dialog()?.querySelectorAll('h3') ?? [])].map((heading) => heading.textContent)).toEqual(['AI factories', 'More examples', 'To finish'])
    // Every card is a full one, with a sentence about the diagram.
    for (const each of cards()) expect(each.querySelector('.ex-card__desc')?.textContent, each.getAttribute('data-example')!).toMatch(/\.$/)
  })

  it('pictures every example once the thumbnails are drawn, on the background of its own diagram', async () => {
    open()
    await act(async () => {
      await loadThumbnails()
    })
    for (const id of ORDER.filter((x) => x !== 'blank')) {
      expect(card(id).querySelector('.ex-card__thumb > svg'), id).not.toBeNull()
    }
    expect(card('blank').querySelector('.ex-card__thumb > svg')).toBeNull()
    const thumb = (id: string) => card(id).querySelector<HTMLElement>('.ex-card__thumb')!
    expect(thumb('workflow-3d').style.getPropertyValue('--ex-thumb-bg')).toBe('#f3f5f9')
    for (const id of FACTORIES) expect(thumb(id).style.getPropertyValue('--ex-thumb-bg'), id).toBe('#0f2440')
    expect(thumb('layered-system').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
    expect(thumb('ai-software-factory').style.getPropertyValue('--ex-thumb-bg')).toBe('#0f2440')
    // The pictures are decoration: the card's text names it.
    expect(thumb('workflow-3d').getAttribute('aria-hidden')).toBe('true')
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
    expect(cards().filter((c) => c.tabIndex === 0).map((c) => c.getAttribute('data-example'))).toEqual(['agent-platform-2027'])
    press('ArrowRight')
    expect(cards().filter((c) => c.tabIndex === 0).map((c) => c.getAttribute('data-example'))).toEqual(['ticket-to-pull-request'])
  })

  it('moves between the cards with the arrow keys, Home and End', () => {
    open()
    press('ArrowRight')
    expect(focused()).toBe('ticket-to-pull-request')
    press('ArrowDown')
    expect(focused()).toBe('alarm-at-night')
    press('ArrowLeft')
    expect(focused()).toBe('emails-filtered')
    press('ArrowUp')
    expect(focused()).toBe('agent-platform-2027')
    // Down the second column, across the heading, into the other examples and back.
    press('ArrowRight')
    press('ArrowDown')
    press('ArrowDown')
    expect(focused()).toBe('built-the-old-way')
    press('ArrowDown')
    expect(focused()).toBe('dev-workflow')
    press('ArrowDown')
    expect(focused()).toBe('whiteboard-workflow')
    press('ArrowLeft')
    expect(focused()).toBe('ai-software-factory')
    press('ArrowUp')
    expect(focused()).toBe('workflow-3d')
    press('ArrowUp')
    expect(focused()).toBe('ticket-in-three-phases')
    // The last card is the one to finish, under the last heading: up from it, across that heading, and back.
    press('End')
    expect(focused()).toBe('line-to-finish')
    press('ArrowRight')
    expect(focused()).toBe('line-to-finish')
    press('ArrowUp')
    expect(focused()).toBe('event-pipeline')
    press('ArrowRight')
    expect(focused()).toBe('blank')
    press('ArrowUp')
    expect(focused()).toBe('whiteboard-workflow')
    press('ArrowDown')
    expect(focused()).toBe('blank')
    press('ArrowDown')
    expect(focused()).toBe('line-to-finish')
    press('ArrowLeft')
    expect(focused()).toBe('blank')
    press('ArrowLeft')
    expect(focused()).toBe('event-pipeline')
    press('Home')
    expect(focused()).toBe('agent-platform-2027')
    press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('has eighteen cards under three headings, and the arrow keys alone reach the last heading and come back', () => {
    open()
    expect(cards()).toHaveLength(18)
    const heading = () => document.activeElement?.closest('.ex-section')?.querySelector('h3')?.textContent
    // Down the first column: the factories, the other examples, and the one to finish.
    const down: Array<[card: string | null | undefined, under: string | null | undefined]> = [[focused(), heading()]]
    for (let i = 0; i < 7; i++) {
      press('ArrowDown')
      down.push([focused(), heading()])
    }
    expect(down).toEqual([
      ['agent-platform-2027', 'AI factories'],
      ['emails-filtered', 'AI factories'],
      ['ticket-in-three-phases', 'AI factories'],
      ['workflow-3d', 'More examples'],
      ['ai-software-factory', 'More examples'],
      ['event-pipeline', 'More examples'],
      ['line-to-finish', 'To finish'],
      // Nothing is below the last card: the focus stays on it.
      ['line-to-finish', 'To finish'],
    ])
    // And back up the same way, to the reference.
    const up: Array<string | null | undefined> = []
    for (let i = 0; i < 7; i++) {
      press('ArrowUp')
      up.push(focused())
    }
    expect(up).toEqual(['event-pipeline', 'ai-software-factory', 'workflow-3d', 'ticket-in-three-phases', 'emails-filtered', 'agent-platform-2027', 'agent-platform-2027'])
    // Left and right run on through all eighteen, across both headings, and stop at the ends.
    const along: Array<string | null | undefined> = [focused()]
    for (let i = 0; i < 18; i++) {
      press('ArrowRight')
      along.push(focused())
    }
    expect(along).toEqual([...ORDER, 'line-to-finish'])
    for (let i = 0; i < 17; i++) press('ArrowLeft')
    expect(focused()).toBe('agent-platform-2027')
    // One card is the Tab stop the whole time: the one in focus.
    expect(cards().filter((c) => c.tabIndex === 0)).toHaveLength(1)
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
    act(() => card('ticket-to-pull-request').click())
    expect(useUI.getState().viewMode).toBe('2d')
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Opened Ticket to merged pull request. Press 3 to see its 3 layers in 3D.'])
    // And the one to finish, one layer: nothing to lift apart.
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
    expect(card('agentcore-on-aws').querySelector('.ex-card__desc')?.textContent).toMatch(/, so a recorded request plays on it\.$/)
  })

  it('explains its keys', () => {
    open()
    const legend = document.querySelector('.ex-keys')!
    expect(legend.textContent).toMatch(/Move.*Open.*Close/)
    expect(legend.querySelectorAll('kbd kbd').length).toBeGreaterThanOrEqual(6)
  })
})
