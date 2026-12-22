// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { LayersHiddenList } from '../layersHidden/LayersHiddenList'
import RecordCorner from '../record/RecordCorner'
import { toggleSidePanel } from '../sidePanel/away'

/*
 * The corner of Record and the list "Layers hidden here" drawn together, with the real stores, in a page
 * without layout: each is given a height here, and the rows hold where each then stands under the stage's top.
 * That no pixel is shared is held against the running app (e2e/record-basic.spec.ts).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** How tall each thing is drawn, by its class, in px. */
const TALL: Record<string, number> = { 'record-corner': 36, 'layers-hidden': 90 }
/** The stage's own corner, and the room between two things of the column, in px. */
const CORNER = 12
const BETWEEN = 8
const UNDER_RECORD = TALL['record-corner'] + BETWEEN

let page: ReturnType<typeof placeInPage>
const top = (thing: string) => page.host.querySelector<HTMLElement>(`.${thing}`)?.style.top
const tops = () => ({ record: top('record-corner'), list: top('layers-hidden') })
const hide = (...ids: string[]) => act(() => useUI.getState().setLayersAside(ids))

beforeEach(() => {
  resetApp()
  useUI.setState({ asideLayerIds: [], showUI: true, presenting: false, exporting: false, viewMode: '2d', record: true })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const height = TALL[this.classList[0]] ?? 0
    return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: height, width: 0, height, toJSON: () => ({}) }
  })
  page = placeInPage()
  act(() =>
    page.root.render(
      <>
        <RecordCorner />
        <LayersHiddenList />
      </>,
    ),
  )
})

afterEach(() => {
  takeOutOfPage(page)
  vi.restoreAllMocks()
  useUI.setState({ asideLayerIds: [], showUI: true, presenting: false, exporting: false, viewMode: '2d', record: false })
})

describe('the corner of Record and the list of hidden layers at the top right of the stage', () => {
  it('in the flat view the corner has the stage’s corner and the list stands under it', () => {
    hide('mid')
    expect(tops()).toEqual({ record: '', list: `${CORNER + UNDER_RECORD}px` })
  })

  it('in the 3D view the corner stands under the room of the view cube and the list under the corner', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    hide('mid', 'top')
    expect(tops()).toEqual({ record: `${CUBE_CORNER.height}px`, list: `${CUBE_CORNER.height + UNDER_RECORD}px` })
  })

  it('with the side panel away in the flat view both stand under the room of the button that shows it', () => {
    act(() => toggleSidePanel())
    hide('mid')
    expect(tops()).toEqual({ record: `${CUBE_CORNER.height}px`, list: `${CUBE_CORNER.height + UNDER_RECORD}px` })
    act(() => toggleSidePanel())
  })

  it('the button of Record keeps its place when a layer is hidden and when it is brought back', () => {
    for (const viewMode of ['2d', '3d'] as const) {
      act(() => useUI.setState({ viewMode }))
      const before = top('record-corner')
      hide('mid')
      expect(top('record-corner'), viewMode).toBe(before)
      hide()
      expect(top('record-corner'), viewMode).toBe(before)
    }
  })

  it('keeps the room of the cube while its own replay takes the cube out of the picture', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    act(() => useUI.setState({ exporting: true }))
    expect(top('record-corner')).toBe(`${CUBE_CORNER.height}px`)
  })

  it('the list comes back to the stage’s corner when the corner of Record is away', () => {
    hide('mid')
    act(() => useUI.setState({ presenting: true }))
    act(() => useUI.setState({ presenting: false, showUI: false }))
    act(() => useUI.setState({ showUI: true, record: true }))
    expect(tops().list).toBe(`${CORNER + UNDER_RECORD}px`)
  })
})
