// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { deletedSays } from '../../factory/words/deleted'
import { CONCEPTS, createEdge } from '../../model/defaults'
import { leftEmptySentence, leftEmptyTold } from '../../model/layersLeft'
import { cancelActiveGesture } from '../../scene/interaction'
import { footprintBounds } from '../../model/geometry'
import { thereIn, withShapesAsOf } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import { movedFromPhaseOnBreaks } from '../../model/testing/placesByPhase'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { movedShapeSays } from '../../scene/handles/bendRemoval'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, lineSpeaks } from '../../ui/chrome/leanStands'
import { ONE_CONNECTOR_AT_A_TIME } from '../../ui/shapeOptions/words'
import { BURST_PAUSE_MS, endBurst } from '../burst'
import { shortcutSections } from '../cheatsheet/model'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, installHotkeys, liveChord, runCommand, shortcutLabel } from '../registry'
import { twinChords, withTwins } from '../twins'
import { registerAllCommands } from './index'
import { AMOUNT_TITLE } from './sankeyWords'
import { doc, edge, node, position, press, resetApp, select, toasts, ui } from './testkit'
import type { FakeCamera } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let camera: FakeCamera
let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.useRealTimers()
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  camera = resetApp()
})

const undo = () => useDoc.getState().undo()
const steps = () => useDoc.getState().past.length
const layerIds = () => doc().layers.map((layer) => layer.id)

describe('tools', () => {
  it('pick the select, hand and connector tools', () => {
    runCommand('tool.hand')
    expect(ui().tool).toBe('hand')
    runCommand('tool.connect')
    expect(ui().tool).toBe('connect')
    press('V')
    expect(ui().tool).toBe('select')
  })

  it('escape first cancels the gesture in progress', () => {
    vi.mocked(cancelActiveGesture).mockReturnValue(true)
    select(['a'])
    ui().setTool('connect')
    press('Escape')
    expect(ui().tool).toBe('connect')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('escape then leaves the tool, and then clears the selection', () => {
    // Two shapes: with exactly one, in AI factory, Esc lets go of it first and keeps the armed shape (../place.test.ts).
    select(['a', 'b'])
    ui().startPlacing({ kind: 'diamond' })
    press('Escape')
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
  })
})

describe('insert', () => {
  it('arms the place tool with a shape or a concept', () => {
    press('R')
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ kind: 'roundedBox' })
    press('Shift+U')
    expect(ui().placing).toEqual({ kind: 'actor' })
    // Whichever concepts the library holds, each has its own command.
    const concept = CONCEPTS[CONCEPTS.length - 1].id
    runCommand(`insert.concept.${concept}`)
    expect(ui().placing).toEqual({ concept })
  })

  it('does not arm while a field is being typed in', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    press('R', input)
    expect(ui().tool).toBe('select')
    input.remove()
  })

  it('drops the armed shape on Enter, selects it and starts editing its text', () => {
    ui().setActiveLayer('mid')
    press('D')
    press('Enter')
    const added = Object.values(doc().nodes).filter((n) => !['a', 'b', 'c', 'm'].includes(n.id))
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ kind: 'diamond', layerId: 'mid' })
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()
    expect(ui().selection.nodeIds).toEqual([added[0].id])
    expect(ui().editing).toEqual({ type: 'node', id: added[0].id })
    // One undo step takes it away again.
    undo()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
  })

  it('finds room clear of the shapes that are there, so keyboard drops never land on top of anything', () => {
    // No scene in this test: the drop point is the origin, where `a` already sits (and `m`, a layer up, which
    // lies in the same place in the 2D view). To the right is `b`; the nearest free slot is below.
    press('R')
    press('Enter')
    const [first] = ui().selection.nodeIds
    expect(position(first)).toEqual({ x: 0, z: 120 })
    press('Escape')
    // The next one does not land on the first, nor on anything else.
    press('N')
    press('Enter')
    const [second] = ui().selection.nodeIds
    const boxes = Object.values(doc().nodes).map((n) => ({ id: n.id, ...footprintBounds(n) }))
    const mine = boxes.find((box) => box.id === second)!
    for (const other of boxes.filter((box) => box.id !== second)) {
      const apart = mine.maxX <= other.minX || mine.minX >= other.maxX || mine.maxZ <= other.minZ || mine.minZ >= other.maxZ
      expect(apart, other.id).toBe(true)
    }
  })

  it('refuses to drop onto a hidden or locked layer, and says why', () => {
    useDoc.getState().updateLayer('base', { visible: false })
    press('R')
    press('Enter')
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(toasts()[0]).toMatch(/^Base is hidden\. Show it/)
    useDoc.getState().updateLayer('base', { visible: true, locked: true })
    press('Enter')
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(toasts()[1]).toMatch(/^Base is locked\. Unlock it/)
  })

  it('connects the selected shapes in the order they were picked', () => {
    select(['c', 'a', 'm'])
    press('Shift+C')
    const added = Object.values(doc().edges).filter((e) => !['ab', 'bc'].includes(e.id))
    expect(added.map((e) => [e.source.nodeId, e.target.nodeId])).toEqual([
      ['c', 'a'],
      ['a', 'm'],
    ])
    // Asking again adds nothing: they are connected already.
    press('Shift+C')
    expect(Object.keys(doc().edges)).toHaveLength(4)
  })
})

