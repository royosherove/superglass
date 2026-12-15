// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import { setLayersAside } from '../../scene/layerDive'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useExportContext } from './hooks'

/**
 * What the Export dialog knows of the layers that are hidden in this window, as its own hook gathers it: how
 * many a file leaves out, and that none of them is counted among the layers that a zoom brings back.
 */

let host: HTMLDivElement
let root: Root

function Knows() {
  const context = useExportContext()
  return <output data-hidden-here={context.hiddenHere} data-out-of-sight={context.outOfSight} />
}
const knows = (what: 'hidden-here' | 'out-of-sight') => Number(host.querySelector('output')!.getAttribute(`data-${what}`))

/** Hides layers in this window, as the store and the stage both hear of it. */
function hideHere(ids: string[]): void {
  act(() => {
    setLayersAside(useDoc.getState().doc, ids)
    useUI.getState().setLayersAside(ids)
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: '3d', reveal: true, ghostLayerIds: [], layerCutId: null, layerCutHeldId: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Knows />))
})

afterEach(() => {
  hideHere([])
  act(() => root.unmount())
  host.remove()
  useUI.setState({ reveal: false, ghostLayerIds: [] })
})

describe('what Export knows of the layers that are hidden in this window', () => {
  it('counts none while none is hidden', () => {
    expect(knows('hidden-here')).toBe(0)
  })

  it('counts those whose eye is open: a layer with a closed eye is left out by the drawing itself', () => {
    hideHere(['mid', 'top'])
    expect(knows('hidden-here')).toBe(2)
    act(() => useDoc.getState().updateLayer('top', { visible: false }))
    expect(knows('hidden-here')).toBe(1)
    hideHere([])
    expect(knows('hidden-here')).toBe(0)
  })

  it('does not count such a layer among the layers that are out of sight until the view zooms in: no zoom brings it back', () => {
    hideHere(['mid'])
    // The stage lists the layer among those it does not show, as it lists a layer that waits for the zoom.
    act(() => useUI.setState({ ghostLayerIds: ['mid'] }))
    expect([knows('hidden-here'), knows('out-of-sight')]).toEqual([1, 0])
  })
})
