import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { docAsOf } from '../model/phases'
import type { ID } from '../model/types'
import { docOnStage } from './docOnStage'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/*
 * The drawing as the stage shows it. A line of three shapes in two phases: the last shape and the connector to
 * it come in with the second phase.
 */

const doc = () => useDoc.getState().doc
let first: ID
let second: ID
let early: ID[]
let late: ID

beforeEach(() => {
  const store = useDoc.getState()
  store.newDocument('Two phases')
  const layerId = doc().layers[0].id
  const [a, b, c] = [0, 200, 400].map((x) => store.addNode({ layerId, x }))
  store.addEdge({ source: a, target: b })
  const toLate = store.addEdge({ source: b, target: c })!
  const made = store.setPhases([{ name: 'Today' }, { name: 'Next' }])
  if (!made.ok) throw new Error(made.why)
  ;[first, second] = made.ids
  store.setPhaseOf({ nodes: [c], edges: [toLate] }, { phase: second })
  early = [a, b]
  late = c
})

afterEach(() => useUI.getState().holdPhase(null))

const hold = (phase: ID, shapes: ID[]): void => useUI.getState().holdPhase({ phase, shapes, gone: [] })

describe('the drawing as the stage shows it', () => {
  it('is the document itself where no phase holds the stage', () => {
    expect(docOnStage(doc())).toBe(doc())
  })

  it('is the drawing as of the phase that holds the stage: what comes in later is not in it', () => {
    hold(first, early)
    expect(Object.keys(docOnStage(doc()).nodes)).toEqual(early)
    expect(Object.keys(docOnStage(doc()).edges)).toHaveLength(1)
    expect(docOnStage(doc())).toEqual(docAsOf(doc(), first))
    hold(second, [...early, late])
    expect(Object.keys(docOnStage(doc()).nodes)).toEqual([...early, late])
  })

  it('answers the same object for the same document and phase, and another when either changes', () => {
    hold(first, early)
    const asked = docOnStage(doc())
    expect(docOnStage(doc())).toBe(asked)
    // The stage is told again of the same phase (a mark changed elsewhere): still the same answer.
    hold(first, early)
    expect(docOnStage(doc())).toBe(asked)
    hold(second, [...early, late])
    expect(docOnStage(doc())).not.toBe(asked)
    hold(first, early)
    useDoc.getState().updateNode(early[0], { label: 'Renamed' })
    expect(docOnStage(doc())).not.toBe(asked)
    expect(docOnStage(doc()).nodes[early[0]].label).toBe('Renamed')
  })
})