describe('rename (Shift+Enter, and F2 for the keyboards that have it)', () => {
  const RENAMES = ['Shift+Enter', 'F2']
  const NEEDS_ONE = 'Select one shape or one connector first'
  const layerNameOpened = () => ui().renamingLayerId

  it.each(RENAMES)('%s opens the name of the one selected shape, and the label of the one selected connector, in place', (chord) => {
    select(['b'])
    press(chord)
    expect(ui().editing).toEqual({ type: 'node', id: 'b' })
    ui().setEditing(null)
    select([], ['ab'])
    press(chord)
    expect(ui().editing).toEqual({ type: 'edge', id: 'ab' })
    expect(ui().dialog).toBeNull()
  })

  it('is "Rename", and Shift+Enter is the chord it teaches', () => {
    expect(getCommand('edit.text')).toMatchObject({ title: 'Rename', keys: ['Shift+Enter', 'F2'] })
    expect(liveChord('edit.text')).toBe('Shift+Enter')
  })

  it('cannot run with several things selected, with nothing selected, or with a shape in the hand', () => {
    expect(runCommand('edit.text')).toBe(false)
    select(['a', 'b'])
    expect(runCommand('edit.text')).toBe(false)
    select(['b'])
    press('D')
    expect(runCommand('edit.text')).toBe(false)
    expect(ui().editing).toBeNull()
  })

  it.each(RENAMES)('%s with several things selected opens no name, of a shape or of a layer, and says why', (chord) => {
    select(['a', 'b'])
    press(chord)
    expect(ui().editing).toBeNull()
    expect(layerNameOpened()).toBeNull()
    expect(toasts()).toEqual([NEEDS_ONE])
  })

  it.each(RENAMES)('%s with nothing selected opens the active layer’s name, and says nothing', (chord) => {
    press(chord)
    expect(layerNameOpened()).not.toBeNull()
    expect(ui().editing).toBeNull()
    expect(toasts()).toEqual([])
  })

  it.each(['Enter', ...RENAMES])('%s drops the shape in the hand with its name open, also over a selection of several: no layer’s name, no sentence', (chord) => {
    select(['a', 'b'])
    press('D')
    press(chord)
    const added = Object.values(doc().nodes).filter((n) => !['a', 'b', 'c', 'm'].includes(n.id))
    expect(added).toHaveLength(1)
    expect(ui().editing).toEqual({ type: 'node', id: added[0].id })
    expect(layerNameOpened()).toBeNull()
    expect(toasts()).toEqual([])
  })

  it.each(['edit.text', 'edit.drop'])('a Shift+Enter held too long types no new line over the name %s has just opened: the repeats of Enter are nobody’s until the key is let go', (id) => {
    const field = document.createElement('textarea')
    document.body.append(field)
    const repeat = () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, repeat: true, bubbles: true, cancelable: true })
      field.dispatchEvent(event)
      return event.defaultPrevented
    }
    const letGo = () => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    try {
      letGo()
      select(['b'])
      if (id === 'edit.drop') press('D')
      expect(repeat()).toBe(false)
      press('Shift+Enter')
      expect(ui().editing?.type).toBe('node')
      expect([repeat(), repeat()]).toEqual([true, true])
      letGo()
      // Let go: inside the open name a held Shift+Enter is new lines again.
      expect(repeat()).toBe(false)
    } finally {
      field.remove()
    }
  })

  it('Enter with one shape selected opens its options and no name in place', () => {
    select(['b'])
    press('Enter')
    expect(ui().editing).toBeNull()
    expect(ui().dialog).toBe('shapeOptions')
  })

  it('Enter with one connector selected opens its options and no label in place', () => {
    select([], ['ab'])
    press('Enter')
    expect(ui().editing).toBeNull()
    expect(ui().dialog).toBe('shapeOptions')
  })
})

