// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { EXPLAIN_TITLES } from '../../model/explanation'
import type { ExplanationBlock } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { whatIsCommands } from './commands'
import { closeCard, openCard } from './open'
import { card, explain, now, pointAt, rest, theCardOnAPage, wait, walk, WORDS } from './testing/cardOnPage'

const doors = vi.hoisted(() => ({ opened: vi.fn(async () => true), ran: vi.fn(), rightClicked: vi.fn(), leftPressed: vi.fn() }))
vi.mock('../../scene/diagramTransition', async (original) => ({ ...(await original<typeof import('../../scene/diagramTransition')>()), openDiagramOf: doors.opened }))
vi.mock('../../scene/overlay/rightClickAt', () => ({ rightClickAt: doors.rightClicked, leftPressAt: doors.leftPressed }))

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card that is OPEN, in a DOM without layout: what it holds, where the keyboard is, what Tab walks, what a
 * key inside does and how it closes; and "More" on the pointer's card, with words that are cut. Where it stands
 * and how its words scroll are seen in the running app.
 */

theCardOnAPage()

const open = () => document.querySelector<HTMLElement>('[role="dialog"]')
const stops = () => [...(open()?.querySelectorAll<HTMLElement>('a[href], button, [tabindex="0"]') ?? [])].map((stop) => stop.textContent)
const key = (target: Element | null, name: string) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => void target?.dispatchEvent(event))
  return event
}
const LONG: ExplanationBlock[] = [...WORDS, { block: 'text', runs: [{ text: 'A second paragraph.' }] }]

beforeEach(() => {
  for (const door of Object.values(doors)) door.mockClear()
  act(() =>
    useDoc.setState(({ doc }) => {
      const inside = newSubDiagram('Inside', 'inside')
      const far = createNode({ id: 'far', layerId: doc.layers[0].id, kind: 'box', label: 'Review agent' })
      return { doc: { ...doc, nodes: { ...doc.nodes, far, agent: { ...doc.nodes.agent, explodesTo: 'inside' } }, edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'far' }) }, diagrams: { inside } } }
    }),
  )
  explain(['agent'], ['wire'])
})

afterEach(() => act(() => closeCard()))

