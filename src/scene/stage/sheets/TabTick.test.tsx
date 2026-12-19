// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { EYE_ATTRIBUTE, openTagMenu } from '../../../ui/layers/tagMenu'
import { isTicked, setTick, tickNone } from '../../../ui/layers/ticks'
import { setMenuByKey } from '../../overlay/menuByKey'
import { EYE_HOST_ATTRIBUTE } from './eyeHost'
import { TabEye } from './TabEye'
import { TabTick, TICK_ATTRIBUTE } from './TabTick'

/**
 * The tick beside the name of a ticked layer on the stage: when it is there, what it says, what a click does,
 * where it stands beside the eye and what it answers when it is asked for a menu. The real button on a page with
 * a stage; where it stands over the canvas is the scene's (`Html`), which is given here only the part of the
 * page it is told to stand in and the place it is told to stand at.
 */

const scene = vi.hoisted(() => ({ canvas: document.createElement('canvas') }))

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement } }) => unknown) => pick({ gl: { domElement: scene.canvas } }),
}))

vi.mock('@react-three/drei', async () => {
  const { createPortal } = await import('react-dom')
  return {
    Html: ({ children, portal, style }: { children: ReactNode; portal: { current: HTMLElement }; style: { transform: string } }) => createPortal(<div data-stands={style.transform}>{children}</div>, portal.current),
  }
})

let root: Root
let lower = ''
let upper = ''

const tick = () => document.querySelector<HTMLButtonElement>(`[${TICK_ATTRIBUTE}]`)
/** How far past the end of the plate a button of the tab stands, in px, as the scene was told. */
const past = (button: Element | null) => Number(/\+ (\d+)px/.exec(button?.closest<HTMLElement>('[data-stands]')?.dataset.stands ?? '')?.[1])
const show = (layerId = upper) =>
  act(() =>
    root.render(
      <>
        <TabEye layerId={layerId} at={[0, 0, 0]} pointed />
        <TabTick layerId={layerId} at={[0, 0, 0]} />
      </>,
    ),
  )

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('Ticks')
  lower = useDoc.getState().doc.layers[0].id
  upper = useDoc.getState().addLayer({ relativeTo: lower, where: 'above' })
  useDoc.getState().updateLayer(upper, { name: 'Agents' })
  useUI.setState({ viewMode: '3d', exporting: false, presenting: false, soloRestore: null, layerCutId: null, layerCutHeldId: null })
  useUI.getState().setLayersAside([])
  useUI.getState().setActiveLayer(lower)
  document.body.innerHTML = '<main class="app__stage"><div class="app__canvas"></div><div class="app__overlay"></div></main>'
  document.querySelector('.app__canvas')!.appendChild(scene.canvas)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(() => {
  act(() => root.unmount())
  act(() => tickNone())
  document.body.innerHTML = ''
})

describe('the tick beside the name of a layer on the stage', () => {
  it('is there while its layer is ticked and at no other time, in the part of the page where the eyes stand', () => {
    show()
    expect(tick()).toBeNull()
    act(() => setTick(upper, true))
    expect([tick()?.getAttribute(TICK_ATTRIBUTE), tick()?.getAttribute('aria-label'), tick()?.closest(`[${EYE_HOST_ATTRIBUTE}]`) !== null]).toEqual([upper, 'Untick the layer Agents', true])
    act(() => setTick(upper, false))
    expect(tick()).toBeNull()
  })

  it('is on no picture, no presented stage and not in the flat view, and not on a layer that is hidden in this window', () => {
    act(() => setTick(upper, true))
    show()
    for (const off of [{ exporting: true }, { presenting: true }, { viewMode: '2d' as const }]) {
      act(() => useUI.setState(off))
      expect(tick(), JSON.stringify(off)).toBeNull()
      act(() => useUI.setState({ viewMode: '3d', exporting: false, presenting: false }))
      expect(tick()).not.toBeNull()
    }
    act(() => useUI.getState().setLayersAside([upper]))
    expect(tick()).toBeNull()
  })

  it('unticks its layer at a click and leaves the layer in hand as it was', () => {
    act(() => setTick(upper, true))
    show()
    act(() => tick()!.click())
    expect([isTicked(upper), tick(), useUI.getState().activeLayerId]).toEqual([false, null, lower])
  })

  it('stands at the end of the name, and the eye of that tab one place further for as long as it does; past the pin where the cut is pinned there', () => {
    const eye = () => document.querySelector(`[${EYE_ATTRIBUTE}]`)
    show()
    const alone = past(eye())
    act(() => setTick(upper, true))
    expect([past(tick()), past(eye()) - alone]).toEqual([alone, 24])
    act(() => useUI.setState({ layerCutId: upper }))
    expect([past(tick()) - alone, past(eye()) - past(tick())]).toEqual([32, 24])
  })

  it('answers for the menu of its layer when it is asked for one, with the merge of the ticked layers into that layer', () => {
    act(() => {
      setTick(lower, true)
      setTick(upper, true)
    })
    show()
    let rows: string[] = []
    setMenuByKey(() => {
      rows = (openTagMenu({ x: 0, y: 0 })?.items ?? []).flatMap((row) => ('label' in row ? [row.label] : []))
    })
    act(() => void tick()!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })))
    setMenuByKey(null)
    expect(rows).toContain('Merge the ticked layers into this one')
    expect(useUI.getState().activeLayerId).toBe(upper)
  })
})