/*
 * The simple UI (UI-v2): where a drawing is made, in Build and on a plain diagram, Enter opens the name of the
 * one selected thing in place, by a hidden command of its own; in the places where a run is read, and in the
 * classic UI, Enter opens the options as it did. Each case ends with the classic UI in use.
 */
describe('Enter in the simple UI', () => {
  const OPENS_THE_NAME = 'edit.name'
  const DRAWN_IN = [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'basic' }] as const
  const RUN_READ_IN = FACTORY_VIEWS.filter((view) => view !== 'build')
  /** What Enter opened for the selection, and what it left closed: the name in place, or the dialog of the options. */
  const opened = () => ({ name: ui().editing, dialog: ui().dialog })
  const closeBoth = () => {
    ui().setEditing(null)
    ui().openDialog(null)
  }

  beforeEach(() => startShell('lean'))
  afterEach(() => {
    startShell(null)
    vi.restoreAllMocks()
  })

  it('Enter with one shape selected opens its name in place in the simple UI, in Build and on a plain diagram, by a hidden command of its own id; a text and a note open their words; a locked shape opens its name', () => {
    expect(getCommand(OPENS_THE_NAME)).toMatchObject({ title: 'Open the name in place', group: 'Edit', keys: ['Enter'], hidden: true })
    const ran = vi.spyOn(getCommand(OPENS_THE_NAME)!, 'run')
    const { kind } = node('b')
    const shapes = [{}, { kind: 'text' }, { kind: 'note' }, { kind, locked: true }] as const
    for (const place of DRAWN_IN) {
      useUI.setState(place)
      for (const shape of shapes) {
        useDoc.getState().updateNode('b', shape)
        select(['b'])
        press('Enter')
        expect(opened(), JSON.stringify({ place, shape })).toEqual({ name: { type: 'node', id: 'b' }, dialog: null })
        closeBoth()
      }
      useDoc.getState().updateNode('b', { locked: false })
    }
    expect(ran).toHaveBeenCalledTimes(DRAWN_IN.length * shapes.length)
  })

  it('Enter with one connector selected opens its label in place there', () => {
    for (const place of DRAWN_IN) {
      useUI.setState(place)
      select([], ['ab'])
      press('Enter')
      expect(opened(), JSON.stringify(place)).toEqual({ name: { type: 'edge', id: 'ab' }, dialog: null })
      closeBoth()
    }
  })

  it('Enter with several things selected opens their options there, and several connectors alone say why; with a shape in the hand Enter drops it; while presenting it is the next step (guards)', () => {
    for (const place of DRAWN_IN) {
      useUI.setState(place)
      select(['a', 'b'])
      press('Enter')
      expect(opened(), `several shapes, ${JSON.stringify(place)}`).toEqual({ name: null, dialog: 'shapeOptions' })
      closeBoth()
      select([], ['ab', 'bc'])
      press('Enter')
      expect([opened(), toasts().at(-1)], `several connectors, ${JSON.stringify(place)}`).toEqual([{ name: null, dialog: null }, ONE_CONNECTOR_AT_A_TIME])
    }
    useUI.setState(DRAWN_IN[0])
    const shapes = Object.keys(doc().nodes)
    select(['b'])
    // A diamond into the hand by its command: here a typed letter starts the name of a shape.
    runCommand('insert.diamond')
    press('Enter')
    const dropped = Object.keys(doc().nodes).filter((id) => !shapes.includes(id))
    expect([dropped.length, opened()], 'a shape in the hand').toEqual([1, { name: { type: 'node', id: dropped[0] }, dialog: null }])
    closeBoth()
    const nextStep = vi.spyOn(getCommand('run.stepForward.present')!, 'run').mockImplementation(() => {})
    useUI.setState({ presenting: true })
    select(['b'])
    press('Enter')
    expect([nextStep.mock.calls.length, opened()], 'while presenting').toEqual([1, { name: null, dialog: null }])
  })

  it('in the six other places of the simple UI and in the classic UI Enter opens the options of one shape and of one connector (a guard)', () => {
    const opensOptions = (where: string) => {
      for (const [nodeIds, edgeIds] of [[['b'], []], [[], ['ab']]]) {
        select(nodeIds, edgeIds)
        press('Enter')
        expect(opened(), `${where}, ${nodeIds.length} shape, ${edgeIds.length} connector`).toEqual({ name: null, dialog: 'shapeOptions' })
        closeBoth()
      }
    }
    expect(RUN_READ_IN).toHaveLength(6)
    for (const factoryView of RUN_READ_IN) {
      useUI.setState({ appMode: 'factory', factoryView })
      opensOptions(`the simple UI, ${factoryView}`)
    }
    startShell(null)
    for (const place of DRAWN_IN) {
      useUI.setState(place)
      opensOptions(`the classic UI, ${JSON.stringify(place)}`)
    }
  })

  it('the hidden command is no twin: Rename’s printed keys are Shift+Enter and F2 in both interfaces, in the sheet of keys and in the list of commands, and no list of commands shows it', () => {
    const title = getCommand(OPENS_THE_NAME)!.title
    for (const shell of ['lean', null]) {
      startShell(shell)
      const commands = allCommands()
      const rename = getCommand('edit.text')!
      const inTheSheet = shortcutSections(commands).flatMap((section) => section.rows)
      expect(inTheSheet.find((row) => row.key === 'edit.text')?.chords, `the sheet of keys, ${shell}`).toEqual(['Shift+Enter', 'F2'])
      expect(withTwins(rename, twinChords(commands)), `the list of commands, ${shell}`).toEqual(['Shift+Enter', 'F2'])
      expect(liveChord('edit.text'), `a menu’s row, ${shell}`).toBe('Shift+Enter')
      const listed = ['', title, 'name'].flatMap((typed) => paletteRows(commands, typed)).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
      expect([listed.includes(OPENS_THE_NAME), inTheSheet.some((row) => row.key === OPENS_THE_NAME || row.title === title)], `listed, ${shell}`).toEqual([false, false])
    }
  })
})

