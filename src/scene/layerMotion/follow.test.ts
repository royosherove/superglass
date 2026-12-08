import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { followActiveLayer } from '../stage/sheets/pulse'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { FIELD } from './field'
import { followLayerMotion } from './follow'
import { layerElevation } from '../../model/layers'
import { layerMotionActive, layerMotionFrame, layersToGo, nodeRise, resetLayerMotion, sheetField, sheetSlide, sheetsOnTheirWay, travelsNow, TRAVEL_MS } from './motion'
import { letGoOfACarry } from './testing'

type Handle = { layerMotion?: { active: () => boolean } }
const scripts = globalThis as { __arch3d?: Handle }

describe('the acts that send a shape to another layer, followed', () => {
  let stopActs: () => void
  let stop: () => void
  let frames: number
  let base: string
  let upper: string

  beforeEach(() => {
    useDoc.getState().newDocument('travel')
    base = useDoc.getState().doc.layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    useDoc.getState().addNode({ id: 'low', layerId: base })
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on each.
    for (const layerId of [base, upper]) useDoc.getState().addNode({ id: `stays-${layerId}`, layerId })
    useUI.setState({ exporting: false, presenting: false, diagramTransition: null })
    frames = 0
    scripts.__arch3d = {}
    stopActs = followActiveLayer(() => {})
    stop = followLayerMotion(() => frames++)
  })

  afterEach(() => {
    stop()
    stopActs()
    vi.unstubAllGlobals()
    delete scripts.__arch3d
    useUI.setState({ exporting: false, presenting: false, diagramTransition: null })
  })

  /** One act: the shape is sent to that layer. */
  const send = async (layerId: string) => {
    useDoc.getState().moveNodesToLayer(['low'], layerId)
    await actIsOver()
  }

  it('puts the shape on its way when the act is over, and asks for its first frame once', async () => {
    useDoc.getState().moveNodesToLayer(['low'], upper)
    expect(layerMotionActive()).toBe(false)
    await actIsOver()
    expect(travelsNow()).toEqual(['low'])
    expect(nodeRise('low')).toBeLessThan(0)
    expect(layerMotionActive()).toBe(true)
    expect(frames).toBe(1)
  })

  it('does the same for Undo and for Redo: the shape goes back the way it came, and up again', async () => {
    await send(upper)
    // Each from rest: the shape has landed before the next act.
    resetLayerMotion()
    useDoc.getState().undo()
    await actIsOver()
    expect(nodeRise('low')).toBeGreaterThan(0)
    resetLayerMotion()
    useDoc.getState().redo()
    await actIsOver()
    expect(nodeRise('low')).toBeLessThan(0)
  })

  it('does the same for a document put on the stage in which the shape names another layer: a script\'s change', async () => {
    const doc = useDoc.getState().doc
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, low: { ...doc.nodes.low, layerId: upper } } } })
    await actIsOver()
    expect(travelsNow()).toEqual(['low'])
  })

  it('keeps nothing and asks for no frame for an act that sent no shape', async () => {
    useDoc.getState().addNode({ id: 'more', layerId: upper })
    await actIsOver()
    expect(layerMotionActive()).toBe(false)
    expect(frames).toBe(0)
  })

  it('keeps nothing while a picture or a clip is made', async () => {
    useUI.setState({ exporting: true })
    await send(upper)
    expect(layerMotionActive()).toBe(false)
    expect(frames).toBe(0)
  })

  it('keeps nothing while a shape explodes or collapses', async () => {
    useUI.setState({ diagramTransition: 'entering' })
    await send(upper)
    expect(layerMotionActive()).toBe(false)
  })

  it('keeps nothing for a person who asked for less motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    await send(upper)
    expect(layerMotionActive()).toBe(false)
    expect(nodeRise('low')).toBe(0)
    expect(frames).toBe(0)
  })

  it('is over the moment a capture begins: the picture finds every shape at its place', async () => {
    await send(upper)
    useUI.setState({ exporting: true })
    expect(nodeRise('low')).toBe(0)
    expect(travelsNow()).toEqual([])
    expect(layerMotionActive()).toBe(false)
  })

  it('is over the moment a shape begins to explode or collapse', async () => {
    await send(upper)
    useUI.setState({ diagramTransition: 'leaving' })
    expect(layerMotionActive()).toBe(false)
  })

  it('goes on while the stage is presented, as arrivals do', async () => {
    useUI.setState({ presenting: true })
    await send(upper)
    expect(travelsNow()).toEqual(['low'])
  })

  it('puts every shape where the document has it when the stage stops following, and follows nothing after', async () => {
    await send(upper)
    stop()
    expect(layerMotionActive()).toBe(false)
    expect(nodeRise('low')).toBe(0)
    await send(base)
    expect(layerMotionActive()).toBe(false)
  })

  it('answers scripts on the handle of the app: whether a travel is still to be drawn to its end', async () => {
    expect(scripts.__arch3d?.layerMotion?.active()).toBe(false)
    await send(upper)
    expect(scripts.__arch3d?.layerMotion?.active()).toBe(true)
  })

  describe('and what the act did to the stack, where its sheets are drawn', () => {
    let view: ViewMode

    beforeEach(() => {
      view = useUI.getState().viewMode
      useUI.setState({ viewMode: '3d' })
    })

    afterEach(() => useUI.setState({ viewMode: view }))

    /** One act: the upper layer is deleted, and its sheet is drawn a moment longer. */
    const removeUpper = async () => {
      useDoc.getState().removeLayer(upper)
      await actIsOver()
      expect(sheetsOnTheirWay().leaving.map((went) => went.layer.id)).toEqual([upper])
    }

    /** One act: a layer is made above the stack and the shape is sent to it. Returns the layer. */
    const makeAbove = async (): Promise<ID> => {
      const made = useDoc.getState().addLayer({ relativeTo: upper, where: 'above' })
      useDoc.getState().moveNodesToLayer(['low'], made)
      await actIsOver()
      return made
    }

    it('lets go of everything when another drawing comes on the stage: a sheet that left one never stands over another', async () => {
      await removeUpper()
      useDoc.getState().newDocument('another')
      await actIsOver()
      expect(sheetsOnTheirWay().leaving).toEqual([])
      expect(layerMotionActive()).toBe(false)
    })

    it('lets go of everything when another diagram of the same drawing is opened', async () => {
      await removeUpper()
      useDoc.setState({ doc: { ...useDoc.getState().doc, openDiagramId: 'inside' } })
      await actIsOver()
      expect(sheetsOnTheirWay().leaving).toEqual([])
      expect(layerMotionActive()).toBe(false)
    })

    it('opens a layer from the shape that goes to it', async () => {
      const made = await makeAbove()
      expect(sheetField(made)?.reach).toBe(FIELD.from)
    })

    it('forms the layer in place when a carry that showed the dashed outline of a layer to be has just been let go', async () => {
      letGoOfACarry('low', 2)
      const made = await makeAbove()
      expect(sheetField(made)?.reach).toBe(1)
    })

    it('opens it from the shape after a carry that showed no layer to be', async () => {
      letGoOfACarry('low', 1)
      const made = await makeAbove()
      expect(sheetField(made)?.reach).toBe(FIELD.from)
    })

    it('opens it from the shape when the carry was let go in a task before: the outline is long gone', async () => {
      letGoOfACarry('low', 2)
      await new Promise((later) => setTimeout(later, 0))
      const made = await makeAbove()
      expect(sheetField(made)?.reach).toBe(FIELD.from)
    })
  })
})

