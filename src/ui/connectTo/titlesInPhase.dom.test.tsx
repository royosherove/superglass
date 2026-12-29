// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { doc, resetApp } from '../../commands/defs/testkit'
import { createEdge } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { moveShapesInto } from '../moveInto/door'
import MoveIntoBody from '../moveInto/MoveIntoBody'
import { targetsFor, warningFor } from '../moveInto/targets'
import { dialogTitle as moveTitle } from '../moveInto/words'
import { asked } from './asks'
import { connectTo } from './commands'
import ConnectToBody from './ConnectToBody'

/*
 * The dialogs that list the shapes of the drawing to connect to, to loop to and to move into, while a phase that
 * draws a shape by another name is in hand: the title, the rows and why a row cannot be chosen all say the name
 * that is drawn. What a dialog does goes to the shape of the file.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const REVIEW = FIXTURE_TURNED.shape
let other: ID
let third: ID
let root: Root | null = null
let host: HTMLDivElement

const hold = (phase: ID): void => {
  const { shapes, gone } = thereIn(doc(), phase, null)
  useUI.getState().holdPhase({ phase, shapes, gone })
}
const barredWhy = (ask: 'connectTo' | 'loopTo', from: ID, to: ID): string | undefined => asked(ask, doc(), doc().nodes[from], false)?.listing.barred.get(to)?.why
const lastSaid = (): string | undefined => useUI.getState().toasts.at(-1)?.message
const titleOf = (body: React.ReactElement): string | null | undefined => {
  root = createRoot(host)
  act(() => root!.render(body))
  return document.querySelector('.connect-to__title')?.textContent
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  const drawing = phasesFixtureTurned()
  const shape = drawing.nodes[REVIEW]
  shape.label = 'Review'
  shape.later = [{ from: FIXTURE_PHASES.pilot, label: 'Second look' }]
  const others = Object.values(drawing.nodes).filter(({ id, phase, until, layerId }) => id !== REVIEW && !phase && !until && layerId === shape.layerId)
  other = others[0].id
  third = others[1].id
  drawing.edges = { there: createEdge({ id: 'there', source: other, target: REVIEW }), back: createEdge({ id: 'back', source: REVIEW, target: other }), on: createEdge({ id: 'on', source: REVIEW, target: third }) }
  resetApp(drawing)
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  host.remove()
  useUI.getState().holdPhase(null)
})

describe('the dialogs under a phase that draws a shape by another name', () => {
  it('call the shape in hand by the name that is drawn in their titles, and by the name of the file in an earlier phase', () => {
    for (const [phase, name] of [[FIXTURE_PHASES.today, 'Review'], [FIXTURE_PHASES.pilot, 'Second look']] as const) {
      hold(phase)
      for (const ask of ['connectTo', 'loopTo'] as const) expect(asked(ask, doc(), doc().nodes[REVIEW], false)?.title).toContain(name)
    }
  })

  it('say why a shape cannot be chosen by the names that are drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(barredWhy('connectTo', other, REVIEW)).toContain('Second look')
    expect(barredWhy('connectTo', REVIEW, other)).toContain('Second look')
    useDoc.getState().updateNode(REVIEW, { locked: true })
    expect(targetsFor(doc(), [other]).barred.get(REVIEW)?.why).toMatch(/^Second look is locked/)
  })

  it('warn of a move by the name that is drawn', () => {
    // A connector that waits for an outcome which nothing moved inside ends with: the warning names the shape it leaves.
    useDoc.getState().updateEdge('on', { factory: { on: 'gaveUp' } })
    expect(warningFor(doc(), [other], REVIEW)).toContain('that leaves Review will')
    hold(FIXTURE_PHASES.pilot)
    expect(warningFor(doc(), [other], REVIEW)).toContain('that leaves Second look will')
  })

  it('turn their titles with the phase while they are open', () => {
    act(() => useUI.getState().select({ nodeIds: [REVIEW], edgeIds: [] }))
    const title = () => document.querySelector('.connect-to__title')?.textContent
    expect(titleOf(<MoveIntoBody />)).toBe(moveTitle(['Review']))
    act(() => hold(FIXTURE_PHASES.pilot))
    expect(title()).toBe(moveTitle(['Second look']))
    act(() => root!.unmount())
    expect(titleOf(<ConnectToBody ask="connectTo" />)).toContain('Second look')
    act(() => hold(FIXTURE_PHASES.today))
    expect(title()).toContain('Review')
  })

  it('say what was connected by the names that are drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    connectTo(third, REVIEW)
    expect(lastSaid()).toContain('to Second look')
    expect(Object.values(doc().edges).filter(({ source, target }) => source.nodeId === third && target.nodeId === REVIEW)).toHaveLength(1)
  })

  it('say what was moved, and where, by the names that are drawn, and leave the names of the file', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(moveShapesInto([other], REVIEW)).toBe(true)
    expect(lastSaid()).toContain('inside Second look and moved')
    expect(doc().nodes[REVIEW].label).toBe('Review')
  })

  it('call a shape that was moved by the name that is drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(moveShapesInto([REVIEW], third)).toBe(true)
    expect(lastSaid()).toContain('moved Second look into it')
  })

  it('leave the drawing as it was until something is chosen', () => {
    const before = doc()
    hold(FIXTURE_PHASES.pilot)
    asked('connectTo', doc(), doc().nodes[REVIEW], false)
    targetsFor(doc(), [other])
    expect(doc()).toBe(before)
  })
})
