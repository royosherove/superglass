// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { StatusBar } from '../StatusBar'

/*
 * While a layer is raised in the 3D view the status bar of the classic UI says so in one fact, and says nothing
 * of it once every layer is down. Three layers, bottom to top Base, Mid and Top; the room is laid as the commands
 * lay it, through the document store.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const fact = () => page.host.querySelector('.chrome-status__raised')?.textContent ?? null
const raise = (layer: string, room: number) => act(() => useDoc.getState().setLayerGap(layer, room))
const spread = (to: number) => act(() => useDoc.getState().updateSettings({ layerSpacing: to }))

beforeEach(() => {
  resetApp()
  useUI.getState().setViewMode('3d')
  page = placeInPage()
  act(() => page.root.render(<StatusBar />))
})

afterEach(() => takeOutOfPage(page))

describe('the fact of the status bar while a layer is raised', () => {
  it('is not there while every layer is down', () => {
    expect(fact()).toBeNull()
  })

  it('names the one raised layer with the room under it, counts them where more are raised, and goes when the last is down', () => {
    raise('mid', 240)
    expect(fact()).toBe('Mid raised 240')
    raise('top', 80)
    expect(fact()).toBe('2 layers raised')
    raise('mid', 0)
    expect(fact()).toBe('Top raised 80')
    act(() => useDoc.getState().lowerAllLayers())
    expect(fact()).toBeNull()
  })

  it('stays in the flat view, where the raise is laid and not seen', () => {
    raise('mid', 240)
    act(() => useUI.getState().setViewMode('2d'))
    expect(fact()).toBe('Mid raised 240')
  })

  it('is not there while the layers lie together, where no raise shows, and is back with the same room once they are spread apart', () => {
    raise('mid', 240)
    spread(0)
    expect(fact()).toBeNull()
    spread(40)
    expect(fact()).toBe('Mid raised 240')
  })

  it('does not count a layer that only rides on a raised one', () => {
    raise('mid', 240)
    expect(fact()).toBe('Mid raised 240')
    expect(page.host.querySelectorAll('.chrome-status__raised')).toHaveLength(1)
  })
})
