// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDecision } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import type { ArchDocument, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../Inspector'
import { forgetFolds } from '../inspector/folds'
import { useDecisionsAsked } from './store'

/**
 * The fold "Decisions" of the Design tab, in the real panel on the real stores: where it stands, what its head
 * counts, which records it names, and its two ways on.
 */

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const select = (selection: Partial<Selection>) => act(() => useUI.getState().select(selection))
const titles = () => [...host.querySelectorAll<HTMLElement>('.k-section:not(.insp-off) .k-section__title')].map((el) => el.textContent)
const fold = () => host.querySelector<HTMLElement>('[data-decisions="fold"]')!
const toggle = () => fold().closest('.k-section')!.querySelector<HTMLElement>('.k-section__toggle')!
const rows = () => [...fold().querySelectorAll('.decisions-fold__row')].map((el) => el.textContent)
const button = (name: string) => [...fold().querySelectorAll('button')].find((el) => el.textContent === name)!
/** Six decisions: D1 and D2 about the shape a, D3 about the connector ab, the rest about the whole drawing. */
function decide(): void {
  act(() =>
    useDoc.getState().apply((d) => {
      const doc = d as ArchDocument
      addDecision(doc, 'k1', fields('One gateway', { about: [about(doc, { node: 'a' })] }))
      addDecision(doc, 'k2', fields('Keys rotate monthly', { state: 'proposed', about: [about(doc, { node: 'a' })] }))
      addDecision(doc, 'k3', fields('Calls are logged', { about: [about(doc, { edge: 'ab' })] }))
      for (const n of [4, 5, 6]) addDecision(doc, `k${n}`, fields(`Whole drawing ${n}`))
    }),
  )
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  forgetFolds()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: useDoc.getState().doc.layers[0].id, editing: null, dialog: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Inspector />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('the fold "Decisions" of the Design tab', () => {
  it('stands under "In a run" and above the look and the shape’s own sections where what is selected has no decision', () => {
    select({ nodeIds: ['a'] })
    expect(titles()).toEqual(['Explanation', 'In a run', 'Decisions (0)', 'Look', 'Diagram inside', 'Position and size', 'Layer'])
    select({ nodeIds: [], edgeIds: [] })
    expect(titles().slice(0, 2)).toEqual(['Decisions (0)', 'Look of the diagram'])
    decide()
    select({ nodeIds: ['c'] })
    expect(titles().slice(0, 3)).toEqual(['Explanation', 'In a run', 'Decisions (0)'])
  })

  it('stands ABOVE "In a run" while the selected shape or connector has a decision', () => {
    decide()
    select({ nodeIds: ['a'] })
    expect(titles()).toEqual(['Explanation', 'Decisions (2)', 'In a run', 'Look', 'Diagram inside', 'Position and size', 'Layer'])
    select({ nodeIds: [], edgeIds: ['ab'] })
    expect(titles().indexOf('In a run')).toBeGreaterThan(0)
    expect(titles().indexOf('Decisions (1)')).toBe(titles().indexOf('In a run') - 1)
  })

  it('is closed at first', () => {
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it('is one fold that moves: opened under "In a run", it is open above it', () => {
    decide()
    select({ nodeIds: ['c'] })
    act(() => toggle().click())
    select({ nodeIds: ['a'] })
    expect(titles().indexOf('Decisions (2)')).toBeLessThan(titles().indexOf('In a run'))
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
  })

  it('with a selection its head counts and its rows name the decisions about it', () => {
    decide()
    select({ nodeIds: ['a'] })
    expect(titles()).toContain('Decisions (2)')
    expect(rows()).toEqual(['D1Decided: One gateway', 'D2Proposed: Keys rotate monthly'])
    select({ nodeIds: ['b'], edgeIds: ['ab'] })
    expect(rows()).toEqual(['D3Decided: Calls are logged'])
    select({ nodeIds: ['c'] })
    expect(titles()).toContain('Decisions (0)')
  })

  it('with nothing selected it counts every decision, names the first five and offers all of them', () => {
    decide()
    expect(titles()).toContain('Decisions (6)')
    expect(rows()).toHaveLength(5)
    act(() => button('All decisions…').click())
    expect(useUI.getState().dialog).toBe('decisions')
    expect(useDecisionsAsked.getState().asked).toEqual({})
  })

  it('a row opens the list at its record, and "Add a decision…" a new one about what is selected', () => {
    decide()
    select({ nodeIds: ['a'] })
    act(() => fold().querySelectorAll<HTMLElement>('.decisions-fold__row')[1].click())
    expect(useDecisionsAsked.getState().asked).toEqual({ record: 'k2' })
    act(() => button('Add a decision…').click())
    expect(useDecisionsAsked.getState().asked).toEqual({ record: 'new', about: [{ node: 'a', name: 'Gateway' }] })
  })

  it('in Basic it is there only where the drawing has a decision', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(titles().some((title) => title?.startsWith('Decisions'))).toBe(false)
    decide()
    expect(titles()).toContain('Decisions (6)')
  })
})
