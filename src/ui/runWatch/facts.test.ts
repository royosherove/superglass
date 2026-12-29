import { afterEach, describe, expect, it, vi } from 'vitest'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import type { RunFrame } from '../../factory/engine/types'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { stopFacts } from './facts'
import { arrivalsThere, madeRun, stopOf } from './testkit'

const made = madeRun(factoryDoc(lineWithReviewer().shapes, lineWithReviewer().connectors), scenario({ load: 'stream', clock: { lasts: DAY } }))
const stop = stopOf(made, arrivalsThere(made, 'reviewer')[0])
const cursor = { at: 'time', time: stop.time, glide: 0 } as const
const onStage = { time: stop.time, stations: new Map(), counts: {} } as unknown as RunFrame

const page = vi.hoisted(() => ({ stands: true, scope: '', reader: true }))
vi.mock('../../factory/breakStop', () => ({ runStandsAtStop: () => page.stands }))
vi.mock('../../factory', () => ({
  factoryGraph: () => made.graph,
  graphOfRun: () => made.graph,
  playhead: () => ({ time: stop.time, cursor }),
  runReader: () => (page.reader ? made.reader : null),
  stagePicture: () => onStage,
  stageScope: () => page.scope,
}))

/*
 * What the watch is handed at this moment: each value from its maker, on a page without a stage (the makers of
 * src/factory answer as a stopped run would have them).
 */
describe('the facts of a stop', () => {
  afterEach(() => {
    page.stands = true
    page.scope = ''
    page.reader = true
    useRunDebug.setState({ stopped: null })
    useDoc.setState({ doc: createDocument() })
  })

  it('are null with no stop, with no run on the stage, and a step after the stop', () => {
    expect(stopFacts()).toBeNull()
    useRunDebug.setState({ stopped: stop })
    expect(stopFacts()).not.toBeNull()
    page.stands = false
    expect(stopFacts()).toBeNull()
    page.stands = true
    page.reader = false
    expect(stopFacts()).toBeNull()
  })

  it('hand over the stop, the run’s reader, the drawing’s graph and the stage’s own picture while the stage shows the stop’s diagram', () => {
    useRunDebug.setState({ stopped: stop })
    expect(stopFacts()).toEqual({ stop, reader: made.reader, graph: made.graph, frame: onStage, inside: undefined })
    expect(stopFacts()?.frame).toBe(onStage)
  })

  it('read the picture of the stop’s diagram from the reader, at the playhead, while the stage shows another diagram', () => {
    useRunDebug.setState({ stopped: stop })
    page.scope = 'some-shape'
    const frame = stopFacts()?.frame
    expect(frame).not.toBe(onStage)
    expect(frame?.stations.get(stop.shape)).toEqual(made.reader.frameAt(cursor, { scope: stop.scope }).stations.get(stop.shape))
  })

  it('name the diagram inside the stopped shape, where it has one', () => {
    const doc = createDocument()
    const inside = { id: 'd1', name: 'Inside a reviewer', nodes: {}, edges: {}, layers: [] }
    useDoc.setState({ doc: { ...doc, nodes: { reviewer: { ...createNode({ id: 'reviewer', kind: 'box', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Reviewer' }), explodesTo: 'd1' } }, diagrams: { d1: inside } } as never })
    useRunDebug.setState({ stopped: stop })
    expect(stopFacts()?.inside).toBe('Inside a reviewer')
  })
})
