// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { isTicked, tickNone } from '../../../ui/layers/ticks'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import { NameTab } from './NameTab'
import { lookFrom, SHEET, STAGE, tabs } from './NameTab.testkit'
import { CLICK_SLOP } from './tabHit'

/**
 * A click on a layer's name with the key that ticks a row of the list held (Cmd on a Mac, Ctrl elsewhere): the
 * layer is ticked or unticked, as by the box of its row, and the press is nothing else. The real tab in a scene
 * with no graphics card; the followers of a hold and of the two drags are stood in for, so that a row can say
 * whether a press was handed to them.
 */

vi.mock('@react-three/drei', async () => ({ ...(await import('../../nodes/fontGate.testkit')).gatedDrei, Html: () => null }))
vi.mock('../../interaction', () => ({ interaction: { claimPointer: () => {} } }))
const platform = vi.hoisted(() => ({ mac: false }))
vi.mock('../../../commands/registry', async (original) => ({
  ...(await original<typeof import('../../../commands/registry')>()),
  get IS_MAC() {
    return platform.mac
  },
}))
const followed = vi.hoisted(() => ({ hold: 0, raise: 0, move: 0 }))
vi.mock('./layerCut', async (original) => ({
  ...(await original<typeof import('./layerCut')>()),
  followLayerPress: () => {
    followed.hold += 1
    return () => false
  },
}))
vi.mock('../../layerRaise/drag', () => ({
  layerDragPointer: () => null,
  followLayerDrag: () => {
    followed.raise += 1
    return () => false
  },
}))
vi.mock('../../layerMove/drag', () => ({
  layerMoveTravel: () => null,
  followLayerMove: () => {
    followed.move += 1
    return () => false
  },
}))

type Keys = Partial<Record<'ctrlKey' | 'metaKey', boolean>>
const PRESS = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 200 }

let inHand: ID
let named: ID

/** A press of the main button on the name of the layer that is not in hand, as the scene hands it to the tab, let go `travelled` px further. */
function click(keys: Keys, travelled = 0): void {
  const tab = tabs().find((found) => found.userData.layerId === named)!
  // The tab's sensor is its last part (NameTab.tsx).
  const sensor = tab.children.at(-1) as unknown as { __r3f: { handlers: { onPointerDown: (e: unknown) => void } } }
  act(() => sensor.__r3f.handlers.onPointerDown({ nativeEvent: { ...PRESS, ...keys }, point: tab.position.clone(), stopPropagation: () => {} }))
  act(() => void window.dispatchEvent(Object.assign(new window.Event('pointerup'), PRESS, { clientX: PRESS.clientX + travelled })))
}

const stands = () => ({ ticked: isTicked(named), inHand: useUI.getState().activeLayerId === inHand, ...followed })

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null, editing: null })
  Object.assign(stageView, { flat: 0, ...STAGE })
  inHand = useDoc.getState().doc.layers[0].id
  named = useDoc.getState().addLayer()
  useUI.getState().setActiveLayer(inHand)
  show(<NameTab layerId={named} name="Agents" column={{ rect: SHEET, widest: 0, down: 0, tall: 0 }} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />)
  frame()
  await fontComes(labelFont(true, false))
  lookFrom(30, 35)
  Object.assign(followed, { hold: 0, raise: 0, move: 0 })
})
afterEach(() => {
  tickNone()
  platform.mac = false
  closeStage()
  stageView.flat = 1
})

describe('a click on the name of a layer with the key that ticks held', () => {
  it('ticks the layer with Ctrl off a Mac, and unticks it at the next: the layer in hand stays, and neither a hold nor a drag is followed', () => {
    click({ ctrlKey: true })
    expect(stands()).toEqual({ ticked: true, inHand: true, hold: 0, raise: 0, move: 0 })
    click({ ctrlKey: true })
    expect(stands()).toEqual({ ticked: false, inHand: true, hold: 0, raise: 0, move: 0 })
  })

  it('ticks it with Cmd on a Mac; Ctrl and a click there ask for the menu, and that press is the plain press it was', () => {
    platform.mac = true
    click({ metaKey: true })
    expect(stands()).toEqual({ ticked: true, inHand: true, hold: 0, raise: 0, move: 0 })
    click({ ctrlKey: true })
    expect([isTicked(named), followed.hold]).toEqual([true, 1])
  })

  it('ticks nothing where the pointer went further than a click may before it was let go', () => {
    click({ ctrlKey: true }, CLICK_SLOP + 1)
    expect(stands()).toEqual({ ticked: false, inHand: true, hold: 0, raise: 0, move: 0 })
  })

  it('without the key takes the layer in hand and ticks nothing', () => {
    click({})
    expect(stands()).toEqual({ ticked: false, inHand: false, hold: 1, raise: 1, move: 1 })
  })
})
