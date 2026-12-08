// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { commandsForChord } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { wire } from '../../model/testing/drawing'
import { peekedNow } from '../../peek/peeked'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { OpenCard } from '../whatIs/OpenCard'
import { closeCard, openCard, useOpenCard } from '../whatIs/open'
import { hop } from './hop'
import { theLine } from './testing/line'
import { BACK_KEY } from './trail'

const doors = vi.hoisted(() => ({ select: vi.fn(), reveal: vi.fn(), rest: vi.fn() }))
/** What the page says of the stage and of the shape gone to: nothing, as on a page without a stage, unless a test says otherwise. */
const seen = vi.hoisted(() => ({ stage: null as Box | null, shape: null as Box | null }))
vi.mock('../whatIs/onStage', async (original) => ({ ...(await original<typeof import('../whatIs/onStage')>()), stageOnScreen: () => seen.stage, shapeOnScreen: () => seen.shape }))
vi.mock('../../scene/stage/marked', async (original) => ({ ...(await original<typeof import('../../scene/stage/marked')>()), restBeside: doors.rest }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), selectFromKeyboard: doors.select, revealNodes: doors.reveal }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * Travelling from the open card on a page without layout: after a hop the keyboard is in the card, on the
 * first way out; Enter goes on, the key that goes back goes back from anywhere in the card; the way back is the
 * map's first row. Where the card stands is ./stays.test.ts's; that the drawing does not move is seen in the
 * running app (e2e/card-neighbours.spec.ts).
 */

/** Where the open card is put on the page. */
let host: HTMLDivElement
let root: Root

const card = () => document.querySelector<HTMLElement>('.whatis-open__card')
const middle = () => card()?.querySelector('.neighbours__self-name')?.textContent
const back = () => card()?.querySelector<HTMLElement>('.neighbours__back') ?? null
/** The names on the tiles of "Goes out", in their order. */
const waysOut = () => [...(card()?.querySelectorAll(".neighbours__tiles[data-side='out'] .neighbours__name") ?? [])].map((name) => name.textContent)
const focused = () => document.activeElement as HTMLElement | null
const press = (target: Element | null | undefined) => act(() => void target?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** A key goes down on what holds the keyboard; a button is pressed by Enter unless something on the way took the key. */
function key(name: string, held: { shiftKey?: boolean; repeat?: boolean } = {}): void {
  act(() => {
    const target = focused()
    const went = target?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...held }))
    if (went && name === 'Enter' && target instanceof HTMLButtonElement) target.click()
  })
}
const goBack = () => key('Enter', { shiftKey: true })
/** The tile of the neighbour of that name, in the open card. */
const tile = (name: string) => [...(card()?.querySelectorAll<HTMLElement>('button.neighbours__tile') ?? [])].find((one) => one.textContent?.includes(name))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.setState({ doc: theLine() })
  useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(createElement(OpenCard)))
  for (const door of Object.values(doors)) door.mockClear()
  seen.stage = null
  seen.shape = null
})

afterEach(() => {
  act(() => closeCard())
  act(() => root.unmount())
  host.remove()
  useUI.setState({ presenting: false })
  useDoc.setState({ doc: createDocument() })
})

