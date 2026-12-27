// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import * as TabEye from '../../scene/stage/sheets/TabEye'
import * as TabPin from '../../scene/stage/sheets/TabPin'
import * as TabTick from '../../scene/stage/sheets/TabTick'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setTick, tickNone } from '../../ui/layers/ticks'
import { holdStill } from '../viewer/holdStill'
import * as noTabEye from './noTabEye.ts'
import * as noTabPin from './noTabPin.ts'
import * as noTabTick from './noTabTick.ts'

/**
 * The parts of a sheet that only the editor shows, each as the app has it and as the stand-in that the build of
 * the viewer lays for it, on a stage that `holdStill` has set: both put the same on the page, which is nothing.
 */

/** The canvas the buttons are drawn for, as the scene hands it to what it draws. */
const scene = vi.hoisted(() => ({ canvas: document.createElement('canvas') }))

vi.mock('@react-three/fiber', async (original) => ({
  ...(await original<typeof import('@react-three/fiber')>()),
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement } }) => unknown) => pick({ gl: { domElement: scene.canvas } }),
}))

vi.mock('@react-three/drei', async () => {
  const { createPortal } = await import('react-dom')
  return { Html: ({ children, portal }: { children: ReactNode; portal?: { current: HTMLElement } }) => (portal ? createPortal(children, portal.current) : children) }
})

const [GROUND, KILN, GLAZE]: ID[] = ['ground', 'kiln', 'glaze']

/** Three layers of a pottery: the kiln's is hidden. */
function pottery(): ArchDocument {
  const doc = createDocument('Pottery')
  doc.layers = [
    { ...doc.layers[0], id: GROUND, name: 'Clay' },
    { ...createLayer('Kiln', 1, KILN), visible: false },
    createLayer('Glaze', 2, GLAZE),
  ]
  return doc
}

const AT: [number, number, number] = [0, 0, 0]
let root: Root

/** How many buttons stand on the page with the three parts at the end of the name of every layer. */
function buttonsOf({ TabEye, TabPin, TabTick }: Pick<typeof noTabEye & typeof noTabPin & typeof noTabTick, 'TabEye' | 'TabPin' | 'TabTick'>): number {
  act(() =>
    root.render(
      [GROUND, KILN, GLAZE].map((id) => (
        <div key={id}>
          <TabPin layerId={id} at={AT} />
          <TabEye layerId={id} at={AT} pointed />
          <TabTick layerId={id} at={AT} />
        </div>
      )),
    ),
  )
  return document.querySelectorAll('button').length
}

const OF_THE_APP = { ...TabEye, ...TabPin, ...TabTick }

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  document.body.innerHTML = '<main class="app__stage"><div class="app__canvas"></div></main>'
  document.querySelector('.app__canvas')!.appendChild(scene.canvas)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  holdStill(pottery(), '3d')
  setTick(GLAZE, true)
  useUI.setState({ layerCutId: GLAZE })
})

afterEach(() => {
  act(() => root.unmount())
  tickNone()
  useUI.setState({ layerCutId: null, presenting: false, viewMode: '2d' })
  holdReadOnly(false)
  document.body.innerHTML = ''
})

describe('the buttons at the end of the name of a layer on a still stage', () => {
  it('are not drawn by the app, with a hidden layer, a ticked one and the cut pinned at one, nor by their stand-ins', () => {
    expect(useDoc.getState().doc.layers.map(({ name, visible }) => [name, visible])).toEqual([['Clay', true], ['Kiln', false], ['Glaze', true]])
    expect([buttonsOf(OF_THE_APP), buttonsOf({ ...noTabEye, ...noTabPin, ...noTabTick })]).toEqual([0, 0])
  })

  it('stand on the same drawing once the stage no longer presents: an eye, a pin and a tick', () => {
    act(() => useUI.setState({ presenting: false }))
    expect(buttonsOf(OF_THE_APP)).toBeGreaterThanOrEqual(3)
    expect(document.querySelectorAll(`[${TabTick.TICK_ATTRIBUTE}]`)).toHaveLength(1)
  })

  it('have in their stand-ins the values that the app writes', () => {
    expect([noTabEye.LINGER_MS, noTabTick.TICK_ATTRIBUTE]).toEqual([TabEye.LINGER_MS, TabTick.TICK_ATTRIBUTE])
  })
})
