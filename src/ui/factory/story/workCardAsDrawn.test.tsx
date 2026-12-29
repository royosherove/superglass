// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pickScenario, useRun } from '../../../factory'
import { ticketToPr, toldTicketSteps } from '../../../factory/engine/testcases'
import { factoryDoc } from '../../../factory/engine/testkit'
import { docAsOf } from '../../../model/phases'
import type { ArchDocument, StepLook } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { goToStep } from './actions'
import { nextStepNow } from './nextStepNow'
import { useStory } from './store'
import { WorkCard } from './WorkCard'

/*
 * The card of the piece of work calls each shape by the name that the stage draws at that step: the name of the
 * file, the one that a step of the story gives it, or the one that the phase shown gives it. The drawing is the
 * engine's fixture "ticket to PR"; its work rests at "agent" after the first step.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
startStoreSync()

const LATER = 'p_later'
let host: HTMLDivElement
let root: Root

const now = () => host.querySelector('[data-testid="work-now"]')?.textContent
const ways = () => [...host.querySelectorAll('[data-testid="work-ask"] .k-btn__label')].map((label) => label.textContent)

/** The fixture on the stage with the first `told` steps of its story, the looks that these steps give, and what `edit` does to the drawing. */
function tell(looks: Record<number, StepLook[]>, told = toldTicketSteps.length, edit: (doc: ArchDocument) => void = () => {}): void {
  const { shapes, connectors } = ticketToPr()
  const doc = factoryDoc(shapes, connectors)
  doc.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  edit(doc)
  act(() => {
    useDoc.getState().setDocument(doc)
    const steps = toldTicketSteps.slice(0, told).map((step, at) => ({ ...step, ...(looks[at] ? { looks: looks[at] } : {}) }))
    pickScenario(useDoc.getState().addScenario({ name: 'A ticket', starts: [{ at: { node: 'ticket' }, when: 0 }], steps }))
    goToStep(-1)
  })
  act(() => root.render(<WorkCard />))
}

const showPhase = (phase: string | null) =>
  act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(useDoc.getState().doc, phase).nodes), gone: [] }))

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, selection: { nodeIds: [], edgeIds: [] }, exporting: false, sidePanel: 'design' })
  useRun.setState({ speed: 1, motion: 'beats' })
  useStory.setState({ recording: false, asking: null, asked: null, focus: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  showPhase(null)
})

describe('where the work rests', () => {
  it('is said by the name that a step gave the shape, from that step on and not before it', () => {
    tell({ 1: [{ node: 'agent', label: 'Second\nlook' }] })
    act(() => goToStep(0))
    expect(now()).toBe('task, at agent')
    act(() => goToStep(1))
    expect(now()).toBe('task, at Second look')
    act(() => goToStep(2))
    expect(now()).toBe('task, at Second look')
    act(() => goToStep(0))
    expect(now()).toBe('task, at agent')
  })

  it('is said by the name as drawn again where a later step says so, and at the next step where the look was for one step', () => {
    tell({ 0: [{ node: 'agent', label: 'Second look' }], 1: [{ node: 'agent', asDrawn: true }], 2: [{ node: 'agent', label: 'For now', forThisStep: true }] })
    const said = [0, 1, 2, 3].map((step) => {
      act(() => goToStep(step))
      return now()
    })
    expect(said).toEqual(['Second look', 'agent', 'For now', 'agent'].map((name) => `task, at ${name}`))
  })

  it('is said by the name of the phase that is shown, and by the name of the step over it', () => {
    tell({ 1: [{ node: 'agent', label: 'Second look' }] }, undefined, (doc) => {
      doc.nodes.agent.later = [{ from: LATER, label: 'Night agent' }]
    })
    showPhase(LATER)
    act(() => goToStep(0))
    expect(now()).toBe('task, at Night agent')
    act(() => goToStep(1))
    expect(now()).toBe('task, at Second look')
  })
})

describe('the question where the work goes', () => {
  /** The story ends at the CI, from which the work can go to two shapes. */
  const TO_THE_CI = 7
  const ask = () => act(() => useStory.setState({ asked: nextStepNow() }))

  it('names each shape as the stage draws it at the step that stands, on the card and on the rows of the tab alike', () => {
    tell({ 6: [{ node: 'agent', label: 'Second look' }] }, TO_THE_CI)
    act(() => goToStep(TO_THE_CI - 1))
    ask()
    expect(ways().some((way) => way?.startsWith('Second look'))).toBe(true)
    expect(ways().some((way) => way?.startsWith('agent'))).toBe(false)
    expect(nextStepNow().rows.slice(0, ways().length).map((row) => row.name)).toEqual(ways())
  })

  it('names the shape that the work is at so too, and stands for as long as no name changes', () => {
    tell({ 6: [{ node: 'ci', label: 'Night checks' }] }, TO_THE_CI)
    act(() => goToStep(0))
    expect(nextStepNow().line).toBe('From ci the work can go to:')
    act(() => goToStep(TO_THE_CI - 1))
    expect(nextStepNow().line).toBe('From Night checks the work can go to:')
    expect(nextStepNow()).toBe(nextStepNow())
  })

  it('names them by the phase that is shown, and by the file with none', () => {
    tell({}, TO_THE_CI, (doc) => {
      doc.nodes.agent.later = [{ from: LATER, label: 'Night agent' }]
    })
    act(() => goToStep(TO_THE_CI - 1))
    const { rows } = nextStepNow()
    showPhase(LATER)
    ask()
    expect(ways().some((way) => way?.startsWith('Night agent'))).toBe(true)
    // The ways are the same ways: a row that is ringed stays the row it was.
    expect(nextStepNow().rows.map((row) => row.way)).toEqual(rows.map((row) => row.way))
    expect(nextStepNow().rows[0].way).toBe(rows[0].way)
    showPhase(null)
    expect(nextStepNow().rows.map((row) => row.name)).toEqual(rows.map((row) => row.name))
  })
})
