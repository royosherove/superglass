// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, resetApp, select, toasts } from '../../../commands/defs/testkit'
import { pressPhase } from '../../../commands/phaseShownTestkit'
import { runCommand } from '../../../commands/registry'
import { createEdge, createLayer, createNode } from '../../../model/defaults'
import { zoneOfNode } from '../../../model/factory'
import { thereIn, withShapesAsOf } from '../../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../../model/types'
import { parseDocument, serializeDocument } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { noRoom } from './sentences'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
/** No canvas is mounted here: there is no stage to look at. */
vi.mock('../../../scene/layerMotion/seen', () => ({ stageSeen: () => null }))

/** How often a press asked for the drawing as the stage draws it. */
const asks = vi.hoisted(() => ({ drawn: 0 }))
vi.mock('../../../scene/handles/ridersInZone', async (original) => {
  const real = await original<typeof import('../../../scene/handles/ridersInZone')>()
  return {
    ...real,
    moveStartsIn: (fromPhaseOn: boolean) => {
      if (fromPhaseOn) asks.drawn++
      return real.moveStartsIn(fromPhaseOn)
    },
  }
})

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const LATER = [PILOT, SCALE]
const PHASES = [TODAY, PILOT, SCALE]
const SHAPES = ['arrange.shapes.right', 'arrange.shapes.down']
const LAYER = ['arrange.layer.right', 'arrange.layer.down']
const FOUR = [...SHAPES, ...LAYER]

/*
 * A wharf: a layer of its own, far south of the line of the fixture of phases, with a pier (a zone) that stands
 * further east and is wider from "Pilot" on. Each shape is named by its id.
 *
 *   crate   in the pier in every phase
 *   drum    beside the pier in the file; "Pilot" draws the pier round it. It says no later place
 *   coil    far east in the file, moved into the pier from "Pilot" on
 *   reel    comes in with "Pilot", in the pier as "Pilot" draws it
 *   spool   comes in with "Pilot", in the pier as "Pilot" draws it
 *   sack    (only where asked for) in the pier of the file; "Pilot" draws the pier clear of it
 *
 * A bent connector from the crate to the drum is of every phase; one from the reel to the spool comes in with "Pilot".
 */
const WHARF = 'l_wharf'
const PIER = 'n_pier'
const [CRATE, DRUM, COIL, REEL, SPOOL, SACK] = ['n_crate', 'n_drum', 'n_coil', 'n_reel', 'n_spool', 'n_sack']
const IN_THE_PIER = [CRATE, DRUM, COIL, REEL, SPOOL]
const [OLD_LINE, NEW_LINE] = ['e_crate_drum', 'e_reel_spool']

function wharf(marks: { sack?: boolean; later?: boolean } = {}): ArchDocument {
  const made = phasesFixture()
  made.layers.push(createLayer('The wharf', 1, WHARF))
  const box = (id: ID, x: number, z: number, more: Partial<NodeItem> = {}): void => {
    made.nodes[id] = { ...createNode({ id, kind: 'box', label: id, layerId: WHARF, x, z }), ...more }
  }
  made.nodes[PIER] = {
    ...createNode({ id: PIER, kind: 'zone', label: PIER, layerId: WHARF, x: 0, z: 3000 }),
    size: { width: 700, depth: 1200, height: 4 },
    later: [{ from: PILOT, position: { x: 1150, z: 3000 }, size: { width: 2600 } }],
  }
  box(CRATE, 113, 2893)
  box(DRUM, 1307, 3411)
  box(COIL, 4011, 2607, { later: [{ from: PILOT, position: { x: 617, z: 3293 } }] })
  box(REEL, 2003, 2713, { phase: PILOT })
  box(SPOOL, 911, 3107, { phase: PILOT })
  if (marks.sack) box(SACK, -247, 3203)
  made.edges[OLD_LINE] = { ...createEdge({ id: OLD_LINE, source: CRATE, target: DRUM, routing: 'orthogonal' }), waypoints: [{ x: 113, z: 3411 }] }
  made.edges[NEW_LINE] = { ...createEdge({ id: NEW_LINE, source: REEL, target: SPOOL, routing: 'orthogonal' }), waypoints: [{ x: 2003, z: 3107 }], phase: PILOT }
  if (marks.later !== false) return made
  // No shape says a later place or size: the file has the pier and the coil where "Pilot" draws them above.
  const drawn = withShapesAsOf(made, PILOT)
  for (const id of Object.keys(made.nodes)) made.nodes[id] = { ...drawn.nodes[id] }
  for (const shape of Object.values(made.nodes)) delete shape.later
  return made
}

