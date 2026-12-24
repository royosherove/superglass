// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts } from '../../commands/defs/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../../model/phasesFixture'
import { SCALE_SAYS } from '../../model/testing/phaseEdits'
import { YARD, YARD_AT, yardFixture } from '../../model/testing/zoneYard'
import type { ArchDocument, LaterShape } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { readAgain, READ_AS_WRITTEN } from '../../testing/readAgain'
import { PhaseRows } from './marks'
import { changesFromSays, TAKE_IT_BACK, takenBackSays } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* The lines under the two rows of a shape's options, through the real rows and the real store, in a DOM without layout. */

const REVIEW = FIXTURE_MOVED.shape
const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const ELSEWHERE = FIXTURE_MOVED.later[0].position
/** What the two rows say of "Review" on the base: the text of the options with no line. */
const TWO_ROWS = 'Comes in withTodayGone fromit stays'
const MOVED = changesFromSays('Pilot', undefined, true)
const MOVED_IN_SCALE = changesFromSays('Scale', undefined, true)
let host: HTMLElement
let root: Root

/** The drawing in three phases in which "Review" says these entries. */
function saying(later: LaterShape[]): ArchDocument {
  const drawing = phasesFixture()
  drawing.nodes[REVIEW].later = later
  return drawing
}
const twoLines = (): ArchDocument =>
  saying([
    { from: PILOT, concept: 'database', position: { ...ELSEWHERE } },
    { from: SCALE, position: { ...SCALE_SAYS } },
  ])

function mount(drawing: ArchDocument, shapes: string[] = [REVIEW], connectors: string[] = []): void {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', toasts: [] })
  select(shapes, connectors)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PhaseRows />))
}

const lines = () => [...host.querySelectorAll<HTMLElement>('.ph-later__line')]
const sentences = () => lines().map((line) => line.querySelector('p')!.textContent)
const buttons = () => lines().map((line) => line.querySelector('button')!)
const press = (button: HTMLElement) => act(() => button.click())
const text = () => serializeDocument(doc())
const steps = () => useDoc.getState().past.length
const undoKey = () => shortcutLabel('edit.undo')

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  registerAllCommands()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the lines of a shape that changes from a later phase on', () => {
  it('stand under the two rows, one for each such phase in the order of the phases, each with its button, whichever phase is shown and with none', () => {
    mount(phasesFixtureMoved())
    expect(host.textContent).toBe(`${TWO_ROWS}${MOVED}${TAKE_IT_BACK}`)
    for (const phase of [PILOT, FIXTURE_PHASES.today, SCALE, null]) {
      act(() => pressPhase(phase))
      expect(sentences()).toEqual([MOVED])
    }
    act(() => root.unmount())
    host.remove()
    mount(phasesFixtureTurned())
    expect(sentences()).toEqual([changesFromSays('Pilot', 'Database', false)])
    act(() => root.unmount())
    host.remove()
    mount(twoLines())
    expect(sentences()).toEqual([changesFromSays('Pilot', 'Database', true), MOVED_IN_SCALE])
    expect(buttons().map((button) => button.textContent)).toEqual([TAKE_IT_BACK, TAKE_IT_BACK])
    // Each line is the last thing of the rows: under "Comes in with" and "Gone from".
    expect([...host.children].map((part) => part.className.split(' ').at(-1))).toEqual(['ph-mark-comes-in', 'ph-mark-gone-from', 'ph-later'])
  })

  it('tells each button apart without sight: its line is its description', () => {
    mount(twoLines())
    const described = buttons().map((button) => document.getElementById(button.getAttribute('aria-describedby')!)?.textContent)
    expect(described).toEqual(sentences())
    expect(new Set(buttons().map((button) => button.getAttribute('aria-describedby'))).size).toBe(2)
  })

  it('are not drawn for a shape that is the same in every phase, a connector, several things and a drawing with no phases: the options are the two rows to the letter', () => {
    mount(phasesFixture())
    expect(host.textContent).toBe(TWO_ROWS)
    act(() => select(['n_reviewer_agent']))
    expect(host.textContent).toBe('Comes in withPilotGone fromit stays')

    act(() => resetApp(phasesFixtureMoved()))
    const connector = Object.values(doc().edges).find((edge) => edge.source.nodeId === REVIEW && edge.phase === undefined && edge.until === undefined)!
    act(() => select([], [connector.id]))
    expect(host.textContent).toBe(TWO_ROWS)
    act(() => select([REVIEW, 'n_build']))
    expect(host.textContent).toBe(TWO_ROWS)
    act(() => select([REVIEW], [connector.id]))
    expect(host.textContent).toBe(TWO_ROWS)
    act(() => select([REVIEW]))
    expect(host.textContent).toBe(`${TWO_ROWS}${MOVED}${TAKE_IT_BACK}`)

    const none = createDocument()
    const lone = createNode({ id: 'n_lone', layerId: none.layers[0].id, label: 'Lone' })
    none.nodes[lone.id] = { ...lone, later: [{ from: PILOT, position: { x: 240, z: 240 } }] }
    act(() => resetApp(none))
    act(() => select([lone.id]))
    expect(host.textContent).toBe('')
  })

  it('are drawn again only when what they say changes, not at every change of the store', () => {
    mount(twoLines())
    const [first, second] = lines()
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.n_build.label = 'Built')))
    act(() => useDoc.getState().apply((draft) => void (draft.nodes[REVIEW].label = 'Reviewed')))
    expect(lines()).toEqual([first, second])
    expect(lines().map((line) => line.querySelector('p'))).toEqual([first.querySelector('p'), second.querySelector('p')])
  })
})