describe('the last shape of a layer that is sent to another layer: the layer goes in the same change (model/layersLeft.ts), and the shape still travels', () => {
  let stopActs: () => void
  let stop: () => void
  let view: ViewMode
  let mid: string
  let top: string
  /** How far the sheet above stands over the one the shape is on, before anything is sent. */
  let way: number

  beforeEach(() => {
    useDoc.getState().newDocument('last of its layer')
    const base = useDoc.getState().doc.layers[0].id
    mid = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    top = useDoc.getState().addLayer({ relativeTo: mid, where: 'above' })
    useDoc.getState().addNode({ id: 'low', layerId: base })
    useDoc.getState().addNode({ id: 'last', layerId: mid })
    useDoc.getState().addNode({ id: 'high', layerId: top })
    way = layerElevation(useDoc.getState().doc, top) - layerElevation(useDoc.getState().doc, mid)
    view = useUI.getState().viewMode
    useUI.setState({ viewMode: '3d', exporting: false, presenting: false, diagramTransition: null })
    stopActs = followActiveLayer(() => {})
    stop = followLayerMotion(() => {})
  })

  afterEach(() => {
    stop()
    stopActs()
    vi.unstubAllGlobals()
    useUI.setState({ viewMode: view })
  })

  const layerIds = () => useDoc.getState().doc.layers.map((layer) => layer.id)
  /** How far over their places in the document the last frame drew the shape, the shape that stood on the layer above, and that layer's sheet. */
  const drawnOver = () => [nodeRise('last'), nodeRise('high'), sheetSlide(top)]

  /** One act through the store's `apply`, the door of the two keys, "Move to layer" and "Move selection here". */
  const sendUp = async () => {
    useDoc.getState().moveNodesToLayer(['last'], top)
    await actIsOver()
  }

  it('goes up to the sheet above as the act found it while its own layer leaves, and the stack closes when it has landed', async () => {
    const steps = useDoc.getState().past.length
    await sendUp()
    expect(layerIds()).not.toContain(mid)
    expect(useDoc.getState().past.length).toBe(steps + 2)
    expect(travelsNow()).toEqual(['last'])
    expect(sheetsOnTheirWay().leaving.map((went) => went.layer.id)).toEqual([mid])
    layerMotionFrame(1000)
    expect(drawnOver()).toEqual([0, way, way])
    layerMotionFrame(1000 + TRAVEL_MS / 2)
    expect(nodeRise('last')).toBeCloseTo(way / 2, 6)
    expect(layersToGo('last')).toBeCloseTo(-0.5, 6)
    layerMotionFrame(1000 + TRAVEL_MS)
    expect(drawnOver()).toEqual([way, way, way])
    expect(travelsNow()).toEqual([])
    layerMotionFrame(1000 + TRAVEL_MS * 2)
    expect(drawnOver()).toEqual([0, 0, 0])
  })

  it('travels by a gesture that is committed too, the door of the carry', async () => {
    useDoc.getState().begin()
    useDoc.getState().moveNodesToLayer(['last'], top)
    useDoc.getState().commit()
    await actIsOver()
    expect(layerIds()).not.toContain(mid)
    expect(travelsNow()).toEqual(['last'])
    layerMotionFrame(1000)
    layerMotionFrame(1000 + TRAVEL_MS / 2)
    expect(nodeRise('last')).toBeCloseTo(way / 2, 6)
  })

  it('in the flat view has one layer to go and no height to cross: the ring closes onto it, and it is over in the time of one travel', async () => {
    useUI.setState({ viewMode: '2d' })
    await sendUp()
    expect(travelsNow()).toEqual(['last'])
    layerMotionFrame(1000)
    expect([nodeRise('last'), layersToGo('last')]).toEqual([0, -1])
    layerMotionFrame(1000 + TRAVEL_MS)
    expect(travelsNow()).toEqual([])
    layerMotionFrame(1000 + TRAVEL_MS)
    expect(layerMotionActive()).toBe(false)
  })

  it('goes back for Undo a step at a time: the layer comes back empty, then the shape travels down to it', async () => {
    await sendUp()
    for (const now of [1000, 1000 + TRAVEL_MS, 1000 + TRAVEL_MS * 2, 1000 + TRAVEL_MS * 2]) layerMotionFrame(now)
    expect(layerMotionActive()).toBe(false)
    useDoc.getState().undo()
    await actIsOver()
    expect(layerIds()).toContain(mid)
    expect(travelsNow()).toEqual([])
    for (const now of [2000, 2000 + TRAVEL_MS, 2000 + TRAVEL_MS]) layerMotionFrame(now)
    useDoc.getState().undo()
    await actIsOver()
    expect(useDoc.getState().doc.nodes.last.layerId).toBe(mid)
    expect(travelsNow()).toEqual(['last'])
    expect(nodeRise('last')).toBe(way)
  })

  it('is at its end place at once for a person who asked for less motion, and so is the stack', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    await sendUp()
    expect(layerIds()).not.toContain(mid)
    expect(layerMotionActive()).toBe(false)
    expect(drawnOver()).toEqual([0, 0, 0])
  })
})