const steps = () => useDoc.getState().past.length
const isShapesCommand = (command: string): boolean => SHAPES.includes(command)

/** Opens a drawing in the view "Phases" with the wharf in hand, these shapes selected and that phase in hand; null: none. */
function open(made: ArchDocument, phase: string | null, ids: string[] = []): ArchDocument {
  resetApp(made)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', activeLayerId: WHARF })
  select(ids)
  pressPhase(phase)
  asks.drawn = 0
  return doc()
}

/** Opens the wharf and presses that command on the shapes of the pier: "Arrange the shapes" on a selection of them, "Arrange this layer" on the layer. */
function arrangeThePier(command: string, phase: string | null, made = wharf(), ids = IN_THE_PIER): ArchDocument {
  const was = open(made, phase, isShapesCommand(command) ? ids : [])
  runCommand(command)
  return was
}

const placeIn = (drawing: ArchDocument, phase: string, id: ID): Vec2 => withShapesAsOf(drawing, phase).nodes[id].position
const zoneIn = (drawing: ArchDocument, phase: string, id: ID): ID | null => {
  const drawn = withShapesAsOf(drawing, phase)
  return zoneOfNode(drawn, drawn.nodes[id])?.id ?? null
}

/** What a phase draws of the open diagram: each shape and each connector that is there, as drawn. */
function drawnIn(drawing: ArchDocument, phase: string): { shapes: Record<ID, unknown>; connectors: Record<ID, unknown> } {
  const drawn = withShapesAsOf(drawing, phase)
  const there = thereIn(drawing, phase, null)
  const shapes = Object.fromEntries(there.shapes.map((id) => [id, { ...drawn.nodes[id], later: undefined }]))
  return { shapes, connectors: Object.fromEntries(there.connectors.map((id) => [id, drawn.edges[id]])) }
}

/** One Undo gives back the document of before, and Redo the one that the press left. */
function oneStepOfUndo(was: ArchDocument, told: string): void {
  expect(steps(), told).toBe(1)
  const left = doc()
  useDoc.getState().undo()
  expect(doc(), told).toBe(was)
  useDoc.getState().redo()
  expect(doc(), told).toBe(left)
}

afterEach(() => pressPhase(null))

