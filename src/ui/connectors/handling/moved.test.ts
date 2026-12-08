// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { arrangeCommands } from '../../../commands/defs/arrange'
import { editCommands } from '../../../commands/defs/edit'
import { resetApp } from '../../../commands/defs/testkit'
import { splitDefs } from '../../../commands/meta'
import { planMoves } from '../../../commands/move'
import { registerCommands, runCommand } from '../../../commands/registry'
import type { ArchDocument, ID } from '../../../model/types'
import { tiny } from '../../../samples/testing'
import { movedShapeSays } from '../../../scene/handles/bendRemoval'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { loopsOf } from './loops'
import { bendsGivenBack } from './moved'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())

/**
 * Rule D for shapes moved by a command: a nudge with the arrow keys, Align and Distribute give
 * back the bend points beside a shape that moved alone where the line would loop, in the command's own undo
 * step, with the drag's toast. Each is run as a person runs it, through the registry.
 */

const doc = (): ArchDocument => useDoc.getState().doc
const past = (): number => useDoc.getState().past.length
const toasts = (): string[] => useUI.getState().toasts.map((t) => t.message)
const select = (nodeIds: ID[]): void => useUI.getState().select({ nodeIds, edgeIds: [] })

/** Client > Route with its one leg slid 60 units, past Client's lower side: two bend points, and no loop. */
const SLID = [{ x: -98.75, z: 60 }, { x: -56.25, z: 60 }]

function slidTiny(change: (d: ArchDocument) => void = () => {}): ArchDocument {
  const base = tiny()
  const next: ArchDocument = JSON.parse(JSON.stringify(base))
  next.edges.e_ab.waypoints = SLID.map((w) => ({ ...w }))
  change(next)
  return next
}

beforeAll(() => {
  registerCommands(splitDefs([...editCommands(), ...arrangeCommands()]))
})

beforeEach(() => {
  resetApp(slidTiny())
})

/**
 * Runs a command that moves `movedId` alone and holds rule D: the move by itself would leave Client > Route
 * looping; after the command it does not, the toast says how many bend points went, and ONE step back puts
 * the shape and the bend points where they were.
 */
function holdsRuleD(run: () => void, movedId: ID): void {
  const before = doc()
  const steps = past()
  expect(loopsOf(before, 'e_ab')).toBe(0)
  run()
  const after = doc()
  expect(after.nodes[movedId].position).not.toEqual(before.nodes[movedId].position)
  // The same move with the bend points left as they were: the line loops.
  const alone: ArchDocument = { ...before, nodes: { ...before.nodes, [movedId]: { ...before.nodes[movedId], position: after.nodes[movedId].position } } }
  expect(loopsOf(alone, 'e_ab')).toBeGreaterThan(0)
  expect(loopsOf(after, 'e_ab')).toBe(0)
  const gone = SLID.length - (after.edges.e_ab.waypoints?.length ?? 0)
  expect(gone).toBeGreaterThan(0)
  expect(toasts()).toEqual([movedShapeSays(gone)])
  expect(past()).toBe(steps + 1)
  useDoc.getState().undo()
  expect(doc()).toEqual(before)
}

describe('rule D after a shape is moved by a command', () => {
  it('a nudge with an arrow key gives back the bend points that would make the line loop', () => {
    select(['n_a'])
    holdsRuleD(() => runCommand('edit.nudge.right'), 'n_a')
  })

  it('quick presses stay one undo step, the bend points with them', () => {
    const before = doc()
    select(['n_a'])
    runCommand('edit.nudge.right')
    runCommand('edit.nudge.right')
    runCommand('edit.nudge.right')
    expect(doc().nodes.n_a.position.x).toBe(-140)
    expect(doc().edges.e_ab.waypoints).toBeUndefined()
    expect(loopsOf(doc(), 'e_ab')).toBe(0)
    expect(toasts()).toEqual([movedShapeSays(2)])
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('a big nudge does the same', () => {
    select(['n_a'])
    holdsRuleD(() => runCommand('edit.nudgeBig.right'), 'n_a')
  })

  it('Align does the same: Client lined up with a shape that stands further right', () => {
    // Database stands above the two, further right than Client, and is locked: Client lines up with it.
    resetApp(
      slidTiny((d) => {
        d.nodes.n_c.position = { x: -140, z: -260 }
        d.nodes.n_c.locked = true
      }),
    )
    select(['n_a', 'n_c'])
    holdsRuleD(() => runCommand('arrange.alignRight'), 'n_a')
  })

  it('Distribute does the same: Route, moved toward Client to stand evenly between its neighbours', () => {
    // Database stands nearer: Route, in the middle, is the one that moves, toward Client.
    resetApp(
      slidTiny((d) => {
        d.nodes.n_c.position = { x: 150, z: 0 }
      }),
    )
    select(['n_a', 'n_b', 'n_c'])
    holdsRuleD(() => runCommand('arrange.distributeX'), 'n_b')
  })

  it('leaves the bend points where nothing would loop, and those of a connector whose two shapes move together', () => {
    const before = doc()
    // Client nudged away from Route: nothing loops.
    select(['n_a'])
    runCommand('edit.nudge.left')
    expect(doc().edges.e_ab.waypoints).toEqual(SLID)
    expect(toasts()).toEqual([])
    // Both ends nudged: the bend points move along, as they always did.
    resetApp(slidTiny())
    select(['n_a', 'n_b'])
    runCommand('edit.nudge.right')
    expect(doc().edges.e_ab.waypoints).toEqual(SLID.map((w) => ({ x: w.x + 20, z: w.z })))
    expect(toasts()).toEqual([])
    expect(before.edges.e_ab.waypoints).toEqual(SLID)
  })

  it('asks before anything is written: the document is not touched by the question', () => {
    const before = doc()
    const frozen = JSON.stringify(before)
    const moves = planMoves(before, { n_a: { x: -140, z: 0 } })
    const given = bendsGivenBack(before, moves)
    expect(given.gone).toBe(2)
    expect(given.says).toBe(movedShapeSays(2))
    expect(doc()).toBe(before)
    expect(JSON.stringify(before)).toBe(frozen)
    // A move beside no bent connector has nothing to give back.
    expect(bendsGivenBack(before, planMoves(before, { n_c: { x: 300, z: 0 } }))).toMatchObject({ gone: 0, says: null })
  })
})