describe('the line of a zone that moved under a later phase', () => {
  /** The yard after it was moved with "Pilot" in hand, as the one writer of the store writes it. */
  function movedYard(): void {
    mount(yardFixture(), [YARD])
    act(() => pressPhase(PILOT))
    act(() => useDoc.getState().apply((draft) => void (draft.nodes[YARD].position.x += 120), { fromPhaseOn: true }))
  }

  it('stands in its options with Take it back, and the press draws it from that phase on as the phase before does', () => {
    movedYard()
    expect(doc().nodes[YARD].later).toEqual([{ from: PILOT, position: { x: YARD_AT.x + 120, z: YARD_AT.z } }])
    expect(sentences()).toEqual([MOVED])
    press(buttons()[0])
    expect(sentences()).toEqual([])
    expect(doc().nodes[YARD]).toEqual(yardFixture().nodes[YARD])
    expect(shapeAsOf(doc(), doc().nodes[YARD], PILOT)).toBe(doc().nodes[YARD])
  })

  it.each([
    ['phase.takeBack', YARD_AT.x],
    ['phase.same', YARD_AT.x + 120],
  ])('%s writes a zone as it writes a shape', (command, x) => {
    movedYard()
    act(() => void runCommand(command))
    expect(doc().nodes[YARD]).toEqual({ ...yardFixture().nodes[YARD], position: { x, z: YARD_AT.z } })
  })
})

describe('a press on Take it back', () => {
  it.each([
    ['Pilot shown', PILOT],
    ['Scale shown', SCALE],
    ['no phase shown', null],
  ])('on the only line takes the change away in one step of Undo and says that the shape is the same in every phase again: %s', (_name, shown) => {
    mount(phasesFixtureMoved())
    act(() => pressPhase(shown))
    const before = text()
    // The drawing in which "Review" says nothing of later phases: the file as it stood before the move.
    const { later: _later, ...asInFile } = doc().nodes[REVIEW]
    const home = serializeDocument({ ...doc(), nodes: { ...doc().nodes, [REVIEW]: asInFile } })
    press(buttons()[0])
    expect(doc().nodes[REVIEW].later).toBeUndefined()
    expect(text()).toBe(home)
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    expect(shapeAsOf(doc(), doc().nodes[REVIEW], PILOT)).toBe(doc().nodes[REVIEW])
    expect(steps()).toBe(1)
    expect(host.textContent).toBe(TWO_ROWS)
    expect(toasts()).toEqual([takenBackSays('Review', undefined, undoKey())])
    expect(toasts()[0]).toMatch(/^Review is the same in every phase again\. \S+ turns it back\.$/)

    act(() => useDoc.getState().undo())
    expect(text()).toBe(before)
    expect(sentences()).toEqual([MOVED])
    act(() => useDoc.getState().redo())
    expect(text()).toBe(home)
    expect(host.textContent).toBe(TWO_ROWS)
  })

  it('on the first of two lines leaves the second line, and says that the shape no longer changes from that phase on', () => {
    mount(twoLines())
    const before = text()
    press(buttons()[0])
    expect(doc().nodes[REVIEW].later).toEqual([{ from: SCALE, position: SCALE_SAYS }])
    expect(sentences()).toEqual([MOVED_IN_SCALE])
    expect(steps()).toBe(1)
    expect(toasts()).toEqual([takenBackSays('Review', 'Pilot', undoKey())])
    expect(toasts()[0]).toMatch(/^Review no longer changes from “Pilot” on\. \S+ turns it back\.$/)
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    act(() => useDoc.getState().undo())
    expect(text()).toBe(before)
    expect(sentences()).toHaveLength(2)
  })

  it('on the second of two lines leaves the first, and a lock on the layer does not hold it', () => {
    mount(twoLines())
    act(() => useDoc.getState().apply((draft) => void (draft.layers[0].locked = true), { history: false }))
    // A lock takes the shape out of the selection: selected again, its lines stand and a press is taken.
    act(() => select([REVIEW]))
    press(buttons()[1])
    expect(doc().nodes[REVIEW].later).toEqual([{ from: PILOT, concept: 'database', position: ELSEWHERE }])
    expect(sentences()).toEqual([changesFromSays('Pilot', 'Database', true)])
    expect(toasts()).toEqual([takenBackSays('Review', 'Scale', undoKey())])
  })

  it('never leaves the keyboard on the page: it stands on the button of the line that took the place, else on the one before, else on the field Gone from', () => {
    mount(twoLines())
    buttons()[0].focus()
    press(buttons()[0])
    expect(document.activeElement).toBe(buttons()[0])
    expect(sentences()).toEqual([MOVED_IN_SCALE])
    press(buttons()[0])
    expect(lines()).toEqual([])
    expect(document.activeElement).toBe(host.querySelector('.ph-mark-gone-from [role="combobox"]'))

    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    buttons()[1].focus()
    press(buttons()[1])
    expect(document.activeElement).toBe(buttons()[0])
    expect(document.activeElement).not.toBe(document.body)
  })
})

