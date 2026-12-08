import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { askedFor, becameInHand, followActiveLayer, followedSelection, onActOver, onLayerInHand, PULSE_MS, pulseOf, pulses, pulseStrength, startPulse, stopPulse } from './pulse'
import type { ActOver, ActThen, LayerInHand } from './pulse'
import { actIsOver } from './pulseTesting'
import { wallClock } from './wallClock'

const layers = [{ id: 'base' }, { id: 'mid' }, { id: 'top' }]
const change = (extra: Partial<Parameters<typeof pulses>[0]> = {}) => ({ before: layers, layers, from: 'base', to: 'mid', exporting: false, reducedMotion: false, ...extra })

describe('the pulse of a sheet whose layer has just become the active one', () => {
  afterEach(() => stopPulse())

  it('lasts about a third of a second', () => {
    expect(PULSE_MS).toBeGreaterThanOrEqual(300)
    expect(PULSE_MS).toBeLessThanOrEqual(380)
  })

  it('rises fast, settles slowly, and is over when its time is up', () => {
    expect(pulseStrength(0)).toBe(0)
    expect(pulseStrength(PULSE_MS * 0.25)).toBeCloseTo(1, 5)
    expect(pulseStrength(PULSE_MS * 0.125)).toBeGreaterThan(0.4)
    expect(pulseStrength(PULSE_MS * 0.6)).toBeGreaterThan(0)
    expect(pulseStrength(PULSE_MS * 0.6)).toBeLessThan(1)
    expect(pulseStrength(PULSE_MS)).toBe(0)
    expect(pulseStrength(PULSE_MS * 3)).toBe(0)
    expect(pulseStrength(-5)).toBe(0)
  })

  it('marks another layer of the stack becoming the active one', () => {
    expect(pulses(change())).toBe(true)
    expect(pulses(change({ from: 'top', to: 'base' }))).toBe(true)
  })

  it('never for a person who asked for reduced motion, and never while a picture or a clip is made', () => {
    expect(pulses(change({ reducedMotion: true }))).toBe(false)
    expect(pulses(change({ exporting: true }))).toBe(false)
  })

  it('not when the same layer is made active again, and not for a stack that has just come onto the stage', () => {
    expect(pulses(change({ from: 'mid', to: 'mid' }))).toBe(false)
    // another document or diagram: the layer that was active is not one of these
    expect(pulses(change({ from: 'elsewhere' }))).toBe(false)
    expect(pulses(change({ from: '', to: 'base' }))).toBe(false)
    expect(pulses(change({ to: 'gone' }))).toBe(false)
  })

  it('is the moment a layer became the one in hand, less reduced motion: that moment itself does not ask about motion', () => {
    expect(becameInHand(change())).toBe(true)
    expect(becameInHand(change({ reducedMotion: true }))).toBe(true)
    expect(becameInHand(change({ exporting: true }))).toBe(false)
    expect(becameInHand(change({ from: 'mid', to: 'mid' }))).toBe(false)
    expect(becameInHand(change({ from: 'elsewhere' }))).toBe(false)
    expect(becameInHand(change({ to: 'gone' }))).toBe(false)
  })

  it('is that moment too when the layer in hand went away and one that was of the stack already took its place', () => {
    const without = (id: string) => layers.filter((layer) => layer.id !== id)
    expect(becameInHand(change({ layers: without('top'), from: 'top', to: 'mid' }))).toBe(true)
    expect(becameInHand(change({ layers: without('base'), from: 'base', to: 'mid' }))).toBe(true)
    // another document or diagram: neither was the layer in hand of this stack, nor the one in hand now of the old
    expect(becameInHand(change({ before: [{ id: 'old' }], from: 'old', to: 'mid' }))).toBe(false)
    expect(becameInHand(change({ before: [{ id: 'old' }, { id: 'mid' }], from: 'elsewhere', to: 'mid' }))).toBe(false)
  })

  it('is one pulse, of one sheet, read by the clock', () => {
    startPulse('mid', 1000)
    expect(pulseOf('base', 1050)).toBe(0)
    expect(pulseOf('mid', 1000 + PULSE_MS * 0.25)).toBeCloseTo(1, 5)
    expect(pulseOf('mid', 1000 + PULSE_MS)).toBe(0)
    // over: it does not start again by itself
    expect(pulseOf('mid', 1010)).toBe(0)
    // a second layer becoming active takes the pulse over
    startPulse('mid', 2000)
    startPulse('top', 2050)
    expect(pulseOf('mid', 2060)).toBe(0)
    expect(pulseOf('top', 2060)).toBeGreaterThan(0)
  })
})

