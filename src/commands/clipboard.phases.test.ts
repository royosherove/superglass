// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { shapeAsOf, thereIn } from '../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import { YARD, YARD_AT, yardFixture } from '../model/testing/zoneYard'
import type { EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { lookOf as look, readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { startShell } from '../store/shellChoice'
import { asWhereNoFolderCame, folderHasCome } from '../ui/chrome/leanStands'
import { clearClipboard, copySelection, cutSelection, duplicateSelection, pasteFromMenu, pasteText } from './clipboard'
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

describe('a copy of a shape that is another shape from a later phase on', () => {
  const REVIEW = FIXTURE_TURNED.shape
  /** The ways a person copies the selection: each leaves the copy selected. */
  const ROADS: Array<[road: string, copy: () => unknown]> = [
    ['Duplicate', () => duplicateSelection()],
    ['Paste of the text on the clipboard', () => pasteText(copySelection()!)],
    // Nothing reached the system clipboard here: the menu lays the copy that the app kept.
    ['Paste from the menu of the copy the app kept', async () => (copySelection(), await pasteFromMenu())],
  ]

  beforeEach(() => {
    resetApp(phasesFixtureTurned())
    clearClipboard()
  })
  afterEach(() => takeInHand(null))

  /** The drawing written and read again by the app says no repair and is the same text. */
  const expectNoRepair = (): void => expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)

  it.each(ROADS)('%s with that phase in hand makes the shape that is drawn there, which comes in with the phase and says no change; one Undo takes it away', async (_road, copy) => {
    takeInHand(PILOT)
    const original = structuredClone(node(REVIEW))
    const drawn = look(shapeAsOf(doc(), node(REVIEW), PILOT))
    select([REVIEW])
    await copy()
    const [made1] = made()
    expect(look(made1)).toEqual(drawn)
    expect([made1.concept, made1.phase, made1.later]).toEqual(['database', PILOT, undefined])
    expect(node(REVIEW)).toEqual(original)
    expectNoRepair()
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).not.toContain(made1.id)
  })

  it.each(ROADS)('%s with no phase in hand, and with the first, makes a shape that says the changes of its original and is drawn as it in every phase', async (_road, copy) => {
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      select([REVIEW])
      await copy()
      const [made1] = made()
      expect([made1.phase, made1.later]).toEqual([undefined, FIXTURE_TURNED.later])
      for (const phase of [TODAY, PILOT, SCALE]) expect(look(shapeAsOf(doc(), made1, phase))).toEqual(look(shapeAsOf(doc(), node(REVIEW), phase)))
      expectNoRepair()
    }
  })

  it('reads of a pasted text what a file may say and no more: twelve changes at the most, each a phase by a text with a shape that a shape can change into; a zone keeps none', () => {
    select([REVIEW, 'n_build'])
    const text = JSON.parse(copySelection()!) as { nodes: Array<Record<string, unknown>> }
    const laterOf = (later: unknown, kind?: string): unknown => {
      const nodes = text.nodes.map((written) => ({ ...written, later, ...(kind ? { kind, concept: undefined } : {}) }))
      return parseFragment(JSON.stringify({ ...text, nodes }))?.nodes[0].later
    }
    expect(laterOf(FIXTURE_TURNED.later)).toEqual(FIXTURE_TURNED.later)
    expect(laterOf('database')).toBeUndefined()
    expect(laterOf({ length: 3 })).toBeUndefined()
    expect(laterOf([null, 7, 'x', [], { from: 7, kind: 'box' }, { from: PILOT }, { from: PILOT, kind: 'zone' }, { from: PILOT, kind: 'box', concept: 'database' }, { from: PILOT, concept: 'no-such-shape' }])).toBeUndefined()
    expect(laterOf(Array.from({ length: 500 }, (_, at) => ({ from: `p_${at}`, kind: 'box' })))).toHaveLength(12)
    expect(laterOf(FIXTURE_TURNED.later, 'zone')).toBeUndefined()
  })

  it('a pasted zone keeps a place and a size from a phase on and no name or change of shape: its copy says them, and each phase draws the copy as they say', () => {
    resetApp(yardFixture())
    useDoc.getState().apply((draft) => {
      draft.nodes[YARD].later = [{ from: PILOT, position: { x: YARD_AT.x + 60, z: YARD_AT.z + 60 }, size: { width: 960 } }]
    })
    select([YARD])
    const text = JSON.parse(copySelection()!) as { nodes: Array<Record<string, unknown>> }
    const said = text.nodes[0].later as Array<Record<string, unknown>>
    const written = JSON.stringify({ ...text, nodes: [{ ...text.nodes[0], later: [{ ...said[0], label: 'Depot', kind: 'box' }] }] })
    expect(parseFragment(written)?.nodes[0].later).toEqual(said)
    expect(pasteText(written)).toBe(true)
    const [copy] = made()
    expect([copy.id === YARD, copy.kind, copy.label]).toEqual([false, 'zone', node(YARD).label])
    expect(shapeAsOf(doc(), copy, TODAY)).toBe(copy)
    for (const phase of [PILOT, SCALE]) {
      const drawn = shapeAsOf(doc(), copy, phase)
      expect([drawn.position.x - copy.position.x, drawn.position.z - copy.position.z, drawn.size.width, drawn.kind, drawn.label], phase).toEqual([60, 60, 960, 'zone', copy.label])
    }
  })

  it('pasted into a drawing that has not the phase of a change, the copy says no such change', () => {
    select([REVIEW])
    const text = copySelection()!
    resetApp(phasesFixture())
    useDoc.getState().apply((d) => {
      d.phases = [{ id: 'p_now', name: 'Now' }, { id: 'p_then', name: 'Then' }]
    })
    expect(pasteText(text)).toBe(true)
    expect(made().map((copy) => [copy.label, copy.later])).toEqual([['Review', undefined]])
  })
})

