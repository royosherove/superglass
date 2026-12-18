// @vitest-environment jsdom
import { act, createElement, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { StatesCard } from './StatesCard'
import { drawing, handed, HOSTILE, idOf, oneLineOnly } from './testkit'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
/** How many times the card was drawn into the page. */
let draws = 0

const show = (doc: ArchDocument) => act(() => useDoc.setState({ doc }))
const card = () => host.querySelector<HTMLElement>('[data-testid="states-card"]')
const items = () => [...host.querySelectorAll('[role="listitem"]')]
const rows = () => items().map((row) => row.getAttribute('aria-label') ?? row.textContent)

beforeEach(() => {
  useDoc.setState({ doc: createDocument() })
  useUI.setState({ shownNodeIds: null })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  draws = 0
  act(() => root.render(createElement(Profiler, { id: 'states', onRender: () => void (draws += 1) }, createElement(StatesCard))))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ shownNodeIds: null })
})

describe('the card States of the stage', () => {
  it('is not in the page for a drawing in which no shape has a state', () => {
    expect(host.innerHTML).toBe('')
    show(drawing([undefined, undefined, undefined]))
    expect(host.innerHTML).toBe('')
  })

  it('comes with the first state and goes with the last', () => {
    const doc = drawing([undefined, 'planned'])
    show(doc)
    expect(rows()).toEqual(['planned, 1 shape'])
    show(applyOps(doc, [{ op: 'updateShape', shape: 'Shape 2', state: null }]).doc)
    expect(card()).toBeNull()
  })

  it('is a list named States with a row for each state, which a screen reader hears as the word and how many shapes', () => {
    show(drawing([...Array.from({ length: 12 }, () => 'planned'), 'built', 'in review']))
    const list = host.querySelector('[role="list"]')!
    expect(document.getElementById(list.getAttribute('aria-labelledby')!)?.textContent).toBe('States')
    expect(rows()).toEqual(['planned, 12 shapes', 'built, 1 shape', 'in review, 1 shape'])
    expect([...host.querySelectorAll('.states-card__row')].map((row) => [row.querySelector('.states-card__word')?.textContent, row.querySelector('.states-card__count')?.textContent])).toEqual([
      ['planned', '12'],
      ['built', '1'],
      ['in review', '1'],
    ])
  })

  it('draws on each row the mark of its state, a light plate and the form in ink, which no screen reader says', () => {
    show(drawing(['planned', 'built', 'tested', 'open', 'closed', 'spike']))
    const marks = [...host.querySelectorAll('svg')]
    expect(marks.map((mark) => mark.getAttribute('data-form'))).toEqual(['planned', 'built', 'tested', 'open', 'closed', 'other'])
    for (const mark of marks) {
      expect(mark.getAttribute('aria-hidden')).toBe('true')
      expect(mark.querySelector('circle')?.getAttribute('fill')).toBe(INK_LIGHT)
      expect(mark.querySelector('path')?.getAttribute('fill')).toBe(INK_DARK)
      expect(mark.querySelector('path')?.getAttribute('d')).toMatch(/^M.*Z$/)
    }
    // Each form is its own outline.
    expect(new Set(marks.map((mark) => mark.querySelector('path')?.getAttribute('d'))).size).toBe(6)
  })

  it('shows eight rows and one more that says how many states have none', () => {
    show(drawing(Array.from({ length: 11 }, (_, at) => `state ${String.fromCharCode(97 + at)}`)))
    expect(rows()).toHaveLength(9)
    expect(rows().at(-1)).toBe('and 3 more')
  })

  it('counts the shapes that the stage draws: not those of a hidden layer, nor those that "show only" took off', () => {
    const doc = drawing(['planned', 'built', 'planned'])
    show(doc)
    act(() => useUI.setState({ shownNodeIds: [idOf(doc, 'Shape 1')] }))
    expect(rows()).toEqual(['planned, 1 shape'])
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(rows()).toEqual(['planned, 2 shapes', 'built, 1 shape'])
    show({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) })
    expect(card()).toBeNull()
  })

  it('has nothing to press, to type in or to come to with Tab', () => {
    show(drawing(['planned', 'built']))
    expect(card()?.querySelectorAll('button, a, input, select, textarea, [tabindex], [role="button"], [contenteditable]')).toHaveLength(0)
  })

  it('says that it floats on the stage, so that what keeps off the cards of the stage keeps off it', () => {
    show(drawing(['planned']))
    expect(card()?.hasAttribute('data-stage-bar')).toBe(true)
  })

  it('is not drawn again while a shape is moved or renamed: what it says did not change', () => {
    const doc = drawing(['planned', 'built'])
    show(doc)
    const drawn = draws
    show(applyOps(doc, [{ op: 'updateShape', shape: 'Shape 1', position: { x: 400, z: 240 }, label: 'Moved' }]).doc)
    expect(draws).toBe(drawn)
    // A state more is drawn.
    show(applyOps(doc, [{ op: 'updateShape', shape: 'Shape 1', state: 'tested' }]).doc)
    expect(draws).toBe(drawn + 1)
    expect(rows()).toEqual(['built, 1 shape', 'tested, 1 shape'])
  })

  it('shows a word of a stranger as one line', () => {
    show(handed(drawing(['a']), [HOSTILE]))
    const word = host.querySelector('.states-card__word')?.textContent ?? ''
    expect(word).not.toBe('')
    expect(oneLineOnly(word), JSON.stringify(word)).toBe(true)
  })
})