describe('after a hop, while building', () => {
  it('the keyboard is in the card, on the first tile of “Goes out”, though the pointer pressed', () => {
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))

    expect(middle()).toBe('Coding agent')
    expect(card()?.contains(focused())).toBe(true)
    expect(focused()?.querySelector('.neighbours__name')?.textContent).toBe('Pull request')
  })

  it('marks no neighbour on the drawing for the tile the app gave the keyboard to', () => {
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))

    expect(focused()?.matches('button[data-shape]')).toBe(true)
    expect(peekedNow()).toBeNull()
  })

  it('Enter twice with no wait is two hops: the keyboard is on the next way out before the next key arrives', () => {
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))

    key('Enter')
    key('Enter')

    expect(middle()).toBe('CI pipeline')
    expect(doors.select.mock.calls.map(([ids]) => ids)).toEqual([['agent'], ['pr'], ['ci']])
  })

  it('stands on the first way out that is not on the way back: Enter walks down the line and not round a circle', () => {
    // "CI pipeline" sends failed work back to "Coding agent" by its first line, and goes on to the note by its second.
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, redo: wire('redo', 'ci', 'agent'), on: wire('on', 'ci', 'memo') } } })))
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))

    key('Enter')
    key('Enter')

    expect(middle()).toBe('CI pipeline')
    expect(waysOut()).toEqual(['Coding agent', 'Ask legal first'])
    expect(focused()?.querySelector('.neighbours__name')?.textContent).toBe('Ask legal first')
  })

  it('stands on the first way out where every one is on the way back', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, redo: wire('redo', 'ci', 'agent'), again: wire('again', 'ci', 'ticket') } } })))
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))

    key('Enter')
    key('Enter')

    expect(middle()).toBe('CI pipeline')
    expect(focused()?.querySelector('.neighbours__name')?.textContent).toBe(waysOut()[0])
  })

  it('stands on the first tile of “Comes in” where nothing goes out, and a click on a tile leaves it in the card', () => {
    act(() => hop('agent', 'pr', { by: 'pointer', corner: null }))

    press(focused())

    expect(middle()).toBe('CI pipeline')
    expect(card()?.contains(focused())).toBe(true)
    expect(focused()?.querySelector('.neighbours__name')?.textContent).toBe('Pull request')
  })

  it('moves no keyboard in a card that “What is this shape?” opened: it is where the kit’s panel put it, as before', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))

    // A page without layout has no stop of Tab: the panel holds the keyboard itself.
    expect(focused()).toBe(document.querySelector('[role="dialog"]'))
    expect(back()).toBeNull()
  })
})