describe('whether the layer in hand followed the selection', () => {
  const stands = { layers, nodes: { low: createNode({ id: 'low', layerId: 'base' }), high: createNode({ id: 'high', layerId: 'mid' }) } }
  /** A selection made in the act that made the layer the one in hand; the act changed nothing of the document. */
  const inTheAct = (extra: Partial<ActThen> = {}): ActThen => ({ before: stands, after: stands, selected: ['high'], selectedInAct: true, onAPress: false, to: 'mid', ...extra })
  /** A selection made in an act before it. */
  const before = (extra: Partial<ActThen> = {}): ActThen => inTheAct({ selectedInAct: false, ...extra })
  /** The shape "high" as it stood on the lowest layer before the act moved it. */
  const highWasLow = { layers, nodes: { ...stands.nodes, high: createNode({ id: 'high', layerId: 'base' }) } }

  it('did when a shape of a selection made in the same act stands on the layer that became the one in hand', () => {
    expect(followedSelection(inTheAct())).toBe(true)
    expect(followedSelection(inTheAct({ selected: ['low', 'high'] }))).toBe(true)
    expect(followedSelection(inTheAct({ selected: ['high', 'low'] }))).toBe(true)
  })

  it('did not when no selected shape stands on that layer, when nothing is selected, and when the shape is gone', () => {
    expect(followedSelection(inTheAct({ selected: ['low'] }))).toBe(false)
    expect(followedSelection(inTheAct({ selected: [] }))).toBe(false)
    expect(followedSelection(inTheAct({ selected: ['gone'] }))).toBe(false)
  })

  it('did not for a selection made in an act before, whole on that layer or in part: the keys went to its layer', () => {
    expect(followedSelection(before())).toBe(false)
    expect(followedSelection(before({ selected: ['low', 'high'] }))).toBe(false)
    expect(followedSelection(before({ selected: ['high', 'low'] }))).toBe(false)
    expect(followedSelection(before({ selected: [] }))).toBe(false)
  })

  it('did when the act moved a selected shape to that layer, however long it had been selected', () => {
    expect(followedSelection(before({ before: highWasLow }))).toBe(true)
    expect(followedSelection(before({ before: highWasLow, selected: ['low', 'high'] }))).toBe(true)
    // a shape the act moved elsewhere, and a shape the act made, did not take the layer in hand there
    expect(followedSelection(before({ before: highWasLow, selected: ['low'] }))).toBe(false)
    expect(followedSelection(before({ before: { layers, nodes: { low: stands.nodes.low } } }))).toBe(false)
  })

  it('did when a press on the stage was being heard: a press on a shape that was selected already, a sweep let go', () => {
    expect(followedSelection(before({ onAPress: true }))).toBe(true)
    expect(followedSelection(before({ onAPress: true, selected: ['low', 'high'] }))).toBe(true)
    expect(followedSelection(before({ onAPress: true, selected: ['low'] }))).toBe(false)
  })
})

describe('whether the layer in hand was asked for by an act about layers', () => {
  const stands = { layers, nodes: { high: createNode({ id: 'high', layerId: 'mid' }) } }
  const keys = (extra: Partial<ActThen> = {}): ActThen => ({ before: stands, after: stands, selected: [], selectedInAct: false, onAPress: false, to: 'mid', ...extra })

  it('was when the act changed nothing but the layer in hand, and when it made the layer', () => {
    expect(askedFor(keys())).toBe(true)
    expect(askedFor(keys({ selected: ['high'] }))).toBe(true)
    expect(askedFor(keys({ before: { ...stands, layers: layers.slice(0, 1) } }))).toBe(true)
  })

  it('was not when the layer followed the selection there', () => {
    expect(askedFor(keys({ selected: ['high'], selectedInAct: true }))).toBe(false)
  })

  it('was not when a layer went away with the act: nobody asked for the layer that work carries on with', () => {
    expect(askedFor(keys({ after: { ...stands, layers: layers.slice(0, 2) } }))).toBe(false)
  })
})