describe('nudge', () => {
  describe('with a later phase shown', () => {
    const REVIEW = FIXTURE_MOVED.shape
    const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
    /** Shows a phase as the app does: it holds the stage and is the phase in hand. Null shows none. */
    const show = (phase: string | null): void => {
      useUI.getState().showPhase(phase)
      useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
      useDoc.getState().setPhaseForNew(phase)
    }
    /** Opens a drawing in the view "Phases" with "Review" selected and that phase shown. */
    const open = (drawing: ArchDocument, phase: string): ArchDocument => {
      resetApp(drawing)
      useUI.setState({ appMode: 'factory', factoryView: 'phases' })
      select([REVIEW])
      show(phase)
      return doc()
    }
    const drawnAt = (phase: string) => ({ ...withShapesAsOf(doc(), phase).nodes[REVIEW].position })
    afterEach(() => show(null))

    it.each([
      ['ArrowRight', phasesFixtureMoved, PILOT],
      ['Shift+ArrowDown', phasesFixtureMoved, SCALE],
      ['ArrowRight', phasesFixture, PILOT],
      ['Shift+ArrowDown', phasesFixture, SCALE],
    ] as const)('%s moves the shape from that phase on: earlier phases draw every shape where they did, the phase shown where the key left it, in one step of Undo that gives back the document of before; nothing is refused', (key, drawing, phase) => {
      const was = open(drawing(), phase)
      const stood = drawnAt(phase)
      press(key)
      expect(drawnAt(phase)).not.toEqual(stood)
      expect(movedFromPhaseOnBreaks(was, doc(), phase, REVIEW, drawnAt(phase))).toEqual([])
      expect(toasts()).toEqual([])
      expect(steps()).toBe(1)
      undo()
      expect(doc()).toBe(was)
    })

    it('presses in quick succession are one step of Undo and a press after the pause is a second', () => {
      vi.useFakeTimers({ toFake: ['performance'] })
      const was = open(phasesFixtureMoved(), PILOT)
      press('ArrowRight')
      vi.advanceTimersByTime(BURST_PAUSE_MS - 100)
      press('ArrowRight')
      expect(steps()).toBe(1)
      vi.advanceTimersByTime(BURST_PAUSE_MS + 100)
      press('ArrowRight')
      expect(steps()).toBe(2)
      undo()
      undo()
      expect(doc()).toBe(was)
      vi.useRealTimers()
    })

    it('with the first phase shown the key moves the shape in the file, as with no phase shown', () => {
      open(phasesFixture(), TODAY)
      const stood = { ...position(REVIEW) }
      press('ArrowRight')
      expect(position(REVIEW)).not.toEqual(stood)
      expect(drawnAt(SCALE)).toEqual(position(REVIEW))
    })

    it('nudged onto the very place that a later phase says, the file reads back with no repair as the same text and keeps the burst one step of Undo', () => {
      const drawing = phasesFixture()
      const step = drawing.settings.snapToGrid ? drawing.settings.gridSize : 1
      const { x, z } = drawing.nodes[REVIEW].position
      drawing.nodes[REVIEW].later = [{ from: SCALE, position: { x: x + 2 * step, z } }]
      const was = open(drawing, PILOT)
      press('ArrowRight')
      press('ArrowRight')
      expect(drawnAt(PILOT)).toEqual({ x: x + 2 * step, z })
      expect(movedFromPhaseOnBreaks(was, doc(), PILOT, REVIEW, { x: x + 2 * step, z })).toEqual([])
      expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
      press('ArrowRight')
      expect(steps()).toBe(1)
    })

    it('leaves the bend points of the file as they are and says of none that it was given back; with the first phase shown the same key gives one back and says so', () => {
      /** "Build" to "Review" with one bend point by hand just west of "Review", on which a step to the left sets it. */
      const bent = (): ArchDocument => {
        const drawing = phasesFixture()
        const { position: at, size } = drawing.nodes[REVIEW]
        Object.assign(drawing.edges.e_build_review, { routing: 'orthogonal', waypoints: [{ x: at.x - size.width / 2 - 5, z: at.z }] })
        return drawing
      }
      open(bent(), PILOT)
      const bends = doc().edges.e_build_review.waypoints
      press('ArrowLeft')
      expect(doc().edges.e_build_review.waypoints).toBe(bends)
      expect(toasts()).toEqual([])

      open(bent(), TODAY)
      press('ArrowLeft')
      expect(toasts()).toEqual([movedShapeSays(1)])
    })
  })

  it('moves the selection one grid step, or five with Shift', () => {
    select(['a'])
    press('ArrowRight')
    expect(position('a')).toEqual({ x: 20, z: 0 })
    press('ArrowDown')
    expect(position('a')).toEqual({ x: 20, z: 20 })
    press('Shift+ArrowLeft')
    expect(position('a')).toEqual({ x: -80, z: 20 })
    press('Shift+ArrowUp')
    expect(position('a')).toEqual({ x: -80, z: -80 })
  })

  it('moves by one unit when snapping is off', () => {
    useDoc.getState().updateSettings({ snapToGrid: false })
    select(['a'])
    press('ArrowRight')
    expect(position('a')).toEqual({ x: 1, z: 0 })
    press('Shift+ArrowRight')
    expect(position('a')).toEqual({ x: 6, z: 0 })
  })

  it('keeps a bar of a Sankey where the arrows put it, and a burst of presses is one undo step', () => {
    resetApp(budget())
    const stood = { ...position('Rent') }
    select(['Rent'])
    press('ArrowLeft')
    press('ArrowLeft')
    expect(position('Rent')).toEqual({ x: stood.x - 40, z: stood.z })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -40 } })
    useDoc.getState().undo()
    expect(position('Rent')).toEqual(stood)
    expect(doc().sankeys!.sk1.hand).toBeUndefined()
  })

  it.each([
    { what: 'a bar of a Sankey', selected: ['Rent'] },
    { what: 'a whole Sankey', selected: undefined },
  ])('leaves no step to undo where a burst of presses brings $what back to where it began, and the next press is a step of its own', ({ selected }) => {
    resetApp(budget())
    select(['Fun'])
    press('ArrowLeft')
    endBurst()
    const before = doc()
    select(selected ?? Object.keys(before.nodes))
    press('ArrowLeft')
    press('ArrowLeft')
    press('ArrowRight')
    expect(useDoc.getState().past).toHaveLength(2)
    press('ArrowRight')
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(1)
    press('ArrowLeft')
    expect(useDoc.getState().past).toEqual([expect.anything(), before])
  })

  it('marks the drawing as changed where a save came between the presses of a burst that ends where it began', () => {
    resetApp(budget())
    select(['Rent'])
    useDoc.getState().markSaved()
    press('ArrowLeft')
    useDoc.getState().markSaved()
    press('ArrowRight')
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('skips locked shapes and shapes on locked layers', () => {
    useDoc.getState().updateNode('b', { locked: true })
    useDoc.getState().updateLayer('mid', { locked: true })
    select(['a', 'b', 'm'])
    press('ArrowRight')
    expect(position('a')).toEqual({ x: 20, z: 0 })
    expect(position('b')).toEqual({ x: 240, z: 0 })
    expect(position('m')).toEqual({ x: 0, z: 0 })
  })

  it('says so when everything selected is locked', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
    const before = steps()
    press('ArrowRight')
    press('ArrowRight')
    expect(position('a')).toEqual({ x: 0, z: 0 })
    expect(steps()).toBe(before)
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/^Locked shapes stay where they are/)
  })

  it('makes a burst of presses one undo step', () => {
    select(['a'])
    const before = steps()
    press('ArrowRight')
    press('ArrowRight')
    press('ArrowDown')
    press('Shift+ArrowRight')
    expect(position('a')).toEqual({ x: 140, z: 20 })
    expect(steps()).toBe(before + 1)
    undo()
    expect(position('a')).toEqual({ x: 0, z: 0 })
  })

  it('starts a new undo step after a pause', () => {
    vi.useFakeTimers({ toFake: ['performance'] })
    select(['a'])
    const before = steps()
    press('ArrowRight')
    vi.advanceTimersByTime(BURST_PAUSE_MS - 100)
    press('ArrowRight')
    vi.advanceTimersByTime(BURST_PAUSE_MS + 100)
    press('ArrowRight')
    expect(steps()).toBe(before + 2)
    undo()
    expect(position('a')).toEqual({ x: 40, z: 0 })
  })

  it('starts a new undo step when the selection changes, or after an undo', () => {
    select(['a'])
    press('ArrowRight')
    select(['b'])
    press('ArrowRight')
    expect(steps()).toBe(2)
    undo()
    expect(position('b')).toEqual({ x: 240, z: 0 })
    expect(position('a')).toEqual({ x: 20, z: 0 })
    select(['a'])
    press('ArrowRight')
    // Undo reverts exactly that press: the burst before it is not swallowed along.
    undo()
    expect(position('a')).toEqual({ x: 20, z: 0 })
  })

  it('repeats while the key is held', () => {
    select(['a'])
    press('ArrowRight')
    press('ArrowRight', document.body, { repeat: true })
    press('ArrowRight', document.body, { repeat: true })
    expect(position('a')).toEqual({ x: 60, z: 0 })
  })

  it('carries what is inside a zone, and the bend points of connectors that move as a whole', () => {
    useDoc.getState().addNode({ id: 'zone', kind: 'zone', layerId: 'base', x: 120, z: 0, size: { width: 500, depth: 300 } })
    useDoc.getState().updateEdge('ab', { waypoints: [{ x: 120, z: 40 }] })
    select(['zone'])
    press('ArrowDown')
    expect(position('zone')).toEqual({ x: 120, z: 20 })
    expect(position('a')).toEqual({ x: 0, z: 20 })
    expect(position('b')).toEqual({ x: 240, z: 20 })
    expect(position('c')).toEqual({ x: 480, z: 0 })
    expect(edge('ab').waypoints).toEqual([{ x: 120, z: 60 }])
  })
})

