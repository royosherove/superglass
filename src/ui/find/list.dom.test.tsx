// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { ON_DRAWING } from '../../commands/palette/onDrawing'
import { recentCommandIds } from '../../commands/palette/recent'
import { COMMANDS, EXPLANATION, GO_TO, nothingMatches, ON_THIS_DRAWING, TYPE_ANYTHING } from '../../find/words'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CommandPalette } from '../CommandPalette'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * What is on the drawing, in the list of commands as it is drawn: the app's own commands and the commands' small
 * document with one shape more on its middle layer, “Zebra crossing” (z): a name no command's title says.
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  useDoc.getState().addNode({ id: 'z', layerId: 'mid', x: 300, z: 0, label: 'Zebra crossing' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CommandPalette />))
  act(() => useUI.getState().openDialog('palette'))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

const field = () => document.querySelector<HTMLInputElement>('.palette [role="combobox"]')!

function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const key = (name: string): void => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))

/** The first rows of the list, each as what it is and its words: a heading, an item of the drawing, a command. */
const rows = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.palette__rows > *')].slice(0, 4).map((row) => {
    const is = row.hasAttribute('data-heading') ? 'heading' : row.hasAttribute('data-item') ? 'item' : 'command'
    return `${is}: ${is === 'command' ? row.getAttribute('data-command') : row.textContent}`
  })
const inHand = () => document.querySelector<HTMLElement>('.palette [role="option"][aria-selected="true"]')
const foot = () => document.querySelector('.palette__foot')?.textContent ?? ''