describe('a copy of a shape that stands in another place from a later phase on', () => {
  const REVIEW = FIXTURE_MOVED.shape
  const [{ position: FROM_PILOT }] = FIXTURE_MOVED.later
  const ROADS: Array<[road: string, copy: () => unknown]> = [
    ['Duplicate', () => duplicateSelection()],
    ['Paste of the text on the clipboard', () => pasteText(copySelection()!)],
  ]
  /** How far a copy stands from where its original stands. */
  const distance = (copy: NodeItem, from = node(REVIEW).position) => ({ x: copy.position.x - from.x, z: copy.position.z - from.z })

  beforeEach(() => {
    resetApp(phasesFixtureMoved())
    clearClipboard()
  })
  afterEach(() => takeInHand(null))

  it.each(ROADS)('%s with no phase in hand, and with the first, makes a shape that stands beside its original in every phase; one Undo takes it away', async (_road, copy) => {
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      select([REVIEW])
      await copy()
      const [made1] = made()
      const by = distance(made1)
      expect(made1.later).toEqual([{ from: PILOT, position: { x: FROM_PILOT.x + by.x, z: FROM_PILOT.z + by.z } }])
      expect(node(REVIEW).later).toEqual(FIXTURE_MOVED.later)
      expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
      useDoc.getState().undo()
      expect(Object.keys(doc().nodes)).not.toContain(made1.id)
    }
  })

  it.each(ROADS)('%s with that phase in hand makes a shape that comes in with the phase and stands, from its start, beside where its original stands then', async (_road, copy) => {
    select([REVIEW])
    await copy()
    const by = distance(made()[0])
    useDoc.getState().undo()
    takeInHand(PILOT)
    select([REVIEW])
    await copy()
    const [made1] = made()
    const from = distance(made1, FROM_PILOT)
    expect([made1.phase, made1.later, from]).toEqual([PILOT, undefined, { x: expect.closeTo(by.x, 6), z: expect.closeTo(by.z, 6) }])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  it('reads of a pasted text a place that is two numbers, a name and a size within the bounds, and no colour', () => {
    select([REVIEW])
    const text = JSON.parse(copySelection()!) as { nodes: Array<Record<string, unknown>> }
    const laterOf = (later: unknown): unknown => parseFragment(JSON.stringify({ ...text, nodes: text.nodes.map((written) => ({ ...written, later })) }))?.nodes[0].later
    expect(laterOf(FIXTURE_MOVED.later)).toEqual(FIXTURE_MOVED.later)
    // A size from a phase on is read at a paste as at a file: within the bounds it stands beside the place, out of them the place stands alone.
    expect(laterOf([{ from: PILOT, position: FROM_PILOT, label: 'Read', size: { width: 9 }, style: { fill: '#112233' } }])).toEqual([{ ...FIXTURE_MOVED.later[0], label: 'Read', size: { width: 9 } }])
    for (const width of [0, 100_001, '9']) expect(laterOf([{ from: PILOT, position: FROM_PILOT, size: { width } }])).toEqual(FIXTURE_MOVED.later)
    const none: unknown[] = ['here', 7, null, true, [1, 2], { x: 1 }, { x: '1', z: 2 }, { x: 1, z: null }, { x: 1_000_001, z: 0 }, JSON.parse('{"__proto__":{"x":1,"z":2}}')]
    for (const position of none) expect(laterOf([{ from: PILOT, position }])).toBeUndefined()
  })
})
