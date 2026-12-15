// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { press, resetApp, ui } from '../../../commands/defs/testkit'
import { installHotkeys } from '../../../commands/registry'
import { followLayerDrag } from '../../layerRaise/drag'
import { nameDragged } from './nameInHand'

/*
 * The real drag of a layer's name on the real stores and with the real keys: three layers, bottom to top Base,
 * Mid and Top, in the 3D view. The stage is stood in for by one line: a pixel up the page is a unit up the stage.
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../bridge', async (original) => ({ ...(await original<typeof import('../../bridge')>()), screenToVertical: (_x: number, clientY: number) => 1000 - clientY }))
vi.mock('../../layerRaise/fromAbove', () => ({ looksDownTheStack: () => false }))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
})

const send = (type: string, y: number) => {
  const event = new window.MouseEvent(type, { clientX: 50, clientY: y, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}
/** A press of the main button on the name of a layer, 500 px down the page. */
const pressName = (layerId: string) =>
  followLayerDrag({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 500, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, layerId, { x: 0, z: 0 }, () => false)

describe('the layer whose name is being dragged now, as the drag of a name says it', () => {
  it('is none through a press that has not gone further than a click may, the dragged layer from then on, and none after the letting go', () => {
    ui().setActiveLayer('top')
    pressName('mid')
    send('pointermove', 499)
    expect(nameDragged()).toBeNull()
    send('pointermove', 440)
    expect(nameDragged()).toBe('mid')
    send('pointerup', 440)
    expect(nameDragged()).toBeNull()
  })

  it('stays the dragged layer when a key takes the layer above in hand while the button is down', () => {
    pressName('mid')
    send('pointermove', 440)
    press(']')
    expect(ui().activeLayerId).toBe('top')
    expect(nameDragged()).toBe('mid')
  })

  it('is none after Escape, and none for the lowest layer, whose name raises nothing', () => {
    pressName('mid')
    send('pointermove', 440)
    press('Escape')
    expect(nameDragged()).toBeNull()
    send('pointerup', 440)
    pressName('base')
    send('pointermove', 440)
    expect(nameDragged()).toBeNull()
  })
})
