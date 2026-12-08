// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ExplanationBlock } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { ExplainSection } from './ExplainSection'

/*
 * The side panel's section "Explanation" in a DOM without layout: how little it shows at rest (the fields a
 * factory is built with stand under it), and what "Show all" brings. Its heights are measured in the running app.
 */

const text = (words: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words }] }]

function drawing(): ArchDocument {
  const doc = createDocument()
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ layerId: doc.layers[0].id, id })
  return doc
}

let root: Root
let host: HTMLElement
const section = () => host.querySelector<HTMLElement>('[data-testid="explain-section"]')!
const button = (words: string) => [...section().querySelectorAll('button')].find((one) => one.textContent?.trim() === words)
const words = () => section().querySelector<HTMLElement>('.explain-section__words')
/** Draws the section for these shapes, as the side panel does for the selection. */
function show(...ids: string[]): void {
  const { nodes } = useDoc.getState().doc
  act(() => root.render(<ExplainSection nodes={ids.map((id) => nodes[id])} edges={[]} />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom has no layout: the list of a select brings its row into view when it opens.
  Element.prototype.scrollIntoView = () => {}
  useDoc.getState().setDocument(drawing())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the section "Explanation" of the side panel', () => {
  it('with no explanation is one row: the button, and where the words will show in its tooltip', () => {
    show('a')
    expect(section().textContent).toBe('Add an explanation…')
    vi.useFakeTimers()
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void button('Add an explanation…')!.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(600))
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Words of your own. They show when the pointer rests on this shape.')
  })

  it('offers the drawing’s explanations in that row, each with how many items show it', () => {
    useDoc.getState().explain(['a', 'b'], [], { id: 'x_1', blocks: text('Writes the change.') })
    show('c')
    const picker = section().querySelector('[role="combobox"]')!
    expect(picker.getAttribute('aria-label')).toBe('Use an existing explanation')
    expect(section().textContent).toBe('Add an explanation…Use an existing explanation')
    act(() => void (picker as HTMLElement).click())
    expect([...document.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual(['Writes the change. (shown by 2)'])
  })

  it('with one shows three lines of it at rest; "Show all" gives the whole, who shows it and what is alike', () => {
    useDoc.getState().explain(['a', 'b'], [], { id: 'x_1', blocks: text('Writes the change.') })
    show('a')
    expect(section().textContent).toBe('Edit the explanation…Show allWrites the change.')
    expect(words()?.dataset.whole).toBe('false')
    expect(button('Show all')?.getAttribute('aria-expanded')).toBe('false')
    act(() => button('Show all')!.click())
    expect(words()?.dataset.whole).toBe('true')
    expect(button('Show less')?.getAttribute('aria-expanded')).toBe('true')
    expect(section().textContent).toContain('Shown by 2 items')
    expect(section().textContent).toContain('Also use it for')
    act(() => button('Show less')!.click())
    expect(section().textContent).toBe('Edit the explanation…Show allWrites the change.')
  })

  it('goes back to three lines for another explanation', () => {
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: text('Writes the change.') })
    useDoc.getState().explain(['b'], [], { id: 'x_2', blocks: text('Reads it.') })
    show('a')
    act(() => button('Show all')!.click())
    show('b')
    expect(section().textContent).toBe('Edit the explanation…Show allReads it.')
  })
})
