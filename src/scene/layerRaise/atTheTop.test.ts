// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setStageElement } from '../interaction/stage'
import { atTheTop, goesToTheTop, TOP_BAND, TRAVEL_UP } from './atTheTop'

/*
 * The top of the stage for a drag of a layer's name, on the real stores: three layers, bottom to top Base, Mid
 * and Top. With no stage element the top edge of the stage is the top of the page.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
})

afterEach(() => setStageElement(null))

/** A name that was pressed 500 px down the page. */
const PRESSED = 500

describe('whether a dragged name is at the top of the stage', () => {
  it('is yes within the band under the top edge, and over that edge', () => {
    expect([TOP_BAND, 0, -30].map((y) => atTheTop(y, PRESSED))).toEqual([true, true, true])
  })

  it('is no one pixel under the band', () => {
    expect(atTheTop(TOP_BAND + 1, PRESSED)).toBe(false)
  })

  it('needs the pointer to have gone up far enough from the press: a name pressed near the top is not there', () => {
    expect([atTheTop(20, 20 + TRAVEL_UP), atTheTop(20, 20 + TRAVEL_UP - 1)]).toEqual([true, false])
  })

  it('reckons the band from the top edge of the stage, wherever the stage is on the page', () => {
    const stage = document.createElement('div')
    stage.getBoundingClientRect = () => ({ left: 0, top: 110, right: 800, bottom: 710, width: 800, height: 600, x: 0, y: 110, toJSON: () => ({}) })
    setStageElement(stage)
    expect([atTheTop(110 + TOP_BAND, PRESSED), atTheTop(110 + TOP_BAND + 1, PRESSED), atTheTop(60, PRESSED)]).toEqual([true, false, true])
  })

  it.each([
    ['while someone presents', { presenting: true }],
    ['with the interface hidden', { showUI: false }],
    ['while a picture of the stage is made', { exporting: true }],
  ])('is no %s: the list of the layers hidden here could not stand', (_when, state) => {
    expect(atTheTop(0, PRESSED)).toBe(true)
    useUI.setState(state)
    expect(atTheTop(0, PRESSED)).toBe(false)
  })
})

describe('the layers that go when a name is let go at the top', () => {
  const roof = () => useDoc.getState().addLayer({ relativeTo: 'top', where: 'above', name: 'Roof' })

  it('are the dragged layer and every layer above it, bottom to top', () => {
    expect(goesToTheTop(doc(), 'mid')).toEqual(['mid', 'top'])
  })

  it('are the top layer alone when it is the one dragged', () => {
    expect(goesToTheTop(doc(), 'top')).toEqual(['top'])
  })

  it('leave out a layer above with a closed eye and one that is hidden here already', () => {
    const above = roof()
    useDoc.getState().updateLayer('top', { visible: false })
    expect(goesToTheTop(doc(), 'mid')).toEqual(['mid', above])
    useUI.getState().setLayersAside([above])
    expect(goesToTheTop(doc(), 'mid')).toEqual(['mid'])
  })

  it('leave out a layer above the layer that alone is shown with those beneath, and one out of the focus', () => {
    const above = roof()
    useUI.getState().setLayerCut('top')
    expect(goesToTheTop(doc(), 'mid')).toEqual(['mid', 'top'])
    useUI.getState().setLayerCut(null)
    useUI.getState().setFocusLayers(['mid', above])
    expect(goesToTheTop(doc(), 'mid')).toEqual(['mid', above])
  })
})