describe('arrows without a selection', () => {
  it('pan the view instead', () => {
    const event = press('ArrowRight')
    expect(event.defaultPrevented).toBe(true)
    press('ArrowUp')
    expect(camera.calls).toEqual([
      ['panBy', 80, 0],
      ['panBy', 0, -80],
    ])
    expect(position('a')).toEqual({ x: 0, z: 0 })
  })

  it('do not pan while a shape is selected', () => {
    select(['a'])
    press('ArrowRight')
    expect(camera.calls).toEqual([])
    select(['a'], ['ab'])
    press('ArrowRight')
    expect(camera.calls).toEqual([])
  })

  it('pan while only a connector is selected: there is no shape for them to nudge', () => {
    select([], ['ab'])
    const event = press('ArrowRight')
    expect(event.defaultPrevented).toBe(true)
    expect(camera.calls).toEqual([['panBy', 80, 0]])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
  })
})

describe('undo and redo', () => {
  it('walk back and forth through the history', () => {
    expect(runCommand('edit.undo')).toBe(false)
    select(['a'])
    press('ArrowRight')
    press('Mod+Z')
    expect(position('a')).toEqual({ x: 0, z: 0 })
    press('Shift+Mod+Z')
    expect(position('a')).toEqual({ x: 20, z: 0 })
    press('Mod+Z')
    press('Mod+Y')
    expect(position('a')).toEqual({ x: 20, z: 0 })
    expect(runCommand('edit.redo')).toBe(false)
  })

  it('leave ⌘Z to the text field while typing', () => {
    select(['a'])
    press('ArrowRight')
    const input = document.createElement('input')
    document.body.appendChild(input)
    const event = press('Mod+Z', input)
    expect(event.defaultPrevented).toBe(false)
    expect(position('a')).toEqual({ x: 20, z: 0 })
    input.remove()
  })
})

