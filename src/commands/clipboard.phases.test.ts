// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { thereIn } from '../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { startShell } from '../store/shellChoice'
import { asWhereNoFolderCame, folderHasCome } from '../ui/chrome/leanStands'
import { clearClipboard, copySelection, cutSelection, duplicateSelection, pasteText } from './clipboard'
import { registerAllCommands } from './defs'
import { doc, edge, node, resetApp, select, toasts, ui } from './defs/testkit'
import { parseFragment } from './fragment'
import { runCommand, shortcutLabel } from './registry'

/**
 * A copy is a way of adding a shape: made while a later phase is in hand it comes in with that phase, as a shape
 * drawn then does, and the phases before are drawn as they were. A Paste after a Cut is such a copy too. A Cut
 * takes its shapes out as Delete does: with a later phase in hand, what an earlier phase has too stays there.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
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

  it('Cut then Paste makes a new shape that comes in with the later phase in hand: the first phase still draws the shape that was cut, and not the new one', () => {
    takeInHand(PILOT)
    const before = today()
    select(['n_ticket'])
    pasteText(cutSelection()!)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Ticket', PILOT]])
    expect(made()[0].id).not.toBe('n_ticket')
    expect(today()).toEqual(before)
  })

  it('a shape cut with the first phase in hand and pasted with a later one comes in with the later one: the first phase does not draw it', () => {
    takeInHand(TODAY)
    select(['n_ticket'])
    const text = cutSelection()!
    expect(doc().nodes).not.toHaveProperty('n_ticket')
    takeInHand(PILOT)
    pasteText(text)
    expect(made().map((copy) => [copy.label, copy.phase])).toEqual([['Ticket', PILOT]])
    expect(today().shapes).toEqual(['n_build', 'n_review', 'n_manual_deploy', 'n_production'])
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

  it('the text of a Cut pasted after the clipboard was cleared makes a new shape that comes in with the phase in hand', () => {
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

  it('Cut then Paste of them makes none either, and their line of the earlier phase stays as it was', () => {
    takeInHand(PILOT)
    const was = edge('e_build_review')
    select(BUILD_AND_REVIEW)
    pasteText(cutSelection()!)
    expect(made().map((copy) => copy.label)).toEqual(['Build', 'Review'])
    expect(madeConnectors()).toEqual([])
    expect(edge('e_build_review')).toEqual(was)
  })

  it('with the first phase in hand a line of a later phase between two cut shapes goes with them and is not copied: the Paste draws no line that the first phase did not draw', () => {
    useDoc.getState().apply((draft) => {
      draft.edges.e_later = { ...draft.edges.e_ticket_build, id: 'e_later', phase: PILOT }
    })
    takeInHand(TODAY)
    select(['n_ticket', 'n_build'])
    pasteText(cutSelection()!)
    expect(doc().edges).not.toHaveProperty('e_later')
    expect(marks()).toEqual([{}])
  })
})

describe('Cut while a phase is in hand', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    resetApp(phasesFixture())
    clearClipboard()
  })
  afterEach(() => takeInHand(null))

  const pilot = () => thereIn(doc(), PILOT, null)
  const steps = () => useDoc.getState().past.length
  /** What a Cut says of the one shape "Ticket" that it leaves in the phases before Pilot: Delete's two sentences. */
  const ticketStays = () => `“Ticket” is gone from “Pilot”. It stays in earlier phases. ${shortcutLabel('edit.undo')} puts it back.`

  it('with a later phase in hand leaves a shape that was there before in the phases before, gone from the phase in hand, and says so with the way back', () => {
    takeInHand(PILOT)
    const before = today()
    select(['n_ticket'])
    expect(parseFragment(cutSelection()!)!.nodes.map((copied) => copied.label)).toEqual(['Ticket'])
    expect(node('n_ticket').until).toBe(PILOT)
    expect(today()).toEqual(before)
    expect(pilot().shapes).not.toContain('n_ticket')
    expect(toasts()).toEqual([ticketStays()])
  })

  it('from the menu and from the list of commands does and says the same', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    runCommand('edit.cut')
    expect(node('n_ticket').until).toBe(PILOT)
    expect(toasts()).toEqual([ticketStays()])
  })

  it('removes a shape that came in with the phase in hand and says nothing', () => {
    takeInHand(PILOT)
    select(['n_reviewer_agent'])
    cutSelection()
    expect(doc().nodes).not.toHaveProperty('n_reviewer_agent')
    expect(toasts()).toEqual([])
  })

  it('of a shape that stays and a shape that is removed says what stays and the way back, and one undo gives the drawing of before', () => {
    takeInHand(PILOT)
    const before = doc()
    const was = steps()
    select(['n_ticket', 'n_reviewer_agent'])
    cutSelection()
    expect(node('n_ticket').until).toBe(PILOT)
    expect(doc().nodes).not.toHaveProperty('n_reviewer_agent')
    expect(toasts()).toEqual([ticketStays()])
    expect(steps()).toBe(was + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it.each([
    ['a shape of the first phase', ['n_ticket']],
    ['a shape that came in with the phase in hand', ['n_reviewer_agent']],
    ['both at once', ['n_ticket', 'n_reviewer_agent']],
  ])('leaves the drawing as Delete of the same shapes leaves it: %s', (_, shapes) => {
    const drawing = phasesFixture()
    const after = (take: () => void) => {
      resetApp(structuredClone(drawing))
      takeInHand(PILOT)
      select(shapes)
      take()
      return doc()
    }
    expect(after(() => cutSelection())).toEqual(after(() => runCommand('edit.delete')))
  })

  it('with no phase in hand, and with the first in hand, removes the shape from every phase and says nothing; its Paste keeps what the shape said of its phases', () => {
    for (const inHand of [null, TODAY]) {
      resetApp(phasesFixture())
      takeInHand(inHand)
      select(['n_manual_deploy'])
      const text = cutSelection()!
      expect(doc().nodes).not.toHaveProperty('n_manual_deploy')
      expect(toasts()).toEqual([])
      pasteText(text)
      expect(made().map(({ label, phase, until }) => ({ label, phase, until }))).toEqual([{ label: 'Manual deploy', until: SCALE }])
    }
  })

  it.each([
    ['no phase', null],
    ['a later phase', PILOT],
  ])('with %s in hand neither copies nor takes out a locked shape, and leaves a selected connector whose shapes are not cut', (_, inHand) => {
    takeInHand(inHand)
    useDoc.getState().updateNode('n_build', { locked: true })
    const [build, line] = [node('n_build'), edge('e_review_manual_deploy')]
    select(['n_ticket', 'n_build'], ['e_review_manual_deploy'])
    expect(parseFragment(cutSelection()!)).toMatchObject({ nodes: [{ label: 'Ticket' }], edges: [] })
    expect(node('n_build')).toEqual(build)
    expect(edge('e_review_manual_deploy')).toEqual(line)
    select(['n_build'])
    expect(cutSelection()).toBeNull()
  })

  it('with a later phase in hand gives a connector of a shape that stays no mark of its own: it follows its shapes', () => {
    takeInHand(PILOT)
    const was = edge('e_ticket_build')
    select(['n_ticket', 'n_build'], ['e_ticket_build'])
    cutSelection()
    expect([node('n_ticket').until, node('n_build').until]).toEqual([PILOT, PILOT])
    expect(edge('e_ticket_build')).toEqual(was)
    expect(toasts()).toEqual([`2 shapes are gone from “Pilot”. They stay in earlier phases. ${shortcutLabel('edit.undo')} puts them back.`])
  })
})

describe('Cut while a later phase is in hand, in the simple UI', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    resetApp(phasesFixture())
    clearClipboard()
    startShell('lean')
    folderHasCome()
  })
  afterEach(() => {
    takeInHand(null)
    startShell(null)
    asWhereNoFolderCame()
  })

  it('says the same two sentences, as a success of the line', () => {
    takeInHand(PILOT)
    select(['n_ticket'])
    cutSelection()
    expect(ui().toasts.map(({ message, tone }) => [message, tone])).toEqual([[`“Ticket” is gone from “Pilot”. It stays in earlier phases. ${shortcutLabel('edit.undo')} puts it back.`, 'success']])
  })
})
