// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { moreOf } from '../../factory/words/leanLines'
import { createEdge } from '../../model/defaults'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { PlaceLine } from './PlaceLine'
import { ToolLine } from './ToolLine'

/*
 * What the simple UI calls the pressed shape and the pressed connector while a phase gives the shape another
 * name, and while a step of a story does: the line above the drawing and the head of “More” of what is pressed
 * say the name that the stage draws. A rename still goes to the shape of the file.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const REVIEW = FIXTURE_TURNED.shape
let page: { host: HTMLDivElement; root: Root }

/** A press on a phase: the app's own hold, which came with its commands, takes it in hand. */
const hold = (phase: ID): void => act(() => useUI.getState().showPhase(phase))
const select = (nodeIds: ID[], edgeIds: ID[] = []) => act(() => useUI.getState().select({ nodeIds, edgeIds }))
const line = () => page.host.querySelector('.lean-place__counts')?.textContent
/** The head of the list that “More” of what is pressed opens: opened by a press, read, and put away by Esc. */
function headOfMore(): string | null | undefined {
  const more = [...page.host.querySelectorAll<HTMLElement>('[data-testid="lean-pressed"] button')].at(-1)!
  act(() => void more.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  const head = document.querySelector('.k-menu .k-menu__heading')?.textContent
  act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
  return head
}

beforeEach(() => {
  localStorage.clear()
  const drawing = phasesFixtureTurned()
  const shape = drawing.nodes[REVIEW]
  shape.label = 'Review'
  shape.later = [{ from: FIXTURE_PHASES.pilot, label: 'Second look' }]
  const other = Object.values(drawing.nodes).find(({ id }) => id !== REVIEW)!
  other.label = 'Ledger'
  drawing.edges.line = createEdge({ id: 'line', source: REVIEW, target: other.id })
  resetApp(drawing)
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, exporting: false, gesture: null, editing: null, diagramTransition: null, toasts: [] })
  startShell('lean')
  folderHasCome()
  Element.prototype.scrollIntoView = () => {}
  page = placeInPage()
  act(() =>
    page.root.render(
      <>
        <PlaceLine />
        <ToolLine />
      </>,
    ),
  )
})

afterEach(() => {
  takeOutOfPage(page)
  wearOnStage(NOTHING_WORN)
  useUI.getState().showPhase(null)
  startShell(null)
  asWhereNoFolderCame()
})

describe('what the simple UI calls what is pressed', () => {
  it('is the name that the phase in hand draws, and turns with a press on another phase', () => {
    select([REVIEW])
    expect(line()).toMatch(/^“Review”/)
    hold(FIXTURE_PHASES.pilot)
    expect(line()).toMatch(/^“Second look”/)
    expect(headOfMore()).toBe(moreOf('Second look'))
    hold(FIXTURE_PHASES.today)
    expect(line()).toMatch(/^“Review”/)
    expect(headOfMore()).toBe(moreOf('Review'))
  })

  it('names a pressed connector by its two ends as they are drawn', () => {
    select([], ['line'])
    expect(headOfMore()).toBe(moreOf('Review to Ledger'))
    hold(FIXTURE_PHASES.pilot)
    expect(headOfMore()).toBe(moreOf('Second look to Ledger'))
  })

  it('is the name that a step of a story gives, for as long as it does', () => {
    select([REVIEW])
    act(() => wearOnStage(new Map([[REVIEW, { label: 'Held for a check' }]])))
    expect([line()?.startsWith('“Held for a check”'), headOfMore()]).toEqual([true, moreOf('Held for a check')])
    act(() => wearOnStage(NOTHING_WORN))
    expect(line()).toMatch(/^“Review”/)
  })

  it('leaves the drawing as it was', () => {
    const before = useDoc.getState().doc
    hold(FIXTURE_PHASES.pilot)
    select([REVIEW])
    headOfMore()
    expect(useDoc.getState().doc).toBe(before)
  })
})
