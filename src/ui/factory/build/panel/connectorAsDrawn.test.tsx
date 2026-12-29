// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../../../model/phasesFixture'
import type { ID } from '../../../../model/types'
import { hold } from '../../../../scene/stage/testing/laterPlace'
import { useDoc } from '../../../../store/docStore'
import { wearOnStage } from '../../../../store/shapeOnStage'
import { ConnectorQuick } from '../quick/ConnectorQuick'
import { ConnectorRunSections } from './ConnectorRunSections'

/*
 * What the Design tab says under "This is" names the two shapes of the connector as the stage draws them. The
 * control itself shows and writes the connector of the file, whatever phase is shown. The drawing of three
 * phases, in which Review is a database named "Night desk" from Pilot on.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const REVIEW = 'n_review'
const LEAVES = 'e_review_manual_deploy'
const ARRIVES = 'e_reviewer_agent_review'

let host: HTMLDivElement
let root: Root

const sentence = () => host.querySelector('.bc-sentence')?.textContent
const lit = () => host.querySelector('[role="radiogroup"][aria-label="This is"] [aria-checked="true"]')?.textContent
const press = (phase: ID | null) => act(() => hold(phase))
const show = (edgeId: ID) => act(() => root.render(<ConnectorRunSections edgeIds={[edgeId]} />))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = phasesFixture()
  doc.nodes[REVIEW].later = [{ from: PILOT, concept: 'database', label: 'Night\ndesk' }]
  doc.edges[LEAVES].factory = { role: 'call' }
  doc.edges[ARRIVES].factory = { role: 'flow' }
  act(() => useDoc.getState().setDocument(doc))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => wearOnStage(new Map()))
  press(null)
})

describe('the line under "This is"', () => {
  it('names the shapes as the phase that is shown draws them, and turns at a press on another', () => {
    show(ARRIVES)
    expect(sentence()).toBe('A hand-off: the work travels on to Review.')
    press(PILOT)
    expect(sentence()).toBe('A hand-off: the work travels on to Night desk.')
    press(TODAY)
    expect(sentence()).toBe('A hand-off: the work travels on to Review.')
  })

  it('names them as the step of a told story draws them', () => {
    show(LEAVES)
    act(() => wearOnStage(new Map([[REVIEW, { label: 'Second look' }], ['n_manual_deploy', { label: 'By hand' }]])))
    expect(sentence()).toBe('A call: Second look asks By hand and waits for the answer. The work stays at Second look.')
  })

  it('so do the tips of the four pictures on the floating toolbar', () => {
    act(() => root.render(<ConnectorQuick edgeIds={[ARRIVES]} opens="above" />))
    press(PILOT)
    const tips = [...host.querySelectorAll('[role="radiogroup"][aria-label="This is"] [role="radio"]')].map((one) => one.getAttribute('title') ?? one.getAttribute('aria-label') ?? '')
    expect(tips.some((tip) => tip.includes('Night desk'))).toBe(true)
    expect(tips.some((tip) => /\bReview\b/.test(tip))).toBe(false)
  })
})

describe('the control "This is"', () => {
  it('shows what the connector of the file is, and a press writes there', () => {
    show(LEAVES)
    const before = lit()
    press(PILOT)
    expect(lit()).toBe(before)
    const uses = [...host.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="This is"] [role="radio"]')][2]
    act(() => uses.click())
    const { doc } = useDoc.getState()
    expect(doc.edges[LEAVES].factory?.role).toBe('uses')
    expect([doc.nodes[REVIEW].label, doc.nodes[REVIEW].concept]).toEqual(['Review', 'reviewer'])
  })
})
