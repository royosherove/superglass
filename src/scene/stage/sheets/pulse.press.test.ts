// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { followActiveLayer, onLayerInHand, stopPulse } from './pulse'
import type { LayerInHand } from './pulse'
import { actIsOver } from './pulseTesting'

/*
 * A press on the stage that makes a layer the one in hand without selecting anything in that act: a press on a
 * shape that is selected already, and a sweep that is let go (it selected while it was drawn). Only the press
 * itself says that the layer followed the selection. In a page, with the events the stage hears.
 */

describe('a press on the stage that makes a layer the one in hand', () => {
  let stop: () => void
  let stopListening: () => void
  let told: LayerInHand[]
  let canvas: HTMLCanvasElement
  let base: string
  let upper: string

  const pointer = (type: 'pointerdown' | 'pointerup' | 'pointercancel') => new Event(type, { bubbles: true })
  /** The stage answers the press as it does for a shape that is selected: its layer becomes the one in hand. */
  const pressOn = (target: Element, layerId: string) => {
    const answer = () => useUI.getState().setActiveLayer(layerId)
    target.addEventListener('pointerdown', answer, { once: true })
    target.dispatchEvent(pointer('pointerdown'))
  }
  const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))
  const asked = () => told.map((moment) => moment.askedFor)

  beforeEach(async () => {
    useDoc.getState().newDocument('a press')
    base = useDoc.getState().doc.layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    const high = useDoc.getState().addNode({ layerId: upper })
    useUI.getState().select({ nodeIds: [high] })
    useUI.getState().setActiveLayer(upper)
    useUI.setState({ exporting: false, presenting: false })
    canvas = document.createElement('canvas')
    document.body.append(canvas)
    told = []
    stop = followActiveLayer(() => {})
    stopListening = onLayerInHand((moment) => told.push(moment))
    // The keys go to the other layer: the shape stays selected, on a layer that is not the one in hand.
    useUI.getState().setActiveLayer(base)
    await actIsOver()
  })

  afterEach(() => {
    stopListening()
    stop()
    stopPulse()
    canvas.remove()
    vi.restoreAllMocks()
  })

  it('followed the selection when the pressed shape was selected already', async () => {
    pressOn(canvas, upper)
    await actIsOver()
    expect(asked()).toEqual([true, false])
  })

  it('followed the selection when a sweep is let go, tasks after it went down and wherever the pointer is by then', async () => {
    canvas.dispatchEvent(pointer('pointerdown'))
    await nextTask()
    // the stage answers the release on the window: off the canvas, the pointer is over the page
    window.addEventListener('pointerup', () => useUI.getState().setActiveLayer(upper), { once: true, capture: true })
    document.body.dispatchEvent(pointer('pointerup'))
    await actIsOver()
    expect(asked()).toEqual([true, false])
  })

  it.each(['pointerup', 'pointercancel'] as const)('is heard until the press is over (%s): the keys that go to that layer a task later are an act about layers', async (ends) => {
    canvas.dispatchEvent(pointer('pointerdown'))
    canvas.dispatchEvent(pointer(ends))
    await nextTask()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(asked()).toEqual([true, true])
  })

  it('is a press on the canvas alone: a press on a row of the pane is an act about layers', async () => {
    const row = document.createElement('button')
    document.body.append(row)
    pressOn(row, upper)
    await actIsOver()
    row.remove()
    expect(asked()).toEqual([true, true])
  })

  it('takes every listener it put on the window off again when the stage stops following', () => {
    stop()
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    stop = followActiveLayer(() => {})
    const added = add.mock.calls.map(([type, listener, options]) => ({ type, listener, options }))
    expect(added.map(({ type }) => type)).toContain('pointerdown')
    expect(remove).not.toHaveBeenCalled()
    stop()
    expect(remove.mock.calls.map(([type, listener, options]) => ({ type, listener, options }))).toEqual(added)
  })
})
