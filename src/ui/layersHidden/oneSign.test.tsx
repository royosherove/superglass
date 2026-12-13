// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asideLabel } from '../chrome/statusText'
import { StatusBar } from '../StatusBar'

/*
 * While the list "Layers hidden here" stands it is the one sign of that state: the corner of the status bar of
 * the advanced UI does not count those layers beside it. (The chip of the simple UI is held with the chips.)
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const corner = () => page.host.querySelector('.chrome-status__aside')?.textContent ?? null

beforeEach(() => {
  resetApp()
  useUI.setState({ asideLayerIds: [], showUI: true, presenting: false, exporting: false })
  page = placeInPage()
  act(() => page.root.render(<StatusBar />))
})

afterEach(() => {
  takeOutOfPage(page)
  useUI.setState({ asideLayerIds: [], exporting: false })
})

describe('the corner of the status bar and the list “Layers hidden here”', () => {
  it('says nothing of layers while none is hidden here', () => {
    expect(corner()).toBeNull()
  })

  it('leaves the layers hidden here to the list for as long as the list stands', () => {
    act(() => useUI.getState().setLayersAside(['mid', 'top']))
    expect(corner()).toBeNull()
  })

  it('counts them in its own words where the list does not stand: a layer of the set while a picture of the stage is made', () => {
    act(() => useUI.getState().setLayersAside(['mid', 'top']))
    act(() => useUI.setState({ exporting: true }))
    expect(corner()).toBe(asideLabel(2))
  })
})
