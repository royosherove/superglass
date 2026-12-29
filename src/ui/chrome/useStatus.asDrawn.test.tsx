// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { createDocument, createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { useVisuals } from '../../scene/interaction/visuals'
import type { HomeLoopDraftShown } from '../../scene/interaction/visuals'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { useContextHint } from './useStatus'

/*
 * What the status line calls a shape while a loop is dragged to it, while a loop is picked and while another
 * shape is armed: the name that the stage draws, also where the phase or the step changes while the line stands.
 */

let drawn = 0
function Says() {
  drawn++
  return <output>{useContextHint()}</output>
}

let page: ReturnType<typeof placeInPage>
const says = (): string => page.host.textContent ?? ''

/** A loop is dragged out of "Ticket", with the pointer over "Review". */
const drag = (over: Partial<HomeLoopDraftShown['over'] & object> = {}): void =>
  act(() => {
    useUI.setState({ gesture: 'homeLoop' })
    useVisuals.setState({ homeLoopDraft: { homeId: 'ticket', over: { endId: 'review', why: null, ...over }, drawn: null } })
  })

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const made = createDocument('test')
  const layerId = made.groundLayerId
  made.nodes.ticket = createNode({ id: 'ticket', layerId, x: -200, z: 0, label: 'Ticket' })
  made.nodes.review = createNode({ id: 'review', layerId, x: 200, z: 0, label: 'Review' })
  useDoc.getState().setDocument(made)
  useUI.setState({ viewMode: '2d', tool: 'select', selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null, gesture: null, editing: null, placing: null, toasts: [] })
  page = placeInPage()
  act(() => page.root.render(<Says />))
})

afterEach(() => {
  act(() => {
    useVisuals.setState({ homeLoopDraft: null, connection: null })
    useUI.setState({ gesture: null, pickedHomeLoopId: null })
    drawnAsFile()
  })
  takeOutOfPage(page)
})

it('while a loop is dragged onto a shape the line says the name that the phase draws, and the name that a step of a story gives it', () => {
  drag()
  expect(says()).toBe('Release to make the loop to "Review". Esc cancels.')
  act(() => showLaterNames({ review: 'Second look' }))
  expect(says()).toBe('Release to make the loop to "Second look". Esc cancels.')
  act(() => wearNames({ review: 'Look at noon' }))
  expect(says()).toBe('Release to make the loop to "Look at noon". Esc cancels.')
  act(drawnAsFile)
  expect(says()).toBe('Release to make the loop to "Review". Esc cancels.')
})

it('the reason that no loop is made there names both shapes so', () => {
  act(() => showLaterNames({ ticket: 'Order', review: 'Second look' }))
  drag({ why: 'taken' })
  expect(says()).toBe('There is already a loop from "Order" to "Second look". Esc cancels.')
})

it('a picked loop is said by the two names that are drawn', () => {
  act(() => {
    const id = useDoc.getState().addHomeLoop({ home: 'ticket', end: 'review' })
    useUI.getState().pickHomeLoop(id)
  })
  expect(homeLoopsOf(useDoc.getState().doc)).toHaveLength(1)
  expect(says()).toMatch(/^Loop from "Ticket" to "Review"\./)
  act(() => showLaterNames({ review: 'Second look' }))
  expect(says()).toMatch(/^Loop from "Ticket" to "Second look"\./)
})

it('while a connector is drawn over a zone the line says the name that a step of a story gives the zone', () => {
  act(() => {
    useDoc.getState().apply((draft) => {
      draft.nodes.yard = createNode({ id: 'yard', kind: 'zone', layerId: draft.groundLayerId, x: 0, z: 300, label: 'Yard' })
    })
    useUI.setState({ gesture: 'connect' })
    useVisuals.setState({ connection: { sourceId: 'ticket', targetId: 'yard', from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } } })
  })
  expect(says()).toBe('Release to connect to "Yard". Esc cancels.')
  act(() => wearNames({ yard: 'Night yard' }))
  expect(says()).toBe('Release to connect to "Night yard". Esc cancels.')
  act(drawnAsFile)
  expect(says()).toBe('Release to connect to "Yard". Esc cancels.')
})

it('the line is not drawn again while the pointer stays on the shape and nothing turned', () => {
  act(() => showLaterNames({ review: 'Second look' }))
  drag()
  const before = drawn
  act(() => useVisuals.setState((state) => ({ homeLoopDraft: { ...state.homeLoopDraft!, over: { endId: 'review', why: null } } })))
  expect(drawn).toBe(before)
})

it('while a shape is armed the line names the shape that Enter joins it to by the name that is drawn', () => {
  act(() => useUI.setState({ appMode: 'factory', activeLayerId: useDoc.getState().doc.groundLayerId, tool: 'place', placing: { concept: 'agent' }, selection: { nodeIds: ['review'], edgeIds: [] } }))
  expect(says()).toContain('after Review, joined')
  act(() => showLaterNames({ review: 'Second look' }))
  expect(says()).toContain('after Second look, joined')
  act(() => wearNames({ review: 'Look at noon' }))
  expect(says()).toContain('after Look at noon, joined')
  act(() => useUI.setState({ tool: 'select', placing: null }))
})
