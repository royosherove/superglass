// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { duplicateSelection } from '../../commands/clipboard'
import { endBurst } from '../../commands/burst'
import { changeShapes } from '../../commands/changeShape'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts } from '../../commands/defs/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { runCommand } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID, LaterShape, NodeItem } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { setPosition, setSize } from '../../ui/inspector/edits'
import { movedFromPhaseOn, renamedFromPhaseOn, resizedFromPhaseOn } from '../../ui/phases/statusVoice'
import { createMoveGesture } from '../interaction/gestures/move'
import type { PointerSample } from '../interaction/pointer'
import { nameShapes } from '../overlay/labelCommit'
import { startResize } from './nodeDrags'
import { RESIZE_HANDLES, resizeHandlePoint } from './resizeMath'

/*
 * A shape that no earlier phase draws and that says something of the phase in hand all the same: "Read the
 * change" stands inside the reviewer agent, which comes in with "Pilot", and says what it is from "Pilot" on. What
 * a person does to it with "Pilot" shown is what "Pilot" then draws, by every door of the hand.
 *
 * The scene is a stand-in camera that looks straight down with one pixel per world unit.
 */
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: (_x: number, y: number) => -y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
  stageOnPage: () => null,
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('../interaction/stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))

beforeAll(() => registerAllCommands())
afterEach(() => pressPhase(null))

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const READ = 'n_reviewer_agent_read'
const ROOM = 'n_room'
const HOLDER = 'n_reviewer_agent'

/** What "Read the change" says from "Pilot" on: each thing that an entry can say, so that each is drawn over the shape itself. */
const OF_PILOT: LaterShape = { from: PILOT, concept: 'queue', label: 'Read it twice', position: { x: 600, z: 360 }, size: { width: 200, depth: 160, height: 60 } }
const OF_SCALE: LaterShape = { from: SCALE, label: 'Read by the rules' }

/** The drawing, with a zone beside the shape that says a place and a size from "Pilot" on. */
function comesLate(): ArchDocument {
  const drawing = phasesFixture()
  drawing.settings.snapToGrid = false
  const inside = drawing.diagrams![FIXTURE_INSIDE]
  inside.nodes[READ].later = [OF_PILOT, OF_SCALE]
  inside.nodes[ROOM] = { ...createNode({ id: ROOM, kind: 'zone', label: 'Room', layerId: inside.groundLayerId, x: 0, z: 1500 }), later: [{ from: PILOT, position: { x: 0, z: 1800 }, size: { width: 640 } }] }
  return drawing
}

/** Opens the diagram inside the reviewer agent with that phase shown and this shape selected. */
function open(phase: ID, id: ID): ArchDocument {
  resetApp(comesLate())
  expect(useDoc.getState().enterDiagram(HOLDER)).toBe(true)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', activeLayerId: doc().groundLayerId })
  pressPhase(phase)
  select([id])
  useDoc.setState({ past: [], future: [] })
  endBurst()
  return doc()
}

const drawn = (drawing: ArchDocument, id: ID, phase: ID): NodeItem => shapeAsOf(drawing, drawing.nodes[id], phase)
const NONE = { shift: false, alt: false, mod: false }

function drag(id: ID, by: { x: number; z: number }): void {
  const from = drawn(doc(), id, PILOT).position
  const at = (part: number): PointerSample => ({ clientX: from.x + part * by.x, clientY: from.z + part * by.z, mods: NONE })
  const gesture = createMoveGesture({ ...at(0), pointerId: 1, pointerType: 'mouse' }, id, null)
  for (const part of [0.5, 1]) gesture.move(at(part))
  gesture.release(at(1))
}

function pullCorner(id: ID, by: { x: number; z: number }): void {
  const corner = RESIZE_HANDLES.find((handle) => handle.id === 'se')!
  const from = resizeHandlePoint(drawn(doc(), id, PILOT), corner)
  const at = (part: number) => ({ button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: from.x + part * by.x, clientY: from.z + part * by.z, ctrlKey: true, bubbles: true })
  const nativeEvent = new PointerEvent('pointerdown', at(0))
  startResize({ ...at(0), nativeEvent, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>, id, corner, 'nwse-resize')
  for (const [type, part] of [['pointermove', 0.5], ['pointermove', 1], ['pointerup', 1]] as const) window.dispatchEvent(new PointerEvent(type, at(part)))
}

type Wanted = Partial<Pick<NodeItem, 'label' | 'position' | 'concept' | 'kind'>> & { size?: Partial<NodeItem['size']> }

/** Each door of the hand with what "Pilot" is then to draw. */
const DOORS: ReadonlyArray<readonly [name: string, id: ID, act: () => void, wanted: Wanted]> = [
  ['a drag', READ, () => drag(READ, { x: 90, z: 60 }), { position: { x: 690, z: 420 } }],
  ['an arrow key', READ, () => runCommand('edit.nudge.right'), { position: { x: 601, z: 360 } }],
  ['the field X', READ, () => setPosition([READ], 'x', 40), { position: { x: 40, z: 360 } }],
  ['a new name', READ, () => nameShapes([READ], 'Read it once'), { label: 'Read it once' }],
  ['a corner that is pulled', READ, () => pullCorner(READ, { x: 40, z: 20 }), { size: { width: 240, depth: 180 } }],
  ['the field Width', READ, () => setSize([READ], 'width', 280), { size: { width: 280, depth: 160 } }],
  ['a change of shape', READ, () => changeShapes({ concept: 'database' }, 'Database', 'list'), { concept: 'database' }],
  ['a drag of a zone', ROOM, () => drag(ROOM, { x: 50, z: 70 }), { position: { x: 50, z: 1870 } }],
  ['a width of a zone', ROOM, () => setSize([ROOM], 'width', 700), { size: { width: 700 } }],
]

describe('a shape of a diagram that comes in with the phase shown, and that says something of that phase', () => {
  it('is a drawing that a file holds as it is', () => {
    expect(readAgain(comesLate())).toMatchObject(READ_AS_WRITTEN)
  })

  it.each(DOORS)('%s is what the phase then draws, a later phase keeps its own words, and one Undo gives the same file back', (_name, id, act, wanted) => {
    const was = open(PILOT, id)
    const text = serializeDocument(flattenToRoot(was))
    act()
    endBurst()
    const now = doc()
    expect(drawn(now, id, PILOT)).toMatchObject(wanted)
    expect(now.nodes[id].later?.at(-1)).toEqual(was.nodes[id].later?.at(-1)?.from === SCALE ? OF_SCALE : expect.objectContaining({ from: PILOT }))
    expect({ ...now.nodes[id], later: undefined }).toEqual({ ...was.nodes[id], later: undefined })
    expect(readAgain(flattenToRoot(now))).toMatchObject(READ_AS_WRITTEN)
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(serializeDocument(flattenToRoot(doc()))).toBe(text)
  })

  it('a copy is made of what the phase draws, comes in with the phase, and moves as any shape of the phase does', () => {
    const was = open(PILOT, READ)
    expect(duplicateSelection()).toBe(true)
    const [copy] = useUI.getState().selection.nodeIds
    expect(drawn(doc(), copy, PILOT)).toMatchObject({ label: OF_PILOT.label, concept: 'queue', size: OF_PILOT.size, phase: PILOT })
    expect(doc().nodes[READ]).toEqual(was.nodes[READ])
    const { x, z } = drawn(doc(), copy, PILOT).position
    drag(copy, { x: 90, z: 60 })
    expect(drawn(doc(), copy, PILOT).position).toEqual({ x: x + 90, z: z + 60 })
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(serializeDocument(flattenToRoot(doc()))).toBe(serializeDocument(flattenToRoot(was)))
  })

  it('with a still later phase shown the change counts from that phase on, and the one before draws what it drew', () => {
    const was = open(SCALE, READ)
    setPosition([READ], 'x', 40)
    expect(drawn(doc(), READ, SCALE).position).toEqual({ x: 40, z: 360 })
    expect(drawn(doc(), READ, PILOT)).toEqual({ ...drawn(was, READ, PILOT), later: doc().nodes[READ].later })
  })

  it('nothing is said of an earlier phase: none draws the shape', () => {
    for (const [act, said] of [[() => setPosition([READ], 'x', 40), movedFromPhaseOn], [() => setSize([READ], 'width', 280), resizedFromPhaseOn], [() => nameShapes([READ], 'Read it once'), renamedFromPhaseOn]] as const) {
      const was = open(PILOT, READ)
      act()
      expect(doc()).not.toBe(was)
      expect(said(was, doc(), PILOT)).toEqual([])
      expect(drawn(doc(), READ, TODAY)).toEqual({ ...drawn(was, READ, TODAY), later: doc().nodes[READ].later })
    }
  })

  it('the message of a change of shape says what the shape is now and that the name and the size of the phase went, and names no phase that draws it so', () => {
    open(PILOT, READ)
    changeShapes({ concept: 'database' }, 'Database', 'list')
    expect(toasts()).toEqual([expect.stringMatching(/^Read it twice changed to Database\. It is called Read the change now, and the size this phase gave it is gone\. \S+ turns it back\.$/)])
    expect(drawn(doc(), READ, PILOT).label).toBe('Read the change')
  })

  it('that message names the later phase that still draws the shape as another', () => {
    const was = open(PILOT, READ)
    useDoc.getState().apply((draft) => void draft.nodes[READ].later?.splice(1, 1, { from: SCALE, concept: 'code-review' }))
    expect(drawn(was, READ, PILOT).concept).toBe('queue')
    changeShapes({ concept: 'database' }, 'Database', 'list')
    expect(toasts()).toEqual([expect.stringContaining('“Scale”')])
    expect(toasts()[0]).not.toContain('“Pilot”')
  })
})