describe('the moment a layer becomes the one in hand, told to whoever listens', () => {
  let stop: () => void
  let stopListening: () => void
  let told: LayerInHand[]
  let frames: number
  let base: string
  let upper: string

  beforeEach(() => {
    useDoc.getState().newDocument('in hand')
    base = useDoc.getState().doc.layers[0].id
    useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    upper = useDoc.getState().doc.layers[1].id
    useDoc.getState().addNode({ id: 'low', layerId: base })
    useDoc.getState().addNode({ id: 'high', layerId: upper })
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on each.
    for (const layerId of [base, upper]) useDoc.getState().addNode({ id: `stays-${layerId}`, layerId })
    useUI.getState().clearSelection()
    useUI.getState().setActiveLayer(base)
    useUI.setState({ exporting: false, presenting: false })
    told = []
    frames = 0
    stop = followActiveLayer(() => frames++)
    stopListening = onLayerInHand((moment) => told.push(moment))
  })

  afterEach(() => {
    stopListening()
    stop()
    stopPulse()
  })

  it('tells the layer, once, when the act is over, and asks for a frame', async () => {
    useUI.getState().setActiveLayer(upper)
    expect(told).toEqual([])
    await actIsOver()
    expect(told).toEqual([{ layerId: upper, askedFor: true, reducedMotion: false }])
    expect(frames).toBe(1)
    // its sheet pulses from that moment on
    expect(pulseOf(upper, wallClock() + PULSE_MS * 0.25)).toBeGreaterThan(0.9)
    expect(pulseOf(base, wallClock() + PULSE_MS * 0.25)).toBe(0)
    // the same layer again is no moment
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told).toHaveLength(1)
  })

  it('tells one moment of an act that changed the layer twice, and none of an act that came back to the layer it began on', async () => {
    const top = useDoc.getState().addLayer({ relativeTo: upper, where: 'above' })
    useUI.getState().setActiveLayer(upper)
    useUI.getState().setActiveLayer(top)
    await actIsOver()
    expect(told.map((moment) => moment.layerId)).toEqual([top])
    useUI.getState().setActiveLayer(base)
    useUI.getState().setActiveLayer(top)
    await actIsOver()
    expect(told).toHaveLength(1)
  })

  describe('when the layer in hand is deleted', () => {
    let top: string

    beforeEach(async () => {
      top = useDoc.getState().addLayer({ relativeTo: upper, where: 'above' })
      await actIsOver()
    })

    /** The store's own answer to a layer in hand that went away, then the neighbour that work carries on with. */
    const deleteInHand = async (id: string, fallsTo: string, neighbour: string) => {
      useUI.getState().setActiveLayer(id)
      await actIsOver()
      told.length = 0
      useDoc.getState().removeLayer(id)
      useUI.getState().setActiveLayer(fallsTo)
      useUI.getState().setActiveLayer(neighbour)
      await actIsOver()
    }

    it('tells the neighbour that work carries on with, and that nobody asked for it, when the store fell back to that very layer', async () => {
      await deleteInHand(top, upper, upper)
      expect(told).toEqual([{ layerId: upper, askedFor: false, reducedMotion: false }])
    })

    it('tells the same when the store fell back to another layer first: one act, one answer', async () => {
      await deleteInHand(upper, top, base)
      expect(told).toEqual([{ layerId: base, askedFor: false, reducedMotion: false }])
    })

    it('tells it too when the step that made the layer in hand is taken back', async () => {
      const made = useDoc.getState().addLayer({ relativeTo: top, where: 'above' })
      useUI.getState().setActiveLayer(made)
      await actIsOver()
      told.length = 0
      useDoc.getState().undo()
      useUI.getState().setActiveLayer(top)
      await actIsOver()
      expect(told).toEqual([{ layerId: top, askedFor: false, reducedMotion: false }])
    })
  })

  it('tells nothing of a document that has just come onto the stage: none of its layers was of the stack before', async () => {
    useDoc.getState().newDocument('another')
    useUI.getState().setActiveLayer(useDoc.getState().doc.layers[0].id)
    await actIsOver()
    expect(told).toEqual([])
  })

  it('says the layer followed the selection when the act selected a shape of it first', async () => {
    useUI.getState().select({ nodeIds: ['high'] })
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told.at(-1)).toMatchObject({ layerId: upper, askedFor: false })
  })

  it('says so too when the act made the layer the one in hand first and selected after: a shape added on another layer, the walk to a finding', async () => {
    useUI.getState().setActiveLayer(upper)
    useUI.getState().select({ nodeIds: ['high'] })
    await actIsOver()
    expect(told).toEqual([{ layerId: upper, askedFor: false, reducedMotion: false }])
  })

  it('says an act about layers when the keys go away from the selected shape and come back to it', async () => {
    useUI.getState().select({ nodeIds: ['high'] })
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    useUI.getState().setActiveLayer(base)
    await actIsOver()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told.map((moment) => moment.askedFor)).toEqual([false, true, true])
  })

  it('says an act about layers for the keys after "Select all": the selection was made in an act before and spans the layers', async () => {
    useUI.getState().select({ nodeIds: ['low', 'high'] })
    await actIsOver()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    useUI.getState().setActiveLayer(base)
    await actIsOver()
    expect(told.map((moment) => moment.askedFor)).toEqual([true, true])
  })

  it('says an act about layers for the keys that go to a layer the selection came to stand on whole in an act before', async () => {
    useUI.getState().select({ nodeIds: ['low', 'high'] })
    await actIsOver()
    useUI.getState().select({ nodeIds: ['high'] })
    await actIsOver()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told).toEqual([{ layerId: upper, askedFor: true, reducedMotion: false }])
  })

  describe('when shapes are moved to another layer and take the layer in hand with them', () => {
    /** As "Move to the layer above" does it: the shapes first, then the layer in hand. */
    const move = async (id: string, layerId: string) => {
      useDoc.getState().moveNodesToLayer([id], layerId)
      useUI.getState().setActiveLayer(layerId)
      await actIsOver()
    }

    it('says the layer followed the selection, for a shape selected in the act before', async () => {
      useUI.getState().select({ nodeIds: ['low'] })
      await actIsOver()
      await move('low', upper)
      expect(told).toEqual([{ layerId: upper, askedFor: false, reducedMotion: false }])
    })

    it('says the same for a shape selected before the layer in hand last changed: one key, one answer', async () => {
      useUI.getState().select({ nodeIds: ['high'] })
      useUI.getState().setActiveLayer(upper)
      await actIsOver()
      await move('high', base)
      await move('high', upper)
      expect(told.map((moment) => moment.askedFor)).toEqual([false, false, false])
    })

    it('says an act about layers for the keys that follow, the moved shape still selected', async () => {
      useUI.getState().select({ nodeIds: ['low'] })
      await actIsOver()
      await move('low', upper)
      useUI.getState().setActiveLayer(base)
      await actIsOver()
      useUI.getState().setActiveLayer(upper)
      await actIsOver()
      expect(told.map((moment) => moment.askedFor)).toEqual([false, true, true])
    })
  })

  it('tells nothing while a picture is made or the stage is presented, and nothing once it stopped listening', async () => {
    useUI.setState({ exporting: true })
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    useUI.setState({ exporting: false, presenting: true })
    useUI.getState().setActiveLayer(base)
    await actIsOver()
    useUI.setState({ presenting: false })
    expect(told).toEqual([])
    stopListening()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told).toEqual([])
  })

  it('tells nothing of an act that was under way when the stage stopped following', async () => {
    useUI.getState().setActiveLayer(upper)
    stop()
    await actIsOver()
    expect(told).toEqual([])
  })
})

