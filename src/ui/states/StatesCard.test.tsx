// @vitest-environment jsdom
import { act, createElement, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import type { ArchDocument, Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat } from '../../factory/engine/types'
import { looksAt, NOTHING_WORN } from '../../factory/story/looksAt'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { StatesCard } from './StatesCard'
import { drawing, handed, HOSTILE, idOf, oneLineOnly } from './testkit'
import { showingOnlySaid } from './words'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
/** How many times the card was drawn into the page. */
let draws = 0

const show = (doc: ArchDocument) => act(() => useDoc.setState({ doc }))
const card = () => host.querySelector<HTMLElement>('[data-testid="states-card"]')
const items = () => [...host.querySelectorAll('[role="listitem"]')]
/** What a screen reader hears of each line: a row by the label of its button, the last line by its text. */
const rows = () => items().map((row) => row.querySelector('button')?.getAttribute('aria-label') ?? row.textContent)
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('.states-card__row button')]
const pressed = () => buttons().map((button) => button.getAttribute('aria-pressed'))
const press = (at: number) => act(() => buttons()[at].click())

beforeEach(() => {
  useDoc.setState({ doc: createDocument() })
  useUI.setState({ shownNodeIds: null, shownBy: null, phaseHolds: null, toasts: [] })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  draws = 0
  act(() => root.render(createElement(Profiler, { id: 'states', onRender: () => void (draws += 1) }, createElement(StatesCard))))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  wearOnStage(NOTHING_WORN)
  useUI.setState({ shownNodeIds: null, shownBy: null, phaseHolds: null, toasts: [] })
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

  it('each row is a button that Tab comes to and that Enter and Space press; nothing else of the card is pressed or typed in', () => {
    show(drawing(Array.from({ length: 11 }, (_, at) => `state ${String.fromCharCode(97 + at)}`)))
    expect(buttons()).toHaveLength(8)
    for (const button of buttons()) {
      expect(button.tagName).toBe('BUTTON')
      expect(button.type).toBe('button')
      expect(button.disabled).toBe(false)
      expect(button.closest('[role="listitem"]')).not.toBeNull()
    }
    expect(card()?.querySelectorAll('button')).toHaveLength(8)
    expect(card()?.querySelectorAll('a, input, select, textarea, [tabindex], [role="button"], [contenteditable]')).toHaveLength(0)
    expect(pressed()).toEqual(Array.from({ length: 8 }, () => 'false'))
  })

  it('a press on a row shows only the shapes of its state and the row says that it is pressed; every row stays to be pressed', () => {
    const doc = drawing(['planned', 'built', 'planned'])
    show(doc)
    press(0)
    expect(useUI.getState().shownNodeIds).toEqual([idOf(doc, 'Shape 1'), idOf(doc, 'Shape 3')])
    expect(pressed()).toEqual(['true', 'false'])
    expect(rows()).toEqual(['planned, 2 shapes', 'built, 1 shape'])
    // Another row: that state then.
    press(1)
    expect(useUI.getState().shownNodeIds).toEqual([idOf(doc, 'Shape 2')])
    expect(pressed()).toEqual(['false', 'true'])
    expect(rows()).toEqual(['planned, 2 shapes', 'built, 1 shape'])
    // The same row again: everything.
    press(1)
    expect(useUI.getState().shownNodeIds).toBeNull()
    expect(pressed()).toEqual(['false', 'false'])
  })

  it('a row is on for whoever shows exactly the shapes of its state alone, and off when everything shows again', () => {
    const doc = drawing(['planned', 'built', 'planned'])
    show(doc)
    act(() => useUI.getState().showOnly([idOf(doc, 'Shape 3'), idOf(doc, 'Shape 1')]))
    expect(pressed()).toEqual(['true', 'false'])
    act(() => useUI.getState().showOnly(null))
    expect(pressed()).toEqual(['false', 'false'])
  })

  it('a part that a story shows is no press: the card counts what the stage draws, with no row on', () => {
    const doc = drawing(['planned', 'built', 'planned'])
    show(doc)
    act(() => useUI.getState().showOnly([idOf(doc, 'Shape 1'), idOf(doc, 'Shape 3')], 'story'))
    expect(rows()).toEqual(['planned, 2 shapes'])
    expect(pressed()).toEqual(['false'])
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

  it('counts the states that the stage wears while a story is told: drawn again when a step turns a state that it counts, and not when a beat turns none', () => {
    const doc = drawing(['planned', 'built', undefined])
    const [first, third] = [idOf(doc, 'Shape 1'), idOf(doc, 'Shape 3')]
    show(doc)
    const drawn = draws
    act(() => wearOnStage(new Map([[first, { state: 'built' }], [third, { state: 'closed' }]])))
    expect(rows()).toEqual(['built, 2 shapes', 'closed, 1 shape'])
    expect(draws).toBe(drawn + 1)
    // The next beat says the same in objects of its own, and the one after turns a name alone.
    act(() => wearOnStage(new Map([[first, { state: 'built' }], [third, { state: 'closed' }]])))
    act(() => wearOnStage(new Map([[first, { state: 'built', label: 'Renamed' }], [third, { state: 'closed' }]])))
    expect(draws).toBe(drawn + 1)
    // A press shows the shape that wears the state now, and the row is on.
    press(1)
    expect(useUI.getState().shownNodeIds).toEqual([third])
    expect(pressed()).toEqual(['false', 'true'])
    expect(useUI.getState().toasts.at(-1)?.message).toBe(showingOnlySaid('closed', { shown: 1, total: 3 }))
    press(1)
    expect(useUI.getState().shownNodeIds).toBeNull()
    // The step that puts the shapes back: the card says the drawing again.
    act(() => wearOnStage(NOTHING_WORN))
    expect(rows()).toEqual(['planned, 1 shape', 'built, 1 shape'])
    expect(useDoc.getState().doc).toBe(doc)
  })

  it('counts the state that the looks of a step give while that step and the steps after it show, and the drawing again from the step that puts the shapes back', () => {
    const doc = drawing(['planned', 'built', undefined])
    const [first, third] = [idOf(doc, 'Shape 1'), idOf(doc, 'Shape 3')]
    const step = (id: string, ...looks: StepLook[]): ScenarioStep => ({ id, hops: [], say: id, looks })
    const told = { id: 's1', name: 'Told', steps: [step('st1', { node: third, state: 'closed' }), step('st2', { node: first, state: 'built' }), step('st3', { node: first, asDrawn: true }, { node: third, asDrawn: true })] } as Scenario
    const beats = told.steps.map((one, index) => ({ index, step: one.id, steps: [one.id] }) as unknown as Beat)
    const shows = (beat: number) => act(() => wearOnStage(looksAt(told, beats, beat, null)))
    show(doc)
    shows(0)
    expect(rows()).toEqual(['planned, 1 shape', 'built, 1 shape', 'closed, 1 shape'])
    shows(1)
    expect(rows()).toEqual(['built, 2 shapes', 'closed, 1 shape'])
    shows(2)
    expect(rows()).toEqual(['planned, 1 shape', 'built, 1 shape'])
    expect(useDoc.getState().doc).toBe(doc)
  })

  it('shows a word of a stranger as one line', () => {
    show(handed(drawing(['a']), [HOSTILE]))
    const word = host.querySelector('.states-card__word')?.textContent ?? ''
    expect(word).not.toBe('')
    expect(oneLineOnly(word), JSON.stringify(word)).toBe(true)
  })
})
