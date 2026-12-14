// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory/runStore'
import { layerElevation } from '../../model/layers'
import { getDoc, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { TAB_REACH } from '../stage/bounds'
import { layerSheet } from '../stage/sheets/sheetBox'
import { followActiveLayer } from '../stage/sheets/pulse'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { followLayerMotion } from './follow'
import { layerMotionActive, layerMotionFrame, nodeRise, sheetSlide, TRAVEL_MS } from './motion'

/** What the camera was asked, and what the stage of this test answers: whether the shapes stand whole in view, and whether the camera has set out. */
const stage = vi.hoisted(() => ({ asked: [] as Array<{ ids: string[]; least: boolean }>, inView: false, onItsWay: false }))

vi.mock('../bridge', async (original) => ({
  ...(await original<object>()),
  stageOnPage: () => ({ width: 1000, height: 600, toPage: (x: number, y: number) => ({ x, y }) }),
  // A view from the south in which every unit of height is a pixel up the page: it has a top to come from.
  worldToScreen: (point: { x: number; y: number; z: number }) => ({ x: 500 + point.x, y: 300 + point.z - point.y, behind: false }),
}))
vi.mock('../stage/Rig', () => ({ drawnAtRest: () => null, framingOnItsWay: () => stage.onItsWay }))
vi.mock('./landing', () => ({ landedInView: () => stage.inView }))

describe('a layer that was hidden in this window and comes back', () => {
  let stopActs: () => void
  let stop: () => void
  let frames: number
  let upper: string
  let top: string

  beforeEach(() => {
    useDoc.getState().newDocument('back')
    const base = getDoc().layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    top = useDoc.getState().addLayer({ relativeTo: upper, where: 'above' })
    useDoc.getState().addNode({ id: 'low', layerId: base })
    useDoc.getState().addNode({ id: 'up', layerId: upper })
    useDoc.getState().addNode({ id: 'high', layerId: top })
    useUI.setState({ appMode: 'factory', viewMode: '3d', exporting: false, presenting: false, diagramTransition: null, asideLayerIds: [] })
    useRun.setState({ cameraHeld: false })
    Object.assign(stage, { asked: [], inView: false, onItsWay: false })
    bridge.camera = { fit: (ids: readonly string[], opts?: { least?: boolean }) => stage.asked.push({ ids: [...ids], least: opts?.least === true }) } as unknown as typeof bridge.camera
    frames = 0
    stopActs = followActiveLayer(() => {})
    stop = followLayerMotion(() => frames++)
  })

  afterEach(async () => {
    await actIsOver()
    stop()
    stopActs()
    bridge.camera = null
    vi.unstubAllGlobals()
    useUI.setState({ viewMode: '2d', asideLayerIds: [] })
    useRun.setState({ cameraHeld: false })
  })

  const hideHere = (...ids: string[]) => useUI.getState().setLayersAside(ids)
  /** A person's hand: the page hears a press, and what is done before its task is over is that hand's. */
  const byHand = (act: () => void) => {
    window.dispatchEvent(new Event('click'))
    act()
  }
  /** The least height that takes the layer over the top edge of this test's stage. */
  const overTheTop = (layerId: string) => 300 + layerSheet(getDoc(), layerId).maxZ + TAB_REACH - layerElevation(getDoc(), layerId)

  it('glides in from over the top edge of the stage, its sheet and the shapes on it from one height, in the task that brought it back', () => {
    hideHere(upper)
    expect(layerMotionActive()).toBe(false)
    hideHere()
    expect(layerMotionActive()).toBe(true)
    expect(frames).toBe(1)
    expect(sheetSlide(upper)).toBeGreaterThan(overTheTop(upper))
    expect(sheetSlide(upper)).toBeLessThan(overTheTop(upper) + 8)
    expect(nodeRise('up')).toBe(sheetSlide(upper))
    expect([nodeRise('low'), nodeRise('high'), sheetSlide(top)]).toEqual([0, 0, 0])
  })

  it('leaves the drawing as it was: the same document', () => {
    const doc = getDoc()
    hideHere(upper)
    byHand(() => hideHere())
    expect(getDoc()).toBe(doc)
  })

  it('brings the layers that come back together down on one clock, each from the same height', () => {
    hideHere(upper, top)
    hideHere()
    expect(sheetSlide(upper)).toBe(sheetSlide(top))
    expect([nodeRise('up'), nodeRise('high')]).toEqual([sheetSlide(top), sheetSlide(top)])
    // From where the lower of the two is over the top edge: the whole of what comes back is out of sight at first.
    expect(sheetSlide(upper)).toBeGreaterThan(overTheTop(upper))
  })

  it('puts a layer that is still on its way at its end at once when the next one comes back', () => {
    hideHere(upper, top)
    hideHere(top)
    layerMotionFrame(1000)
    hideHere()
    expect([sheetSlide(upper), nodeRise('up')]).toEqual([0, 0])
    expect(nodeRise('high')).toBeGreaterThan(0)
  })

  for (const appMode of ['factory', 'basic'] as const)
    it(`asks the camera for its least move that shows the shapes of the layer when a hand brought it back and they do not stand whole in view (${appMode})`, () => {
      useUI.setState({ appMode })
      hideHere(upper)
      byHand(() => hideHere())
      expect(stage.asked).toEqual([{ ids: ['up'], least: true }])
      expect(sheetSlide(upper)).toBeGreaterThan(0)
    })

  it('leaves the view exactly where it is when the shapes of the layer stand whole in view, and the layer glides all the same', () => {
    stage.inView = true
    hideHere(upper)
    byHand(() => hideHere())
    expect(stage.asked).toEqual([])
    expect(sheetSlide(upper)).toBeGreaterThan(0)
  })

  it('moves nobody\'s view for a return that no hand made, as an agent\'s is: the layer glides', () => {
    hideHere(upper)
    hideHere()
    expect(stage.asked).toEqual([])
    expect(sheetSlide(upper)).toBeGreaterThan(0)
  })

  it('takes a hand\'s press for over once its task is: a return that comes later is not that hand\'s', async () => {
    hideHere(upper)
    window.dispatchEvent(new Event('click'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    hideHere()
    expect(stage.asked).toEqual([])
  })

  it('gives the layer the camera\'s time where the camera has set out, and the time a shape takes where it has not', () => {
    stage.onItsWay = true
    hideHere(upper)
    byHand(() => hideHere())
    layerMotionFrame(1000)
    expect(sheetSlide(upper, 1000 + TRAVEL_MS)).toBeGreaterThan(0)
    hideHere(upper)
    stage.onItsWay = false
    hideHere()
    layerMotionFrame(3000)
    expect(sheetSlide(upper, 3000 + TRAVEL_MS)).toBe(0)
  })

  it('stands at its place at once for a person who asked for less motion, and the view is asked all the same', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    hideHere(upper)
    byHand(() => hideHere())
    expect([layerMotionActive(), frames, sheetSlide(upper), nodeRise('up')]).toEqual([false, 0, 0, 0])
    expect(stage.asked).toEqual([{ ids: ['up'], least: true }])
  })

  it('stands at its place at once while a picture or a film of the stage is made, and while a shape opens or closes its diagram', () => {
    hideHere(upper)
    useUI.setState({ exporting: true })
    hideHere()
    expect([layerMotionActive(), sheetSlide(upper)]).toEqual([false, 0])
    useUI.setState({ exporting: false })
    hideHere(upper)
    useUI.setState({ diagramTransition: 'entering' })
    hideHere()
    expect([layerMotionActive(), sheetSlide(upper)]).toEqual([false, 0])
  })

  it('stands at its place at once, and asks the camera nothing, while a story or a run holds the view', () => {
    useRun.setState({ cameraHeld: true })
    hideHere(upper)
    byHand(() => hideHere())
    expect([layerMotionActive(), sheetSlide(upper)]).toEqual([false, 0])
    expect(stage.asked).toEqual([])
  })

  it('comes back where it stands in the flat view, which has no top to come from, and the view is asked the same', () => {
    useUI.setState({ viewMode: '2d' })
    hideHere(upper)
    byHand(() => hideHere())
    expect([layerMotionActive(), sheetSlide(upper), nodeRise('up')]).toEqual([false, 0, 0])
    expect(stage.asked).toEqual([{ ids: ['up'], least: true }])
  })

  it('brings nothing to see with a layer whose eye is closed: no glide, and the camera is asked nothing', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    hideHere(upper)
    byHand(() => hideHere())
    expect([layerMotionActive(), sheetSlide(upper)]).toEqual([false, 0])
    expect(stage.asked).toEqual([])
  })

  it('brings no glide when the stage is given to another diagram, whose layers may carry the same names', () => {
    hideHere(upper)
    // As the app does it (remote/viewReach.ts): the set is emptied in the task that put the other diagram on the stage.
    useDoc.setState({ doc: { ...getDoc(), id: 'another drawing' } })
    hideHere()
    expect([layerMotionActive(), sheetSlide(upper)]).toEqual([false, 0])
  })

  it('is found at its place by a picture that begins while it glides', () => {
    hideHere(upper)
    hideHere()
    layerMotionFrame(1000)
    useUI.setState({ exporting: true })
    expect([layerMotionActive(), sheetSlide(upper), nodeRise('up')]).toEqual([false, 0, 0])
  })
})
