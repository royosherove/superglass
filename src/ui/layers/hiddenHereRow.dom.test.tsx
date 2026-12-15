// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HIDE_LAYER_HERE_HINT } from '../../commands/defs/layerHide'
import { createDocument, createLayer } from '../../model/defaults'
import { setLayersAside } from '../../scene/layerDive'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LayerList } from './LayerList'
import { HIDDEN_HERE_LABEL, WAITING_LABEL } from './layerMath'

/**
 * The row of a layer that is hidden in this window, in the real list of the Layers panel, in a DOM without
 * layout: the one mark after its name, what a listener hears, and that its eye stays the eye of the drawing.
 */

let host: HTMLDivElement
let root: Root

const row = (id: string) => host.querySelector<HTMLElement>(`[data-layer-row="${id}"]`)!
/** The marks after the name of a row: "hidden here", "zoom in", "not showing". */
const marks = (id: string) => [...row(id).querySelectorAll('.layers__dive')].map((mark) => mark.textContent)
const eye = (id: string) => row(id).querySelector<HTMLButtonElement>('.layers__eye')!

/** Hides layers in this window, as the store and the stage both hear of it; the zoom moves, so that the list asks the stage again. */
function hideHere(ids: string[]): void {
  act(() => {
    setLayersAside(useDoc.getState().doc, ids)
    useUI.getState().setLayersAside(ids)
    useUI.setState((s) => ({ zoomPercent: s.zoomPercent + 1 }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  useDoc.getState().setDocument(doc)
  useUI.setState({ activeLayerId: 'top', layerCutId: null, layerCutHeldId: null, soloRestore: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<LayerList />))
})

afterEach(() => {
  vi.useRealTimers()
  hideHere([])
  act(() => root.unmount())
  host.remove()
})

describe('the row of a layer that is hidden in this window', () => {
  it('says so in one mark after its name and in what a listener hears, and no other row does', () => {
    hideHere(['mid'])
    expect(marks('mid')).toEqual([HIDDEN_HERE_LABEL])
    expect(row('mid').getAttribute('aria-label')).toBe(`Mid, no shapes, ${HIDDEN_HERE_LABEL}`)
    expect([marks('base'), marks('top')]).toEqual([[], []])
    expect(['base', 'mid', 'top'].map((id) => row(id).getAttribute('data-hidden-here'))).toEqual([null, 'true', null])
    expect(row('top').getAttribute('aria-label')).toBe('Top, no shapes')
  })

  it('never says that a zoom brings the layer back', () => {
    hideHere(['mid'])
    expect(marks('mid')).not.toContain(WAITING_LABEL)
    expect(row('mid').getAttribute('data-dive')).toBeNull()
  })

  it('says in its tip that the layer is hidden in this window only, in the words of the command that hides it', () => {
    hideHere(['mid'])
    vi.useFakeTimers()
    const mark = row('mid').querySelector<HTMLElement>('.layers__dive')!
    act(() => void mark.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.runOnlyPendingTimers())
    expect([...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)).toEqual([HIDE_LAYER_HERE_HINT])
  })

  it('says it where the layer is above the pinned layer too, until the layer is back', () => {
    useUI.setState({ layerCutId: 'base' })
    hideHere(['mid'])
    expect([marks('mid'), marks('top')]).toEqual([[HIDDEN_HERE_LABEL], ['not showing']])
    hideHere([])
    expect(marks('mid')).toEqual(['not showing'])
  })

  it('is the row of a closed eye where the drawing hides the layer, hidden in this window or not', () => {
    hideHere(['mid'])
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    expect(marks('mid')).toEqual([])
    expect(row('mid').classList.contains('is-hidden')).toBe(true)
    expect(row('mid').getAttribute('aria-label')).toBe('Mid, no shapes, hidden')
  })

  it('keeps its eye as the eye of the drawing: a press closes it in one step of Undo and brings nothing back', () => {
    hideHere(['mid'])
    expect(eye('mid').getAttribute('aria-label')).toMatch(/^Hide layer\./)
    act(() => eye('mid').click())
    expect(useDoc.getState().doc.layers.find((layer) => layer.id === 'mid')!.visible).toBe(false)
    expect(useUI.getState().asideLayerIds).toEqual(['mid'])
    act(() => useDoc.getState().undo())
    expect(marks('mid')).toEqual([HIDDEN_HERE_LABEL])
  })

  it('is the row of every day once the layer is back', () => {
    hideHere(['mid'])
    hideHere([])
    expect(marks('mid')).toEqual([])
    expect(row('mid').getAttribute('aria-label')).toBe('Mid, no shapes')
    expect(row('mid').classList.contains('is-waiting')).toBe(false)
  })
})