describe('Arrange the shapes and Arrange this layer with a later phase in hand', () => {
  it.each(FOUR)('%s moves every shape that the phase draws in the zone and leaves each in that zone, whatever the file says of it', (command) => {
    for (const phase of LATER) {
      const was = arrangeThePier(command, phase)
      const told = `${command} ${phase}`
      oneStepOfUndo(was, told)
      for (const id of IN_THE_PIER) {
        expect(zoneIn(was, phase, id), `${told} ${id} before`).toBe(PIER)
        expect(placeIn(doc(), phase, id), `${told} ${id} moved`).not.toEqual(placeIn(was, phase, id))
        expect(zoneIn(doc(), phase, id), `${told} ${id} after`).toBe(PIER)
      }
      expect(toasts().join(' '), told).not.toContain('Show an earlier phase')
    }
  })

  it.each(SHAPES)('%s never sets a shape that the phase draws beside the zone down in it: with no room it writes nothing and says so', (command) => {
    for (const phase of LATER) {
      const ids = [...IN_THE_PIER, SACK]
      const was = arrangeThePier(command, phase, wharf({ sack: true }), ids)
      expect(zoneIn(was, phase, SACK), phase).toBeNull()
      expect(zoneIn(doc(), phase, SACK), phase).toBeNull()
      if (steps() > 0) continue
      expect(doc(), phase).toBe(was)
      expect(toasts(), phase).toEqual([noRoom({ shapes: ids.length, apart: true }, command.endsWith('down') ? 'down' : 'right')])
    }
  })

  it.each(FOUR)('%s leaves every earlier phase as it was drawn, shapes and connectors, and the file reads back as it was written', (command) => {
    for (const phase of LATER) {
      const was = arrangeThePier(command, phase)
      const told = `${command} ${phase}`
      expect(steps(), told).toBe(1)
      for (const earlier of PHASES.slice(0, PHASES.indexOf(phase))) expect(drawnIn(doc(), earlier), `${told} ${earlier}`).toEqual(drawnIn(was, earlier))
      const text = serializeDocument(doc())
      const read = parseDocument(text)
      expect(read.repairs, told).toBe(0)
      expect(serializeDocument(read.doc), told).toBe(text)
    }
  })

  it.each(FOUR)('%s sets the shapes where it sets them, with no phase shown, in a drawing whose file is what that phase draws', (command) => {
    for (const made of [wharf, () => wharf({ later: false })]) {
      for (const phase of LATER) {
        arrangeThePier(command, phase, made())
        expect(steps(), `${command} ${phase}`).toBe(1)
        const set = Object.fromEntries(IN_THE_PIER.map((id) => [id, placeIn(doc(), phase, id)]))
        // The same drawing with what the phase draws written into the file, and "Show only" on what the phase draws.
        const flat = structuredClone(withShapesAsOf(made(), phase))
        for (const shape of Object.values(flat.nodes)) delete shape.later
        open(flat, null, isShapesCommand(command) ? IN_THE_PIER : [])
        useUI.getState().showOnly(thereIn(flat, phase, null).shapes)
        runCommand(command)
        expect(steps(), `${command} ${phase}`).toBe(1)
        expect(set, `${command} ${phase}`).toEqual(Object.fromEntries(IN_THE_PIER.map((id) => [id, doc().nodes[id].position])))
        useUI.getState().showOnly(null)
      }
    }
  })

  it.each(FOUR)('%s keeps the hand-made route of a connector of an earlier phase in the file, routes a connector that comes in with the phase, and counts that one alone', (command) => {
    const was = arrangeThePier(command, PILOT)
    expect(steps()).toBe(1)
    expect(doc().edges[OLD_LINE]).toBe(was.edges[OLD_LINE])
    expect(doc().edges[NEW_LINE].waypoints).not.toEqual(was.edges[NEW_LINE].waypoints)
    expect(toasts()[1]).toMatch(/^1 hand-made route went with the old arrangement\./)
    // From "Scale" on both connectors are of an earlier phase: neither is written, and no route is said to have gone.
    const then = arrangeThePier(command, SCALE)
    expect(steps()).toBe(1)
    for (const id of [OLD_LINE, NEW_LINE]) expect(doc().edges[id], id).toBe(then.edges[id])
    expect(toasts().join(' ')).not.toContain('hand-made')
  })

  it.each(FOUR)('%s with the first phase in hand writes the file, for every phase: no shape says a later place and the drawing as drawn is not asked for', (command) => {
    // Under "Today" the wharf holds the crate and the sack alone, both in the pier.
    const made = wharf({ sack: true })
    for (const id of [DRUM, COIL]) delete made.nodes[id]
    delete made.edges[OLD_LINE]
    const was = arrangeThePier(command, TODAY, made, [CRATE, SACK])
    oneStepOfUndo(was, command)
    for (const id of [CRATE, SACK]) {
      expect(doc().nodes[id].position, id).not.toEqual(was.nodes[id].position)
      expect(doc().nodes[id].later, id).toBeUndefined()
    }
    expect(asks.drawn).toBe(0)
  })
})

describe('the cost of one press with a later phase in hand', () => {
  it.each(FOUR)('%s asks for the drawing as the stage draws it once before it writes, with 400 shapes arranged', (command) => {
    // The wharf with no pier: twenty rows of twenty shapes, each row joined shape to shape, every tenth shape moved from "Pilot" on.
    const made = wharf()
    for (const id of [PIER, ...IN_THE_PIER]) delete made.nodes[id]
    for (const id of [OLD_LINE, NEW_LINE]) delete made.edges[id]
    const many: ID[] = []
    for (let at = 0; at < 400; at++) {
      const id = `n_cask_${at}`
      const [x, z] = [300 + (at % 20) * 307 + (at % 7), 2400 + Math.floor(at / 20) * 211 + (at % 5)]
      many.push(id)
      made.nodes[id] = { ...createNode({ id, kind: 'box', label: id, layerId: WHARF, x, z }), ...(at % 10 === 0 ? { later: [{ from: PILOT, position: { x: x + 40, z: z + 60 } }] } : {}) }
      if (at % 20 > 0) made.edges[`e_cask_${at}`] = createEdge({ id: `e_cask_${at}`, source: `n_cask_${at - 1}`, target: id })
    }
    const was = open(made, PILOT, isShapesCommand(command) ? many : [])
    let before: number | undefined
    const stop = useDoc.subscribe(() => (before ??= asks.drawn))
    runCommand(command)
    stop()
    expect(toasts()[0]).toMatch(/^Arranged /)
    expect(steps()).toBe(1)
    expect(many.filter((id) => placeIn(doc(), PILOT, id) !== placeIn(was, PILOT, id)).length).toBeGreaterThan(300)
    expect(before).toBe(1)
    expect(asks.drawn).toBeLessThanOrEqual(3)
  })
})
