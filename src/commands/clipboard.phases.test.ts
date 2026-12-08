// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { thereIn } from '../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { clearClipboard, copySelection, cutSelection, duplicateSelection, pasteText } from './clipboard'
import { doc, edge, node, resetApp, select, ui } from './defs/testkit'

/**
 * A copy is a way of adding a shape: made while a later phase is in hand it comes in with that phase, as a shape
 * drawn then does, and the phases before are drawn as they were. Cut then Paste is a move: what was taken out
 * comes back in every phase it was in.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const takeInHand = (phase: ID | null) => useDoc.getState().setPhaseForNew(phase)
/** What is drawn as of the first phase, in the drawing that is open. */
const today = () => thereIn(doc(), TODAY, null)
/** The shapes a Paste or a Duplicate just made: it leaves them selected. */
const made = (): NodeItem[] => ui().selection.nodeIds.map(node)
const madeConnectors = (): EdgeItem[] => ui().selection.edgeIds.map(edge)

describe('a copy made while a phase is in hand', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
    clearClipboard()
  })
  // The phase in hand is the store's and no drawing's: a new drawing does not put it down.
  afterEach(() => takeInHand(null))

  it('Duplicate of a shape of the first phase makes one that comes in with the later phase in hand; the first phase is drawn as it was', () => {
    takeInHand(PILOT)
    const before = today()
    select(['n_ticket'])
    expect(duplicateSelection()).toBe(true)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Ticket', PILOT]])
    expect(today()).toEqual(before)
  })

  it('Duplicate of two shapes brings the connector between them in with the phase in hand', () => {
    takeInHand(PILOT)
    select(['n_ticket', 'n_build'])
    duplicateSelection()
    expect(made().map((copy) => copy.phase)).toEqual([PILOT, PILOT])
    expect(madeConnectors().map((copy) => copy.phase)).toEqual([PILOT])
  })

  it('Copy then Paste makes a shape that comes in with the later phase in hand', () => {
    takeInHand(PILOT)
    const before = today()
    select(['n_ticket'])
    expect(pasteText(copySelection()!)).toBe(true)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Ticket', PILOT]])
    expect(today()).toEqual(before)
  })

  it('Cut then Paste is a move: the shape is back in every phase it was in', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    const text = cutSelection()!
    expect(today().shapes).not.toContain('n_ticket')
    pasteText(text)
    expect(made().map((back) => back.label)).toEqual(['Ticket'])
    expect(made()[0]).not.toHaveProperty('phase')
    expect(today().shapes).toContain(made()[0].id)
  })

  it('a second Paste of what was cut is a copy: it comes in with the phase in hand', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    const text = cutSelection()!
    pasteText(text)
    pasteText(text)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Ticket', PILOT]])
  })

  it('a Copy made after a Cut is pasted as a copy', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    cutSelection()
    select(['n_build'])
    pasteText(copySelection()!)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Build', PILOT]])
  })

  it('a clipboard that was cleared remembers no Cut: the text pasted then is a copy', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    const text = cutSelection()!
    clearClipboard()
    pasteText(text)
    expect(made().map((copy) => copy.phase)).toEqual([PILOT])
  })

  it('with no phase in hand, and with the first in hand, a copy keeps what its original says of the phase it comes in with', () => {
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      select(['n_ticket'])
      duplicateSelection()
      expect(made()[0]).not.toHaveProperty('phase')
      select(['n_ticket'])
      pasteText(copySelection()!)
      expect(made()[0]).not.toHaveProperty('phase')
    }
    takeInHand(null)
    select(['n_reviewer_agent'])
    duplicateSelection()
    expect(made()[0].phase).toBe(PILOT)
  })
})

describe('the connectors a copy takes along while a phase is in hand', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
    clearClipboard()
  })
  afterEach(() => takeInHand(null))

  /** From Build to Review a connector leads that is gone from Pilot: with Pilot in hand no line is drawn between the two. */
  const BUILD_AND_REVIEW = ['n_build', 'n_review']
  const marks = () => madeConnectors().map(({ phase, until }) => ({ phase, until }))

  it('Duplicate of two shapes with no line between them in the phase in hand makes no line between the copies', () => {
    takeInHand(PILOT)
    select(BUILD_AND_REVIEW)
    duplicateSelection()
    expect(made().map((copy) => copy.label)).toEqual(['Build', 'Review'])
    expect(madeConnectors()).toEqual([])
  })

  it('Copy then Paste of them makes none either', () => {
    takeInHand(PILOT)
    select(BUILD_AND_REVIEW)
    pasteText(copySelection()!)
    expect(made().map((copy) => copy.label)).toEqual(['Build', 'Review'])
    expect(madeConnectors()).toEqual([])
  })

  it('a line that was drawn where it was copied comes along where it is pasted: copied with Today in hand, pasted with Pilot in hand', () => {
    takeInHand(TODAY)
    select(BUILD_AND_REVIEW)
    const text = copySelection()!
    takeInHand(PILOT)
    pasteText(text)
    expect(marks()).toEqual([{ phase: PILOT }])
  })

  it('with no phase in hand the connector comes along and keeps what it says', () => {
    select(BUILD_AND_REVIEW)
    duplicateSelection()
    expect(marks()).toEqual([{ until: PILOT }])
  })

  it('Cut then Paste puts back the connector between the shapes as it was, drawn in the phase in hand or not', () => {
    takeInHand(PILOT)
    select(BUILD_AND_REVIEW)
    pasteText(cutSelection()!)
    expect(marks()).toEqual([{ until: PILOT }])
  })
})
