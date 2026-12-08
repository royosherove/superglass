// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerAllCommands } from '../defs'
import { FIND_A_COMMAND } from '../defs/help'
import { connectorsFrom, doc, node, resetApp, select, ui } from '../defs/testkit'
import { allCommands } from '../registry'
import type { PaletteItem } from './model'
import { connectsFrom, connectsSays, LANDS_ON_ITS_OWN, runRow } from './pickLands'
import { listed } from './testkit'

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

/**
 * "A shape picked in the list lands connected": what the list's pick does, and says first, on the commands' small
 * document (three shapes a, b, c in a row on the base layer, one shape m on the layer above), with the rows the
 * list of commands itself gives for a word.
 */

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  useUI.setState({ shownNodeIds: null, shownBy: null })
})

const steps = () => useDoc.getState().past.length
const shapes = () => Object.keys(doc().nodes).length
const connectors = () => Object.keys(doc().edges).length

/** The row of this command in the list, as the list gives it for the word typed. */
function row(typed: string, id: string): PaletteItem {
  const found = listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).find((item) => item.command.id === id)
  if (!found) throw new Error(`“${typed}” does not list ${id}`)
  return found
}

const database = () => row('database', 'insert.concept.database')

/** What a pick left: how many shapes and connectors more, what is in the hand, what is selected and whose name is open. */
function after(pick: () => void) {
  const before = { shapes: shapes(), connectors: connectors(), steps: steps() }
  pick()
  return {
    shapes: shapes() - before.shapes,
    connectors: connectors() - before.connectors,
    steps: steps() - before.steps,
    inHand: ui().tool === 'place' ? ui().placing : null,
    selected: ui().selection.nodeIds,
    editing: ui().editing,
  }
}

/**
 * The two interfaces, with what a pick leaves selected once the connection was taken off: the AI factory interface
 * lets go of the selected shape, so that Enter lands the one in the hand alone; Basic's pick is what it always was.
 */
const INTERFACES = [
  { name: 'AI factory', appMode: 'factory', takenOff: { says: 'and the selected shape is let go', selected: [] } },
  { name: 'Basic', appMode: 'basic', takenOff: { says: 'and the selected shape stays selected, as a pick always left it there', selected: ['c'] } },
] as const

describe.each(INTERFACES)('a shape picked in the list while one shape is selected, in $name', ({ appMode, takenOff }) => {
  beforeEach(() => useUI.setState({ appMode }))

  it('lands at once at that shape’s right, connected from it, its name open, nothing in the hand, in one undo step', () => {
    select(['c'])
    const was = { shapes: shapes(), connectors: connectors() }
    const left = after(() => runRow(database(), { connected: true }))
    const [added] = left.selected
    expect(left).toEqual({ shapes: 1, connectors: 1, steps: 1, inHand: null, selected: [added], editing: { type: 'node', id: added } })
    expect(connectorsFrom('c', added)).toHaveLength(1)
    expect(node(added).position.x).toBeGreaterThan(node('c').position.x)

    useDoc.getState().undo()
    expect({ shapes: shapes(), connectors: connectors() }).toEqual(was)
  })

  it('is said before the pick, by the name of the selected shape', () => {
    select(['c'])
    expect(connectsFrom(database())).toBe(node('c'))
    expect(connectsSays(node('c'))).toBe(`Connects from ${node('c').label}`)
    expect(LANDS_ON_ITS_OWN).toBe('Lands on its own')
  })

  it(`with the connection taken off stays in the hand ${takenOff.says}: nothing lands and nothing is connected`, () => {
    select(['c'])
    expect(after(() => runRow(database(), { connected: false }))).toEqual({
      shapes: 0,
      connectors: 0,
      steps: 0,
      inHand: { concept: 'database' },
      selected: takenOff.selected,
      editing: null,
    })
  })
})

describe('where a pick would not connect, the list says nothing and its pick is what it always was', () => {
  const notSaid: Array<[where: string, arrange: () => void, picked: () => PaletteItem]> = [
    ['with nothing selected', () => {}, database],
    ['with two shapes selected', () => select(['b', 'c']), database],
    ['in Basic, with two shapes selected', () => (useUI.setState({ appMode: 'basic' }), select(['b', 'c'])), database],
    ['with a sticky note selected', () => select([useDoc.getState().addNode({ kind: 'note', layerId: 'base', x: 0, z: 300 })]), database],
    ['with a zone selected', () => select([useDoc.getState().addNode({ kind: 'zone', layerId: 'base', x: 0, z: 300 })]), database],
    ['while the layer in hand is locked', () => (useUI.setState({ activeLayerId: 'mid' }), useDoc.getState().updateLayer('mid', { locked: true }), select(['c'])), database],
    ['for a shape nothing is led to, a zone', () => select(['c']), () => row('zone', 'insert.zone')],
  ]

  it.each(notSaid)('%s', (_where, arrange, picked) => {
    arrange()
    const selected = ui().selection.nodeIds
    expect(connectsFrom(picked())).toBeNull()
    const left = after(() => runRow(picked(), { connected: true }))
    expect({ ...left, inHand: left.inHand !== null }).toEqual({ shapes: 0, connectors: 0, steps: 0, inHand: true, selected, editing: null })
  })

  it('for a row that is no shape while a shape from the rail waits in the hand: the row’s command runs, and the shape stays in the hand', () => {
    select(['c'])
    ui().startPlacing({ concept: 'queue' })
    const fit = row('zoom to fit', 'view.fit')
    expect(connectsFrom(fit)).toBeNull()
    expect(after(() => runRow(fit, { connected: true }))).toEqual({ shapes: 0, connectors: 0, steps: 0, inHand: { concept: 'queue' }, selected: ['c'], editing: null })
  })

  it('for a row that is no shape: its command runs and nothing else', () => {
    select(['c'])
    const selectAll = row('select all', 'select.all')
    expect(connectsFrom(selectAll)).toBeNull()
    expect(after(() => runRow(selectAll, { connected: true }))).toMatchObject({ shapes: 0, connectors: 0, inHand: null, editing: null })
  })
})