describe('the line of a shape that has another size from a later phase on', () => {
  const WIDER = { width: phasesFixture().nodes[REVIEW].size.width + 40 }

  it.each([
    ['resized, for a size alone', [{ from: PILOT, size: WIDER }], 'From “Pilot” on: resized.'],
    ['moved and resized', [{ from: PILOT, position: { ...ELSEWHERE }, size: WIDER }], 'From “Pilot” on: moved and resized.'],
    ['the change of shape and resized', [{ from: PILOT, concept: 'database', size: WIDER }], changesFromSays('Pilot', 'Database', false, true)],
    ['the change of shape alone where that shape has a size of its own', [{ from: PILOT, concept: 'database' }], changesFromSays('Pilot', 'Database', false)],
  ] as Array<[string, LaterShape[], string]>)('says %s', (_name, later, sentence) => {
    mount(saying(later))
    expect(sentences()).toEqual([sentence])
    expect(buttons().map((button) => button.textContent)).toEqual([TAKE_IT_BACK])
  })

  it('a press on its button takes the size back in one step of Undo, and the line goes', () => {
    mount(saying([{ from: PILOT, size: WIDER }]))
    const opened = text()
    press(buttons()[0])
    expect(doc().nodes[REVIEW].later).toBeUndefined()
    expect(sentences()).toEqual([])
    expect(steps()).toBe(1)
    act(() => useDoc.getState().undo())
    expect(text()).toBe(opened)
    expect(sentences()).toEqual([changesFromSays('Pilot', undefined, false, true)])
  })
})

describe('the line of a shape that bears another name from a later phase on', () => {
  const WIDER = { width: phasesFixture().nodes[REVIEW].size.width + 40 }
  const NEW = 'Looked over twice'

  it.each([
    ['renamed, for a name alone', [{ from: PILOT, label: NEW }], 'From “Pilot” on: renamed.'],
    ['moved and renamed', [{ from: PILOT, position: { ...ELSEWHERE }, label: NEW }], 'From “Pilot” on: moved and renamed.'],
    ['resized and renamed', [{ from: PILOT, label: NEW, size: WIDER }], 'From “Pilot” on: resized and renamed.'],
    ['the change of shape and renamed', [{ from: PILOT, concept: 'database', label: NEW }], 'From “Pilot” on: changed to Database and renamed.'],
  ] as Array<[string, LaterShape[], string]>)('says %s', (_name, later, sentence) => {
    mount(saying(later))
    expect(sentences()).toEqual([sentence])
    expect(buttons().map((button) => button.textContent)).toEqual([TAKE_IT_BACK])
  })

  it('does not say renamed for a change of shape alone that gives the shape the name of its new sort', () => {
    const drawing = saying([{ from: PILOT, concept: 'database' }])
    const { kind, concept, layerId } = drawing.nodes[REVIEW]
    drawing.nodes[REVIEW].label = createNode({ kind, concept, layerId }).label
    mount(drawing)
    expect(shapeAsOf(doc(), doc().nodes[REVIEW], PILOT).label).not.toBe(doc().nodes[REVIEW].label)
    expect(sentences()).toEqual([changesFromSays('Pilot', 'Database', false)])
  })

  it('a press on its button draws the name of the phase before in one step of Undo, and the line goes', () => {
    mount(saying([{ from: PILOT, label: NEW }]))
    const opened = text()
    press(buttons()[0])
    expect(doc().nodes[REVIEW].later).toBeUndefined()
    expect(shapeAsOf(doc(), doc().nodes[REVIEW], PILOT).label).toBe(phasesFixture().nodes[REVIEW].label)
    expect(sentences()).toEqual([])
    expect(steps()).toBe(1)
    act(() => useDoc.getState().undo())
    expect(text()).toBe(opened)
    expect(sentences()).toEqual([changesFromSays('Pilot', undefined, false, false, true)])
  })
})