describe('what is on the drawing, in the list of commands', () => {
  it('lists nothing of the drawing while nothing is typed, and its field says what it finds', () => {
    expect(document.querySelector('[data-item]')).toBeNull()
    expect(field().placeholder).toBe(TYPE_ANYTHING)
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Commands')
  })

  it('hears the rest of a question as the commands do: “how do i find the zebra?” lists the item “find the zebra” lists, first where that is first, marked on the rest’s letters, in Basic too', () => {
    for (const mode of ['factory', 'basic'] as const) {
      act(() => useUI.getState().setAppMode(mode))
      for (const [question, rest] of [
        ['how do i find the zebra?', 'find the zebra'],
        ['How to zeb', 'zeb'],
      ]) {
        type(rest)
        const alone = { rows: rows(), inHand: inHand()?.getAttribute('data-item'), marked: inHand()?.querySelector('mark')?.textContent }
        expect([alone.rows[1], alone.inHand], `${rest}, ${mode}`).toEqual([`item: Zebra crossingRounded box · Mid${GO_TO}`, 'z'])
        type(question)
        expect({ rows: rows(), inHand: inHand()?.getAttribute('data-item'), marked: inHand()?.querySelector('mark')?.textContent }, `${question}, ${mode}`).toEqual(alone)
      }
    }
    // The quote under a list that finds nothing is what was typed, whole.
    type('how do i qqqqzzzz')
    expect(document.querySelector('.palette__empty')?.textContent).toContain(nothingMatches('how do i qqqqzzzz'))
  })

  it('leads with the shape whose name says the typing, under its heading, with the commands under theirs', () => {
    type('ze')
    expect(rows().slice(0, 3)).toEqual([`heading: ${ON_THIS_DRAWING}`, `item: Zebra crossingRounded box · Mid${GO_TO}`, `heading: ${COMMANDS}`])
    expect(document.querySelector(`[data-heading="${ON_DRAWING}"]`)?.textContent).toBe(ON_THIS_DRAWING)
    expect(inHand()?.getAttribute('data-item')).toBe('z')
    expect(inHand()?.querySelector('mark')?.textContent).toBe('Ze')
    expect(inHand()?.getAttribute('aria-label')).toBe('Zebra crossing, Rounded box')
  })

  it('says “Go to” in its foot while an item is in hand, counts both, and says the row in full under the list', () => {
    type('zeb')
    expect(foot()).toContain(GO_TO)
    expect(foot()).not.toContain('Run')
    expect(foot()).toMatch(/\d+ commands?, 1 on this drawing$/)
    expect(document.querySelector('.palette__about')?.textContent).toBe('Zebra crossing · Rounded box · Mid')
  })

  it('rings the shape of the row in hand on the stage, and no longer once a command is in hand or the list is closed', () => {
    type('ze')
    expect(ui().hoveredNodeId).toBe('z')
    key('ArrowDown')
    expect(inHand()?.hasAttribute('data-command')).toBe(true)
    expect(ui().hoveredNodeId).toBeNull()
    key('ArrowUp')
    expect(ui().hoveredNodeId).toBe('z')
    key('Escape')
    act(() => useUI.getState().openDialog(null))
    expect(ui().hoveredNodeId).toBeNull()
  })

  it('goes there on Enter within the key press: the list closes, the shape is highlighted alone, nothing is written or noted as used', () => {
    const before = { drawing: doc(), undo: useDoc.getState().past.length, used: recentCommandIds() }
    type('zeb')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(ui().selection).toEqual({ nodeIds: ['z'], edgeIds: [] })
    expect({ drawing: doc(), undo: useDoc.getState().past.length, used: recentCommandIds() }).toEqual(before)
  })

  it('goes there on a click, once the click is over', () => {
    vi.useFakeTimers()
    type('zeb')
    act(() => void document.querySelector<HTMLElement>('[data-item="z"]')?.click())
    expect(ui().dialog).toBeNull()
    expect(ui().selection.nodeIds).toEqual([])
    act(() => void vi.runAllTimers())
    expect(ui().selection.nodeIds).toEqual(['z'])
    vi.useRealTimers()
  })

  it('lists a shape on a hidden layer greyed, saying why: Enter does nothing and the foot says so', () => {
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    type('zebra')
    const row = document.querySelector<HTMLElement>('[data-item="z"]')!
    expect(row.getAttribute('aria-disabled')).toBe('true')
    expect(row.textContent).toContain('On a hidden layer')
    expect(row.getAttribute('aria-label')).toBe('Zebra crossing, Rounded box. On a hidden layer')
    expect(row.textContent).not.toContain(GO_TO)
    while (inHand()?.getAttribute('data-item') !== 'z') key('ArrowDown')
    expect(foot()).toContain('Not available right now')
    key('Enter')
    expect(ui().dialog).toBe('palette')
  })

  it('says that neither a command nor anything on the drawing matches', () => {
    type('qqqqzzzz')
    expect(document.querySelector('.palette__empty')?.textContent).toContain(nothingMatches('qqqqzzzz'))
  })
})

describe('a shape that only its explanation finds, in the list of commands', () => {
  beforeEach(() => act(() => useDoc.getState().explain(['z'], [], { id: 'about-z', blocks: [{ block: 'text', runs: [{ text: 'Holds the quokka ledger of every order' }] }] })))

  it('is listed under “On this drawing” with the run of words round the typed one, the typed letters marked, and said in full under the list', () => {
    type('quokka')
    expect(rows()).toEqual([`heading: ${ON_THIS_DRAWING}`, `item: Zebra crossing${EXPLANATION} “Holds the quokka ledger of every…”Rounded box · Mid${GO_TO}`])
    expect(inHand()?.querySelector('.find-row__explained mark')?.textContent).toBe('quokka')
    expect(document.querySelector('.palette__about')?.textContent).toBe(`Zebra crossing · ${EXPLANATION} “Holds the quokka ledger of every…” · Rounded box · Mid`)
  })

  it('is gone to on Enter: the shape is highlighted alone, nothing is written and no step can be undone', () => {
    const before = { drawing: doc(), undo: useDoc.getState().past.length }
    type('quokka')
    key('Enter')
    expect(ui().selection).toEqual({ nodeIds: ['z'], edgeIds: [] })
    expect({ drawing: doc(), undo: useDoc.getState().past.length }).toEqual(before)
  })
})
