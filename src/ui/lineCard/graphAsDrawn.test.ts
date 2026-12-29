import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { engine, factoryGraph } from '../../factory'
import { factoryDoc } from '../../factory/engine/testkit'
import { docAsOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { graphAsDrawn } from './graphAsDrawn'

/* The graph of the engine by the names that the stage draws: in the open diagram, in every copy of it, and in the diagrams that are not open. */

const LATER = 'p_later'

/** Two shapes of the main diagram open one inner diagram, with a step in it; each shape but "Quiet" has another name from the later phase on. */
function twoDoors(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'start', role: 'source', by: 'system', makes: 'task', label: 'Start' },
      { id: 'east', by: 'code', takes: 5, label: 'East' },
      { id: 'west', by: 'code', takes: 5, label: 'West' },
      { id: 'quiet', by: 'code', takes: 5, label: 'Quiet' },
    ],
    [
      { id: 'e1', from: 'start', to: 'east' },
      { id: 'e2', from: 'east', to: 'west' },
      { id: 'e3', from: 'west', to: 'quiet' },
    ],
  )
  const step = { ...structuredClone(doc.nodes.quiet), id: 'step', label: 'Step', layerId: 'l_in' }
  doc.diagrams = { inner: { id: 'inner', name: 'Inside', layers: [{ ...doc.layers[0], id: 'l_in' }], groundLayerId: 'l_in', nodes: { step }, edges: {}, views: [] } }
  doc.nodes.east.explodesTo = 'inner'
  doc.nodes.west.explodesTo = 'inner'
  doc.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  for (const shape of [doc.nodes.east, doc.nodes.west, step]) shape.later = [{ from: LATER, label: `New ${shape.label.toLowerCase()}` }]
  return doc
}

const showPhase = (phase: ID | null) =>
  useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(useDoc.getState().doc, phase).nodes), gone: [] })
const names = () => Object.fromEntries([...graphAsDrawn(factoryGraph()).stations].map(([id, station]) => [id, station.label]))
const OF_FILE = { start: 'Start', east: 'East', west: 'West', quiet: 'Quiet', 'east/step': 'Step', 'west/step': 'Step' }
const OF_PHASE = { start: 'Start', east: 'New east', west: 'New west', quiet: 'Quiet', 'east/step': 'New step', 'west/step': 'New step' }

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  useDoc.getState().setDocument(twoDoors())
})
afterEach(() => showPhase(null))

describe('the graph as drawn', () => {
  it('is the graph itself with no phase in hand, and in a phase that gives no shape another name', () => {
    expect(graphAsDrawn(factoryGraph())).toBe(factoryGraph())
    expect(names()).toEqual(OF_FILE)
    showPhase('p_first')
    expect(graphAsDrawn(factoryGraph())).toBe(factoryGraph())
  })

  it('names the shapes of the diagram inside a shape by the phase, while the main diagram is open', () => {
    showPhase(LATER)
    expect(names()).toEqual(OF_PHASE)
  })

  it.each(['east', 'west'])('names both copies of an inner diagram that is open through "%s"', (door) => {
    useDoc.getState().enterDiagram(door)
    expect(useDoc.getState().doc.openDiagramId).toBe('inner')
    expect(names()).toEqual(OF_FILE)
    showPhase(LATER)
    expect(names()).toEqual(OF_PHASE)
  })

  it('names the shapes of a diagram that is read as if it were the main one', () => {
    useDoc.getState().enterDiagram('west')
    showPhase(LATER)
    const alone = engine.readFactory(useDoc.getState().doc, { root: 'inner' })
    expect(graphAsDrawn(alone).stations.get('step')?.label).toBe('New step')
  })

  it('answers the same object while the drawing and the phase stand, for two graphs asked in turn', () => {
    showPhase(LATER)
    const [graph, other] = [factoryGraph(), engine.readFactory(useDoc.getState().doc)]
    const [first, second] = [graphAsDrawn(graph), graphAsDrawn(other)]
    expect(graphAsDrawn(graph)).toBe(first)
    expect(graphAsDrawn(other)).toBe(second)
    expect(first.links).toBe(graph.links)
  })
})
