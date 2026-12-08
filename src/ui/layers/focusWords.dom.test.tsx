// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CLICK_FOCUSES, FOCUS_ON_THESE, FOCUS_ON_TICKED } from './focusWords'
import { LayerList } from './LayerList'
import { setTick, tickNone } from './ticks'

/**
 * One word for one deed in the Layers pane: hiding the other layers is "focus", for one
 * layer and for the ticked ones alike. The real list of the pane, with its bar of the ticked layers, in a DOM
 * without layout: what the eye of a row and the bar's first button are called.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  useDoc.getState().setDocument(doc)
  useUI.setState({ activeLayerId: 'top' })
  tickNone()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<LayerList />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  tickNone()
})

describe('the words of focusing on layers', () => {
  it('are these to the letter: the ticked layers’ command, the bar’s button and what the eye’s click with the key held does', () => {
    expect([FOCUS_ON_TICKED, FOCUS_ON_THESE, CLICK_FOCUSES]).toEqual(['Focus on the ticked layers', 'Focus on these', 'click to focus on this one'])
  })

  it('the eye of a row says that a click with Alt (Option on a Mac) held focuses on its layer', () => {
    const eye = host.querySelector('[data-layer-row="mid"] .layers__eye')
    expect(eye?.getAttribute('aria-label')).toMatch(new RegExp(`^Hide layer\\. (Alt|Option)-${CLICK_FOCUSES}$`))
  })

  it('the bar of the ticked layers names its first button by the same deed', () => {
    act(() => {
      setTick('mid', true)
      setTick('top', true)
    })
    expect(host.querySelector('[data-layers="layer.showOnlyTicked"]')?.textContent).toBe(FOCUS_ON_THESE)
  })
})