describe('a second press at the same place, as a double click makes it', () => {
  /** What a press of the pointer is to the page, in its order. */
  const OF_A_PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const
  /** When the first press of a case is made, by the page's clock: an event says when it was made by that clock. A case begins long after the last. */
  let first = 0
  /** The page's clock says `ms` after the first press. */
  const later = (ms: number) => vi.setSystemTime(first + ms)

  /** A press of the pointer at a point of the page, on what stands there. Answers what of it the page heard under the window. */
  function pointerPresses(target: Element | null | undefined, x: number, y: number): string[] {
    const heard: string[] = []
    const hears = (event: Event) => void heard.push(event.type)
    for (const type of OF_A_PRESS) document.addEventListener(type, hears)
    act(() => {
      for (const type of OF_A_PRESS) target?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 }))
    })
    for (const type of OF_A_PRESS) document.removeEventListener(type, hears)
    return heard
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    first += 10_000
    later(0)
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    pointerPresses(tile('Pull request'), 400, 300)
  })
  afterEach(() => void vi.useRealTimers())

  it('the first press goes to the neighbour', () => {
    expect(middle()).toBe('Pull request')
    expect(doors.select).toHaveBeenLastCalledWith(['pr'])
  })

  it('goes nowhere: the tile that the card of arrival put under the pointer is not pressed, and nothing of the press reaches the page', () => {
    later(150)

    expect(pointerPresses(tile('CI pipeline'), 401, 302)).toEqual([])
    expect(middle()).toBe('Pull request')
  })

  it('reaches neither “Back” nor what stands where the card gave way, as long as a double click takes', () => {
    later(300)
    expect(pointerPresses(back(), 400, 300)).toEqual([])
    later(450)
    expect(pointerPresses(document.body, 398, 299)).toEqual([])

    expect(middle()).toBe('Pull request')
    expect(useOpenCard.getState().item).toEqual({ node: 'pr' })
  })

  it('refuses the browser its mousedown, which would take the keyboard off the first way out and select words', () => {
    later(150)
    const goesDown = (type: string) => tile('Coding agent')?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 400, clientY: 300, detail: 1 }))

    expect(goesDown('pointerdown')).toBe(true)
    expect(goesDown('mousedown')).toBe(false)
  })

  it('a press that comes later is a press: it travels on', () => {
    later(700)

    expect(pointerPresses(tile('CI pipeline'), 400, 300)).toContain('click')
    expect(middle()).toBe('CI pipeline')
  })

  it('a press elsewhere is a press, however soon', () => {
    later(150)
    pointerPresses(back(), 440, 300)

    expect(middle()).toBe('Coding agent')
  })

  it('a key is no press of the pointer: Enter goes on at once', () => {
    later(150)
    key('Enter')

    expect(middle()).toBe('CI pipeline')
  })

  describe('but on “Back to …” every press counts, however fast', () => {
    /** The gaps between two presses that a double click has, in milliseconds, and one that is longer. */
    const SOON = [80, 150, 300, 499]
    const GAPS = [...SOON, 600]
    /** When the first press on “Back to …” is made: long after the press on the tile that began the case. */
    const BEGUN = 2_000
    /** The pointer presses where “Back to …” stands, `ms` after its first press there, on what stands there now. Answers what of it the page heard. */
    function pressesThere(on: Element | null | undefined, ms: number): string[] {
      later(BEGUN + ms)
      return pointerPresses(on, 520, 300)
    }

    it.each(GAPS)('twice, %i ms apart, walks two places back, and the row goes with the last', (gap) => {
      pressesThere(back(), 0)
      expect(middle()).toBe('Coding agent')

      expect(pressesThere(back(), gap)).toEqual(OF_A_PRESS)
      expect(middle()).toBe('New ticket')
      expect(back()).toBeNull()
    })

    it.each(GAPS)('five times, %i ms apart, walks five places back', (gap) => {
      for (const [from, to] of [['pr', 'ci'], ['ci', 'pr'], ['pr', 'agent']]) act(() => hop(from, to, { by: 'pointer', corner: null }))
      const stood: (string | null | undefined)[] = []

      for (let press = 0; press < 5; press++) {
        pressesThere(back(), press * gap)
        stood.push(middle())
      }

      expect(stood).toEqual(['Pull request', 'CI pipeline', 'Pull request', 'Coding agent', 'New ticket'])
      expect(back()).toBeNull()
    })

    it.each(SOON)('then a tile at the same place %i ms later is not pressed: nothing of the press reaches the page', (gap) => {
      pressesThere(back(), 0)

      expect(pressesThere(tile('Pull request'), gap)).toEqual([])
      expect(middle()).toBe('Coding agent')
    })

    it.each(SOON)('the last press on it, after which a tile or the stage stands there: a press %i ms later does nothing', (gap) => {
      pressesThere(back(), 0)
      pressesThere(back(), gap)
      expect(back()).toBeNull()

      expect(pressesThere(tile('Coding agent'), gap + 100)).toEqual([])
      expect(pressesThere(document.body, gap + 200)).toEqual([])
      expect(middle()).toBe('New ticket')
      expect(useOpenCard.getState().item).toEqual({ node: 'ticket' })
    })
  })
})

describe('a key that is held down', () => {
  it('goes one hop: its own repeats press no tile of the card of arrival', () => {
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))

    key('Enter')
    key('Enter', { repeat: true })
    key('Enter', { repeat: true })

    expect(middle()).toBe('Pull request')
    expect(doors.select.mock.calls.map(([ids]) => ids)).toEqual([['agent'], ['pr']])
  })

  it('goes back one hop: the repeats of the key that goes back walk no further', () => {
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))
    key('Enter')
    key('Enter')
    expect(middle()).toBe('CI pipeline')

    goBack()
    key('Enter', { shiftKey: true, repeat: true })

    expect(middle()).toBe('Pull request')
  })
})