describe('the card that is open', () => {
  it('is a dialog named after its shape, with the keyboard in it, that holds the head, the words whole, the row and the door to the explanation', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    expect(open()?.getAttribute('aria-label')).toBe('What Coding agent is')
    expect(open()?.contains(document.activeElement)).toBe(true)
    expect(open()?.querySelector('.whatis__name')?.textContent).toBe('Coding agent')
    expect(open()?.querySelector('.whatis__kind')?.textContent).toBe('Ephemeral agent')
    expect(open()?.querySelector('.whatis__sentence')?.textContent).toBe('Spins up for one task, then goes away.')
    expect(open()?.querySelector('.whatis__all')?.textContent).toBe('Never merges. The runbook (wiki.example.com)')
    expect(open()?.querySelector('.whatis__keys')?.textContent).toBe('Tab walks what can be pressed, Esc closes')
  })

  it('Tab walks its link, the row of the diagram inside, the neighbour of its map and "Edit the explanation…", in that order', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    expect(stops()).toEqual(['The runbook', expect.stringMatching(/^Inside0 shapes/), 'Review agent', EXPLAIN_TITLES.edit])
  })

  it('"Edit the explanation…" selects the item and runs the explanation’s command', () => {
    const write = splitDefs([{ id: 'explain.write', title: EXPLAIN_TITLES.edit, group: 'Edit', run: doors.ran }])
    registerCommands(write)
    act(() => openCard({ node: 'agent' }, 'keys'))

    act(() => [...(open()?.querySelectorAll('button') ?? [])].find((button) => button.textContent === EXPLAIN_TITLES.edit)?.click())
    unregisterCommands(['explain.write'])

    expect(useUI.getState().selection).toEqual({ nodeIds: ['agent'], edgeIds: [] })
    expect(doors.ran).toHaveBeenCalledTimes(1)
  })

  it('keeps a plain key from the stage, and leaves Tab, Esc and a chord with Ctrl to who they belong to', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))
    const heard = vi.fn()
    window.addEventListener('keydown', heard)

    const link = open()?.querySelector('a') ?? null
    key(link, 'ArrowDown')
    key(link, 'v')
    expect(heard).not.toHaveBeenCalled()
    expect(open()).not.toBeNull()

    act(() => void link?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', heard)
  })

  it('Esc closes it and the keyboard is the stage’s again: nothing of the page holds it', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    key(document.activeElement, 'Escape')

    expect(open()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('keeps a left press on its plate, where the pointer’s card hands it to the stage: a person asked for this card, and it stays', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    act(() => void open()?.querySelector('.whatis__name')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true })))

    expect(doors.leftPressed).not.toHaveBeenCalled()
    expect(open()).not.toBeNull()
  })

  it('a right click on it closes it and is the stage’s at that point, as on the pointer’s card, and the browser’s own menu does not show', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))
    const head = open()?.querySelector('.whatis__name') ?? null
    const rightButton = (type: string) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: 321, clientY: 123 })
      act(() => void head?.dispatchEvent(event))
      return event
    }

    rightButton('pointerdown')
    const menu = rightButton('contextmenu')
    rightButton('pointerup')
    // The stage is asked once the browser's own event for the press has passed.
    wait(1)

    expect(menu.defaultPrevented).toBe(true)
    expect(open()).toBeNull()
    expect(doors.rightClicked).toHaveBeenCalledExactlyOnceWith({ x: 321, y: 123 })
    expect(doors.opened).not.toHaveBeenCalled()
  })

  it('a press elsewhere closes it', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    act(() => void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))

    expect(open()).toBeNull()
  })

  it('goes when a dialog or the list of commands opens, and when its shape leaves the drawing', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))
    now({ dialog: 'palette' })
    expect(open()).toBeNull()

    now({ dialog: null })
    act(() => openCard({ node: 'far' }, 'keys'))
    expect(open()?.getAttribute('aria-label')).toBe('What Review agent is')
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { agent: doc.nodes.agent } } })))
    expect(open()).toBeNull()
  })

  it('is for a connector too: headed by the two shapes it joins, with the words, its two ends and the door, and no row; the keyboard starts on the shape it arrives at', () => {
    act(() => openCard({ connector: 'wire' }, 'keys'))

    expect(open()?.getAttribute('aria-label')).toBe('What Coding agent to Review agent is')
    expect(open()?.querySelector('.whatis__name')?.textContent).toBe('Coding agent to Review agent')
    expect(stops()).toEqual(['The runbook', 'Coding agent', 'Review agent', EXPLAIN_TITLES.edit])
    expect(document.activeElement?.textContent).toBe('Review agent')
  })

  it('starts the keyboard on its words where the pointer opened it: a press of the pointer arms no link for Enter', () => {
    act(() => openCard({ node: 'agent' }, 'pointer'))

    expect(document.activeElement).toBe(open()?.querySelector('.whatis__all'))
    expect(open()?.querySelector('.whatis__inside')?.textContent).toContain('Click to open')
  })

  it('says how keys open the diagram inside where keys opened it', () => {
    registerCommands(splitDefs([{ id: 'diagram.open', title: 'Open the diagram inside', group: 'View', keys: ['Mod+Enter'], run: doors.ran }]))
    act(() => openCard({ node: 'agent' }, 'keys'))
    unregisterCommands(['diagram.open'])

    expect(open()?.querySelector('.whatis__inside')?.textContent).toMatch(/Press .+ to open$/)
  })

  describe('in the 3D view, where the pointer’s card shows no picture of the diagram inside', () => {
    const picture = () => open()?.querySelector('.whatis__inside .whatis__picture') ?? null

    beforeEach(() => now({ viewMode: '3d' }))

    afterEach(() => now({ viewMode: '2d' }))

    it('shows the picture where the pointer opened it', () => {
      act(() => openCard({ node: 'agent' }, 'pointer'))

      expect(picture()).not.toBeNull()
    })

    it('shows the picture while someone presents', () => {
      now({ presenting: true })
      act(() => openCard({ node: 'agent' }, 'pointer'))

      expect(picture()).not.toBeNull()
    })
  })

  describe('in front of a room, where it is the pointer’s alone', () => {
    const face = () => open()?.querySelector<HTMLElement>('.whatis-open__card') ?? null
    /** What a key that was pressed in the card does: whether the app heard it, and whether the card is still there. */
    const pressed = (name: string) => {
      const heard = vi.fn()
      window.addEventListener('keydown', heard)
      const event = key(document.activeElement, name)
      window.removeEventListener('keydown', heard)
      return { heard: heard.mock.calls.length, open: open() !== null, prevented: event.defaultPrevented }
    }

    beforeEach(() => {
      now({ presenting: true })
      act(() => openCard({ node: 'agent' }, 'pointer'))
    })

    it('has no door to the explanation, and says of the keys that Esc closes it: nothing is written and no key walks it', () => {
      expect(stops()).toEqual(['The runbook', expect.stringMatching(/^Inside0 shapes/), 'Review agent'])
      expect(open()?.querySelector('.whatis__keys')?.textContent).toBe('Esc closes')
      expect(open()?.querySelector('.whatis__inside')?.textContent).toContain('Click to open')
    })

    it('rests the keyboard on the card itself, on no link and no button', () => {
      expect(document.activeElement).toBe(face())
    })

    it.each(['PageDown', 'ArrowRight', 'ArrowDown', 'Enter', 'ArrowLeft', 'Backspace', ' ', 'Tab', 'p'])('lets go at the key "%s", which is the app’s: the clicker’s keys turn the slide', (name) => {
      expect(pressed(name)).toEqual({ heard: 1, open: false, prevented: false })
    })

    it('closes at Esc, which goes no further: presenting goes on', () => {
      expect(pressed('Escape')).toEqual({ heard: 0, open: false, prevented: true })
    })

    it('takes the keyboard back from a link that was clicked: the next key is no link’s', () => {
      act(() => open()?.querySelector('a')?.focus())

      expect(document.activeElement).toBe(face())
      expect(pressed('Enter')).toEqual({ heard: 1, open: false, prevented: false })
    })
  })

  it('lets no other card come while it is open', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    pointAt('box')
    rest()

    expect(card()).toBeNull()
  })

  it('stands where the card it takes the place of stood, where it was opened with that card’s corner: a press on a neighbour goes on in place', () => {
    act(() => openCard({ node: 'agent' }, 'pointer', { left: 300, top: 200 }))

    expect([open()?.style.left, open()?.style.top]).toEqual(['300px', '200px'])
  })
})

