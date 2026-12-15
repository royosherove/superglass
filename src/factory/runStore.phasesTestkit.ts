import { docAsOf } from '../model/phases'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { factoryDoc } from './engine/testkit'

/*
 * A drawing of two phases for the rows of a run where a phase holds the stage: a source, a step, a shape with a
 * diagram inside, and a last shape. The last shape, the connector to it, and the second shape inside with its
 * connector come in with the second phase.
 */

export const TODAY = 'today'
export const NEXT = 'next'
/** The stations and connectors that are there from the second phase on, as a run names them. */
export const LATER = ['late', 'toLate', 'w/in2', 'w/i1']

export function twoPhases(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'src', role: 'source', by: 'system' }, { id: 'mid', takes: 5 }, { id: 'w', inside: 'in' }, { id: 'late', takes: 30 }],
    [
      { id: 'toMid', from: 'src', to: 'mid' },
      { id: 'toW', from: 'mid', to: 'w' },
      { id: 'toLate', from: 'w', to: 'late' },
    ],
    { in: { shapes: [{ id: 'in1', takes: 10 }, { id: 'in2', takes: 20 }], connectors: [{ id: 'i1', from: 'in1', to: 'in2' }] } },
  )
  doc.phases = [
    { id: TODAY, name: 'Today' },
    { id: NEXT, name: 'Next' },
  ]
  doc.nodes.late.phase = NEXT
  doc.edges.toLate.phase = NEXT
  doc.diagrams!.in.nodes.in2.phase = NEXT
  doc.diagrams!.in.edges.i1.phase = NEXT
  return doc
}

/** A phase holds the stage, as the views that show a phase make it hold; null: all phases at once. */
export function hold(phase: ID | null): void {
  const { doc } = useDoc.getState()
  useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(doc, phase).nodes), gone: [] })
}