describe('the way back', () => {
  it('is the map’s first row, named after the shape that was left, with the key that goes back on a cap', () => {
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))

    expect(back()?.querySelector('.neighbours__back-name')?.textContent).toBe('Back to New ticket')
    expect(back()?.querySelector('kbd')).not.toBeNull()
    expect(card()?.querySelector('.neighbours')?.firstElementChild).toBe(back())
  })

  it('a press on it walks back hop by hop, and the row goes with the last', () => {
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    key('Enter')
    expect(back()?.textContent).toContain('Back to Coding agent')

    press(back())
    expect(middle()).toBe('Coding agent')
    press(back())

    expect(middle()).toBe('New ticket')
    expect(back()).toBeNull()
    expect(card()?.contains(focused())).toBe(true)
  })

  it('the key goes back from a tile without pressing it, from “Back” itself and from the door to the explanation', () => {
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))
    key('Enter')
    key('Enter')
    expect(middle()).toBe('CI pipeline')

    goBack()
    expect(middle()).toBe('Pull request')
    act(() => back()?.focus())
    goBack()
    expect(middle()).toBe('Coding agent')
    act(() => card()?.querySelector<HTMLElement>('.whatis__edit')?.focus())
    goBack()

    expect(middle()).toBe('New ticket')
  })

  it('the key goes back from a person’s own words too, where the keyboard starts in a card the pointer opened', () => {
    act(() => useDoc.getState().explain(['agent'], [], { id: 'x_words', blocks: [{ block: 'text', runs: [{ text: 'Never merges alone.' }] }] }))
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    act(() => card()?.querySelector<HTMLElement>('.whatis__all')?.focus())
    expect(focused()?.classList.contains('whatis__all')).toBe(true)

    goBack()

    expect(middle()).toBe('New ticket')
  })

  it('is forgotten at Esc: the key then does nothing, in a card opened anew too', () => {
    act(() => hop('ticket', 'agent', { by: 'keys', corner: null }))
    key('Escape')
    expect(useOpenCard.getState().item).toBeNull()

    act(() => openCard({ node: 'agent' }, 'keys'))
    goBack()

    expect(middle()).toBe('Coding agent')
    expect(back()).toBeNull()
  })

  it('presses no tile where no way back is left: the key that goes back never goes on', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))
    act(() => card()?.querySelector<HTMLElement>('button.neighbours__tile')?.focus())
    expect(focused()?.classList.contains('neighbours__tile')).toBe(true)

    goBack()

    expect(middle()).toBe('Coding agent')
    expect(doors.select).not.toHaveBeenCalled()
  })

  it('is the rename’s chord on the stage and the card’s own inside the card: the keyboard stands on the card’s control there', () => {
    registerAllCommands()

    expect(commandsForChord(BACK_KEY).map((command) => command.id)).toEqual(['edit.text', 'edit.drop', 'edit.text.several', 'layer.rename'])
  })
})

describe('once the card of arrival stands', () => {
  const frames = (count: number) =>
    act(async () => {
      for (let at = 0; at < count; at++) await new Promise((next) => requestAnimationFrame(next))
    })

  it('tells the camera of the card for a shape that was not whole on the stage, once, and only when the card is drawn at its own size: the kit’s panel opens with a scale', async () => {
    seen.stage = { left: 0, top: 0, width: 1000, height: 700 }
    seen.shape = { left: 990, top: 100, width: 60, height: 40 }
    let drawn = 314
    const laidOut = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(324)
    const onPage = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, drawn, 200))

    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    await frames(3)
    expect(doors.rest).not.toHaveBeenCalled()
    drawn = 324
    await frames(3)

    expect(doors.rest).toHaveBeenCalledExactlyOnceWith('agent', card())
    laidOut.mockRestore()
    onPage.mockRestore()
  })

  it('tells the camera nothing for a shape that was whole on the stage as the press was made', async () => {
    seen.stage = { left: 0, top: 0, width: 1000, height: 700 }
    seen.shape = { left: 500, top: 100, width: 60, height: 40 }

    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    await frames(3)

    expect(doors.rest).not.toHaveBeenCalled()
  })
})

describe('in front of a room', () => {
  beforeEach(() => act(() => useUI.setState({ presenting: true })))

  it('“Back” is pressed by the pointer: no key is drawn on it, no key goes back and no keyboard is moved onto a tile', () => {
    act(() => hop('ticket', 'agent', { by: 'pointer', corner: null }))
    press(tile('Pull request'))

    expect(middle()).toBe('Pull request')
    expect(back()?.textContent).toBe('Back to Coding agent')
    expect(focused()?.classList.contains('neighbours__tile')).toBe(false)
    expect(doors.select).not.toHaveBeenCalled()

    press(back())
    expect(middle()).toBe('Coding agent')
  })
})
