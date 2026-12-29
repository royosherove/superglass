// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectWhereTheyStand } from '../../commands/context'
import { doc, resetApp } from '../../commands/defs/testkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createEdge } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { StageStatus } from './StageStatus'

/*
 * What a screen reader hears of a selected shape, and of a connector at it, while a phase that gives the shape
 * another name is in hand or a step of a story does: the name that the stage draws.
 */

const REVIEW = FIXTURE_TURNED.shape
let host: HTMLDivElement
let root: Root

const heard = (): string | null => host.querySelector('[data-testid="stage-status"]')?.textContent ?? null
/** A second passes: longer than the region waits for the changes of one action. */
const settle = (): void => act(() => void vi.advanceTimersByTime(1000))
const hold = (phase: ID): void => {
  const { shapes, gone } = thereIn(doc(), phase, null)
  act(() => useUI.getState().holdPhase({ phase, shapes, gone }))
  settle()
}
const press = (nodeIds: ID[], edgeIds: ID[] = []): string | null => {
  act(() => (nodeIds.length > 0 ? selectWhereTheyStand(nodeIds) : useUI.getState().select({ nodeIds, edgeIds })))
  settle()
  return heard()
}

beforeEach(() => {
  vi.useFakeTimers()
  const drawing = phasesFixtureTurned()
  const shape = drawing.nodes[REVIEW]
  shape.label = 'Review'
  shape.later = [{ from: FIXTURE_PHASES.pilot, label: 'Second look' }]
  drawing.edges.line = createEdge({ id: 'line', source: REVIEW, target: Object.keys(drawing.nodes).find((id) => id !== REVIEW)! })
  resetApp(drawing)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<StageStatus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  wearOnStage(NOTHING_WORN)
  useUI.getState().holdPhase(null)
  vi.useRealTimers()
})

it('says a selected shape, and a connector at it, by the name that the phase in hand draws', () => {
  expect(press([REVIEW])).toMatch(/^Review, .+, selected$/)
  press([])
  hold(FIXTURE_PHASES.pilot)
  expect(press([REVIEW])).toMatch(/^Second look, .+, selected$/)
  expect(press([], ['line'])).toMatch(/^Connector from Second look to /)
})

it('says nothing again of the shape that stays selected while another phase is taken in hand', () => {
  hold(FIXTURE_PHASES.today)
  const before = press([REVIEW])
  hold(FIXTURE_PHASES.pilot)
  expect(heard()).toBe(before)
})

it('says a selected shape by the name that a step of a story gives it', () => {
  wearOnStage(new Map([[REVIEW, { label: 'Held for a check' }]]))
  expect(press([REVIEW])).toMatch(/^Held for a check, .+, selected$/)
})