describe('duplicate and delete', () => {
  it('duplicates next to the originals, as one block, and selects the copies', () => {
    select(['a', 'b'])
    press('Mod+D')
    const { nodeIds, edgeIds } = ui().selection
    expect(nodeIds).toHaveLength(2)
    expect(nodeIds.map((id) => node(id).label)).toEqual(['Client', 'Route'])
    // The cylinder has the place at their right: the two go as one block under themselves, 40 under the name of the diamond.
    expect(nodeIds.map((id) => position(id))).toEqual([
      { x: 0, z: 150 },
      { x: 240, z: 150 },
    ])
    // The connector between them came along, with its look.
    expect(edgeIds).toHaveLength(1)
    expect(edge(edgeIds[0])).toMatchObject({ source: { nodeId: nodeIds[0] }, target: { nodeId: nodeIds[1] }, routing: 'curved' })
    expect(edge(edgeIds[0]).style.dash).toBe('dashed')
    expect(Object.keys(doc().nodes)).toHaveLength(6)
    undo()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
  })

  it('keeps copies on the layers of their originals', () => {
    select(['a', 'm'])
    runCommand('edit.duplicate')
    expect(ui().selection.nodeIds.map((id) => node(id).layerId)).toEqual(['base', 'mid'])
  })

  it('needs a shape to duplicate', () => {
    select([], ['ab'])
    expect(runCommand('edit.duplicate')).toBe(false)
  })

  it('deletes the selected shapes and connectors, and what was attached to the shapes', () => {
    select(['a'], ['bc'])
    press('Backspace')
    expect(Object.keys(doc().nodes).sort()).toEqual(['b', 'c', 'm'])
    expect(Object.keys(doc().edges)).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    undo()
    expect(Object.keys(doc().edges).sort()).toEqual(['ab', 'bc'])
  })

  it('does not delete locked shapes', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a', 'b'])
    press('Delete')
    expect(Object.keys(doc().nodes).sort()).toEqual(['a', 'c', 'm'])
    select(['a'])
    press('Delete')
    expect(node('a')).toBeDefined()
    expect(toasts().at(-1)).toMatch(/^Locked shapes cannot be deleted/)
  })

  it('swallows the key without acting when nothing is selected', () => {
    const event = press('Backspace')
    expect(event.defaultPrevented).toBe(true)
    expect(Object.keys(doc().nodes)).toHaveLength(4)
  })

  /*
   * The simple UI (UI-v2): where its place line speaks, Delete says what went, with Undo's key
   * (src/factory/words/deleted.ts); the classic UI's Delete says nothing. Each case ends with the classic UI in
   * use and no folder come.
   */
  describe('in the simple UI, where its place line speaks', () => {
    beforeEach(() => {
      startShell('lean')
      folderHasCome()
    })
    afterEach(() => {
      startShell(null)
      asWhereNoFolderCame()
    })

    it('says what went: the shape by its name, with the connectors that went with it and the selected ones, each once; several shapes by their number', () => {
      expect(lineSpeaks()).toBe(true)
      select(['a'], ['bc'])
      press('Backspace')
      expect(toasts()).toEqual([deletedSays({ name: 'Client', shapes: 1, connectors: 2 }, shortcutLabel('edit.undo'))])
      expect(ui().toasts.at(-1)?.tone).toBe('success')
      undo()
      select(['b', 'c'], ['ab'])
      press('Delete')
      expect(toasts().at(-1)).toBe(deletedSays({ shapes: 2, connectors: 2 }, shortcutLabel('edit.undo')))
      undo()
      select([], ['ab'])
      press('Delete')
      expect(toasts().at(-1)).toBe(deletedSays({ shapes: 0, connectors: 1 }, shortcutLabel('edit.undo')))
    })

    it('says in one sentence what went and the layer that went with its last thing, where the delete took the last thing off a layer: the layer’s own sentence is not said beside it', () => {
      const [mid] = doc().layers.filter((layer) => layer.id === 'mid')
      select(['m'])
      press('Delete')
      expect(toasts()).toEqual([deletedSays({ name: 'Cache', shapes: 1, connectors: 0 }, shortcutLabel('edit.undo'), leftEmptyTold({ gone: [mid], locked: [] }))])
      expect(ui().toasts.at(-1)?.tone).toBe('success')
      expect(doc().layers.some((layer) => layer.id === 'mid')).toBe(false)
    })

    it('takes that delete back whole by one Undo, the shape and its layer, while the history stands as the delete left it; Redo then takes its two steps one at a time, the layer’s own rule makes no step of its own, and nothing is said on the way', () => {
      const [before, was] = [doc(), steps()]
      select(['m'])
      press('Delete')
      const [after, said] = [doc(), toasts()]
      expect(steps()).toBe(was + 2)
      runCommand('edit.undo')
      expect([doc(), steps()]).toEqual([before, was])
      runCommand('edit.redo')
      expect([node('m'), layerIds(), steps()]).toEqual([undefined, ['base', 'mid', 'top'], was + 1])
      runCommand('edit.redo')
      expect([doc(), steps(), useDoc.getState().future]).toEqual([after, was + 2, []])
      expect(toasts()).toEqual(said)
    })

    it('takes one step by Undo once the history has moved on from that delete: the deed that came after it, then the layer, then the shape', () => {
      select(['m'])
      press('Delete')
      useDoc.getState().updateNode('a', { label: 'Renamed' })
      runCommand('edit.undo')
      expect([node('a').label, layerIds()]).toEqual(['Client', ['base', 'top']])
      runCommand('edit.undo')
      expect([node('m'), layerIds()]).toEqual([undefined, ['base', 'mid', 'top']])
      runCommand('edit.undo')
      expect(node('m').layerId).toBe('mid')
    })
  })

  it('in the classic UI a delete that takes the last thing off a layer says the layer’s own sentence alone, and Undo takes one step at a time: the layer, then the shape (a guard)', () => {
    const [mid] = doc().layers.filter((layer) => layer.id === 'mid')
    select(['m'])
    press('Delete')
    expect(toasts()).toEqual([leftEmptySentence({ gone: [mid], locked: [] })])
    runCommand('edit.undo')
    expect([node('m'), layerIds()]).toEqual([undefined, ['base', 'mid', 'top']])
    runCommand('edit.undo')
    expect(node('m').layerId).toBe('mid')
  })

  it('says nothing at a delete with no line speaking, in the classic UI and with the interface of the simple UI hidden; and locked shapes say their refusal as before (a guard)', () => {
    select(['a'], ['bc'])
    press('Backspace')
    expect(toasts()).toEqual([])
    startShell('lean')
    folderHasCome()
    ui().setShowUI(false)
    select(['b'])
    press('Delete')
    expect([toasts(), Object.keys(doc().nodes).sort()]).toEqual([[], ['c', 'm']])
    ui().setShowUI(true)
    useDoc.getState().updateNode('c', { locked: true })
    select(['c'])
    press('Delete')
    expect(toasts().at(-1)).toMatch(/^Locked shapes cannot be deleted/)
    startShell(null)
    asWhereNoFolderCame()
  })
})