describe('"More", under words that are cut', () => {
  /** A page without layout cuts nothing: here the box of the card's words holds more than it shows. */
  const cutWords = () => vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('explain-cut') ? 400 : 0
  })

  it('is a button on the pointer’s card, which then takes the pointer; a click opens the card with the words whole', () => {
    const cut = cutWords()
    explain(['box'], [], LONG)
    pointAt('box')
    rest()
    const more = card()?.querySelector<HTMLElement>('button.whatis__more')

    expect(more?.textContent).toBe('More')
    expect(card()?.hasAttribute('data-pressable')).toBe(true)

    act(() => more?.click())
    cut.mockRestore()

    expect(open()?.getAttribute('aria-label')).toBe('What A box is')
    expect(open()?.querySelector('.whatis__all')?.textContent).toContain('A second paragraph.')
    expect(document.activeElement).toBe(open()?.querySelector('.whatis__all'))
    expect(card()).toBeNull()
  })

  it('is no button on a card that keys brought: it names the command that opens the card', () => {
    const commands = splitDefs(whatIsCommands())
    registerCommands(commands)
    const cut = cutWords()
    explain(['box'], [], LONG)
    walk()
    rest()
    cut.mockRestore()
    unregisterCommands(commands.map((command) => command.id))

    expect(card()?.querySelector('button.whatis__more')).toBeNull()
    expect(card()?.querySelector('span.whatis__more')?.textContent).toContain('More: “What is this shape?”')
  })

  it('is not there under words that are whole', () => {
    explain(['box'], [], LONG)
    pointAt('box')
    rest()

    expect(card()?.querySelector('.whatis__more')).toBeNull()
  })
})