describe('an act that changed the document, told to whoever listens', () => {
  let stop: () => void
  let stopListening: () => void
  let told: ActOver[]
  let base: string

  beforeEach(() => {
    useDoc.getState().newDocument('acts')
    base = useDoc.getState().doc.layers[0].id
    useDoc.getState().addNode({ id: 'low', layerId: base })
    useUI.getState().clearSelection()
    useUI.getState().setActiveLayer(base)
    useUI.setState({ exporting: false, presenting: false })
    told = []
    stop = followActiveLayer(() => {})
    stopListening = onActOver((act) => told.push(act))
  })

  afterEach(() => {
    stopListening()
    stop()
    stopPulse()
  })

  it('tells one act for a command of three writes, with the document before the first and after the last', async () => {
    const before = useDoc.getState().doc
    useDoc.getState().begin()
    const upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    useDoc.getState().moveNodesToLayer(['low'], upper)
    useDoc.getState().updateLayer(upper, { name: 'Made' })
    useDoc.getState().commit()
    expect(told).toEqual([])
    await actIsOver()
    expect(told).toHaveLength(1)
    expect(told[0].before).toBe(before)
    expect(told[0].after).toBe(useDoc.getState().doc)
    expect(told[0].after.nodes.low.layerId).toBe(upper)
  })

  it('tells Undo and Redo, each as one act that finds the document as the act before it left it', async () => {
    useDoc.getState().addNode({ id: 'more', layerId: base })
    await actIsOver()
    useDoc.getState().undo()
    await actIsOver()
    useDoc.getState().redo()
    await actIsOver()
    expect(told).toHaveLength(3)
    expect(told[1].before).toBe(told[0].after)
    expect(told[1].after.nodes.more).toBeUndefined()
    expect(told[2].before).toBe(told[1].after)
    expect(told[2].after.nodes.more).toBeDefined()
  })

  it('tells nothing of an act that only selects, or only changes the layer in hand', async () => {
    const upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    await actIsOver()
    told.length = 0
    useUI.getState().select({ nodeIds: ['low'] })
    await actIsOver()
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(told).toEqual([])
  })

  it('tells the act before the moment of the layer in hand that the same act made', async () => {
    const order: string[] = []
    const stopActs = onActOver(() => order.push('act'))
    const stopMoments = onLayerInHand(() => order.push('layer in hand'))
    const upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
    useUI.getState().setActiveLayer(upper)
    await actIsOver()
    expect(order).toEqual(['act', 'layer in hand'])
    stopActs()
    stopMoments()
  })

  it('tells nothing once it stopped listening, and nothing of an act that was under way when the stage stopped following', async () => {
    stopListening()
    useDoc.getState().addNode({ id: 'more', layerId: base })
    await actIsOver()
    expect(told).toEqual([])
    stopListening = onActOver((act) => told.push(act))
    useDoc.getState().addNode({ id: 'last', layerId: base })
    stop()
    await actIsOver()
    expect(told).toEqual([])
  })
})
