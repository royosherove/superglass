// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { followActiveLayer } from '../stage/sheets/pulse'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { followLayerMotion } from './follow'
import { layerMotionFrame, nodeRise, TRAVEL_MS } from './motion'

/** What the camera was asked, and what the stage of this test answers: whether the shapes landed in view, and whether the camera is on its way. */
const stage = vi.hoisted(() => ({ asked: [] as string[][], inView: false, onItsWay: false }))

vi.mock('../../commands/context', async (original) => ({ ...(await original<object>()), revealNodes: (ids: readonly string[]) => stage.asked.push([...ids]) }))
vi.mock('../bridge', async (original) => ({ ...(await original<object>()), stageOnPage: () => ({ width: 1000, height: 600, toPage: (x: number, y: number) => ({ x, y }) }) }))
vi.mock('../stage/Rig', () => ({ drawnAtRest: () => (stage.onItsWay ? () => ({ x: 0, y: 0, behind: false }) : null) }))
vi.mock('./landing', () => ({ landedInView: () => stage.inView }))

describe('the view after a send, asked in the one place every door\'s send goes through', () => {
  let stopActs: () => void
  let stop: () => void
  let upper: string

  beforeEach(() => {
    useDoc.getState().newDocument('view')
    const base = useDoc.getState().doc.layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    useDoc.getState().addNode({ id: 'low', layerId: base })
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on each.
    for (const layerId of [base, upper]) useDoc.getState().addNode({ id: `stays-${layerId}`, layerId })
    useUI.setState({ appMode: 'factory', exporting: false, presenting: false, diagramTransition: null })
    Object.assign(stage, { asked: [], inView: false, onItsWay: false })
    stopActs = followActiveLayer(() => {})
    stop = followLayerMotion(() => {})
  })

  afterEach(() => {
    stop()
    stopActs()
  })

  /** A person's hand: the page hears a key, and what is done before its task is over is that hand's act. */
  const byHand = async (act: () => void) => {
    window.dispatchEvent(new Event('keydown'))
    act()
    await actIsOver()
  }
  const send = () => useDoc.getState().moveNodesToLayer(['low'], upper)

  it('asks the camera for the shapes a hand sent out of view, whichever door: a move of the store, Undo, Redo', async () => {
    await byHand(send)
    expect(stage.asked).toEqual([['low']])
    await byHand(() => useDoc.getState().undo())
    await byHand(() => useDoc.getState().redo())
    expect(stage.asked).toEqual([['low'], ['low'], ['low']])
  })

  it('asks nothing where the shapes landed in view', async () => {
    stage.inView = true
    await byHand(send)
    expect(stage.asked).toEqual([])
  })

  it('asks nothing in Basic, whose view stays as it always did', async () => {
    useUI.setState({ appMode: 'basic' })
    await byHand(send)
    expect(stage.asked).toEqual([])
  })

  it('asks nothing for an act that sent no shape', async () => {
    await byHand(() => useDoc.getState().updateNode('low', { label: 'renamed' }))
    expect(stage.asked).toEqual([])
  })

  it('asks nothing for an act that no hand began: a document that an agent\'s change puts on the stage moves nobody\'s view', async () => {
    const doc = useDoc.getState().doc
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, low: { ...doc.nodes.low, layerId: upper } } } })
    await actIsOver()
    expect(stage.asked).toEqual([])
    expect(nodeRise('low')).toBeLessThan(0)
  })

  it('takes a hand\'s key for over once its task is: what is put on the stage later is not that hand\'s', async () => {
    window.dispatchEvent(new Event('keydown'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    send()
    await actIsOver()
    expect(stage.asked).toEqual([])
  })

  it('gives the shapes the camera\'s time where the camera has set out, and their own where it has not', async () => {
    stage.onItsWay = true
    await byHand(send)
    layerMotionFrame(1000)
    expect(nodeRise('low', 1000 + TRAVEL_MS)).toBeLessThan(0)
    stage.onItsWay = false
    await byHand(() => useDoc.getState().undo())
    layerMotionFrame(3000)
    expect(nodeRise('low', 3000 + TRAVEL_MS)).toBe(0)
  })
})