describe('lock', () => {
  it('locks the selection, and unlocks it when all of it is locked', () => {
    select(['a', 'b'])
    press('Shift+Mod+L')
    expect([node('a').locked, node('b').locked]).toEqual([true, true])
    press('Shift+Mod+L')
    expect([node('a').locked, node('b').locked]).toEqual([false, false])
    useDoc.getState().updateNode('a', { locked: true })
    press('Shift+Mod+L')
    expect([node('a').locked, node('b').locked]).toEqual([true, true])
  })

  it('unlocks everything at once', () => {
    useDoc.getState().updateNodes(['a', 'm'], { locked: true })
    runCommand('edit.unlockAll')
    expect(Object.values(doc().nodes).some((n) => n.locked)).toBe(false)
    expect(runCommand('edit.unlockAll')).toBe(false)
  })
})

describe('Enter on a band of a Sankey', () => {
  const SALARY = 'e-Salary-Budget'
  const PLAIN = 'plain'
  const AMOUNT = { type: 'amount', id: SALARY }

  beforeEach(() => {
    const drawing = budget()
    drawing.edges[PLAIN] = createEdge({ id: PLAIN, source: 'Rent', target: 'Food' })
    resetApp(drawing)
  })
  afterEach(() => startShell(null))

  it('opens its amount in place by a hidden command of its own id', () => {
    expect(getCommand('edit.amount')).toMatchObject({ title: AMOUNT_TITLE, group: 'Edit', keys: ['Enter'], hidden: true })
    select([], [SALARY])
    press('Enter')
    expect([ui().editing, ui().dialog]).toEqual([AMOUNT, null])
  })

  it('opens its amount in the simple UI too, where Enter opens the text of a plain connector', () => {
    startShell('lean')
    select([], [SALARY])
    press('Enter')
    expect(ui().editing).toEqual(AMOUNT)
    ui().setEditing(null)
    select([], [PLAIN])
    press('Enter')
    expect(ui().editing).toEqual({ type: 'edge', id: PLAIN })
  })

  it('keeps Shift+Enter for the label of the band', () => {
    select([], [SALARY])
    press('Shift+Enter')
    expect(ui().editing).toEqual({ type: 'edge', id: SALARY })
  })

  it('does on a plain connector, on a bar and on two bands what it did: no amount opens', () => {
    for (const [nodeIds, edgeIds] of [[[], [PLAIN]], [['Salary'], []], [[], [SALARY, 'e-Other-Budget']]] as const) {
      select([...nodeIds], [...edgeIds])
      expect(getCommand('edit.amount')!.enabled?.(), JSON.stringify({ nodeIds, edgeIds })).toBeFalsy()
      press('Enter')
      expect(ui().editing?.type).not.toBe('amount')
      ui().setEditing(null)
      ui().openDialog(null)
    }
  })
})
