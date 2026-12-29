// @vitest-environment jsdom
import { act, createElement, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { hold } from '../../scene/stage/testing/laterPlace'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { LineSays } from '../lineCard/LineSays'
import { useDrawnForConnector, useDrawnForShape } from './drawnFor'
import { LineEnds } from './LineEnds'

/*
 * The drawing that a part of a card reads: every shape that the card names as the stage draws it, and the same
 * object while none of those is drawn another. Review has another name from Pilot on; Ticket is no neighbour of
 * it and joins none of its connectors.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const REVIEW = 'n_review'
const NEIGHBOUR = 'n_manual_deploy'
const FAR = 'n_ticket'
const LEAVES = 'e_review_manual_deploy'

let root: Root
let answers: ArchDocument[]

const show = (use: (id: ID) => ArchDocument, id: ID) => {
  const Reads = ({ of }: { of: ID }) => {
    answers.push(use(of))
    return null
  }
  return (of = id) => act(() => root.render(createElement(Reads, { of })))
}
const name = (id: ID) => answers.at(-1)?.nodes[id].label
const told = (id: ID, label: string) => act(() => wearOnStage(new Map([[id, { label }]])))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = phasesFixture()
  doc.nodes[REVIEW].later = [{ from: PILOT, label: 'Night desk' }]
  useDoc.getState().setDocument(doc)
  answers = []
  root = createRoot(document.createElement('div'))
})
afterEach(() => {
  act(() => root.unmount())
  wearOnStage(NOTHING_WORN)
  hold(null)
})

describe.each([
  ['a shape', useDrawnForShape, REVIEW],
  ['a connector', useDrawnForConnector, LEAVES],
])('the drawing for the card of %s', (_, use, id) => {
  it('is the document itself where the stage draws the file, and follows a phase and a step that change a shape it names', () => {
    show(use, id)()
    expect(answers).toEqual([useDoc.getState().doc])
    expect(answers[0]).toBe(useDoc.getState().doc)
    act(() => hold(PILOT))
    expect([answers.length, name(REVIEW)]).toEqual([2, 'Night desk'])
    told(NEIGHBOUR, 'By hand')
    expect([answers.length, name(REVIEW), name(NEIGHBOUR)]).toEqual([3, 'Night desk', 'By hand'])
  })

  it('draws nothing anew for a step and for a phase that change no shape it names', () => {
    show(use, id)()
    act(() => hold(TODAY))
    // The first phase takes connectors away from Review, and none from its connector to the deploy.
    const first = id === REVIEW ? 2 : 1
    told(FAR, 'A caller')
    told(FAR, 'Another caller')
    act(() => useUI.getState().holdPhase({ ...useUI.getState().phaseHolds! }))
    expect(answers).toHaveLength(first)
  })

  it('is drawn anew with the document, and answers for another item at once', () => {
    const render = show(use, id)
    render()
    told(FAR, 'A caller')
    act(() => useDoc.getState().setDocument({ ...useDoc.getState().doc, name: 'Another name' }))
    expect(answers.at(-1)?.name).toBe('Another name')
    expect(name(FAR)).toBe('A caller')
    const before = answers.length
    render(id === REVIEW ? 'n_build' : 'e_ticket_build')
    told(FAR, 'Another caller')
    expect(answers.length).toBeGreaterThan(before + 1)
    expect(name(FAR)).toBe('Another caller')
  })
})

it('the drawing for the card of a shape has the connectors that the phase has, and is drawn anew only where one of the shape’s own comes or goes', () => {
  const at = (id: ID) => Object.keys(answers.at(-1)!.edges).includes(id)
  show(useDrawnForShape, 'n_ticket')()
  act(() => hold(TODAY))
  act(() => hold(PILOT))
  expect(answers).toHaveLength(1)

  show(useDrawnForShape, REVIEW)()
  expect([at('e_build_review'), at('e_reviewer_agent_review')]).toEqual([false, true])
  act(() => hold(TODAY))
  expect([at('e_build_review'), at('e_reviewer_agent_review')]).toEqual([true, false])
  expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(8)
})

it('the parts of a connector’s card are drawn once for its two shapes, however many other shapes the steps of a story turn', () => {
  const drawn = vi.fn()
  act(() => root.render(createElement(Profiler, { id: 'card', onRender: drawn }, createElement(LineSays, { connector: LEAVES }), createElement(LineEnds, { connector: LEAVES, by: 'pointer' }))))
  const first = drawn.mock.calls.length
  told(FAR, 'A caller')
  told('n_production', 'Live')
  expect(drawn).toHaveBeenCalledTimes(first)
  told(REVIEW, 'Held')
  expect(drawn.mock.calls.length).toBeGreaterThan(first)
})
