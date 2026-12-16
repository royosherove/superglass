// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { registerAllCommands } from '../defs'
import { FIND_A_COMMAND } from '../defs/help'
import { loadSample } from '../../samples'
import { othersOf } from '../../ui/connectTo/commands'
import { reachOf } from '../../ui/find/drawingItems'
import { itemsFound } from '../../ui/find/useItemsFound'
import { connectorsFrom, doc, node, resetApp, select, ui } from '../defs/testkit'
import { allCommands } from '../registry'
import { paletteRows } from './model'
import type { PaletteItem } from './model'
import { isItemRow, listsThemHere, withItems } from './onDrawing'
import type { DrawingItemRow, DrawingRow } from './onDrawing'
import { chordConnects, chordConnectsSays, connectsFrom, connectsSays, enterPutsOnTheDrawing, LANDS_ON_ITS_OWN, PUT_IT_ON_THE_DRAWING, runRow } from './pickLands'
import { listed } from './testkit'

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

/** A pick that is still on its way into the hand, where a row lays one: the list is told so in the place of the packs' own answer. */
const onItsWay = vi.hoisted(() => ({ pick: null as Promise<boolean> | null }))
vi.mock('../defs/packs', async (original) => {
  const packs = await original<typeof import('../defs/packs')>()
  return { ...packs, shapeOnItsWay: (command: string) => onItsWay.pick ?? packs.shapeOnItsWay(command) }
})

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

describe.each(INTERFACES)('in the simple UI a shape picked in the list stands on the drawing at once, in $name', ({ appMode }) => {
  beforeEach(() => {
    startShell('lean')
    useUI.setState({ appMode })
  })
  afterEach(() => {
    startShell('full')
    onItsWay.pick = null
  })

  /** What a pick left where one shape landed by itself: selected, its name open, the tool Select, in one undo step. */
  const landedAlone = (left: ReturnType<typeof after>) => {
    const [added] = left.selected
    expect(left).toEqual({ shapes: 1, connectors: 0, steps: 1, inHand: null, selected: [added], editing: { type: 'node', id: added } })
    expect(ui().tool).toBe('select')
    return added
  }

  it('with nothing selected: one shape more, selected, its name open, the tool Select, nothing in the hand, in one undo step', () => {
    landedAlone(after(() => runRow(database(), { connected: true })))
  })

  it('with one shape selected: at that shape’s right, connected from it, its name open, in one undo step', () => {
    select(['c'])
    const left = after(() => runRow(database(), { connected: true }))
    const [added] = left.selected
    expect(left).toEqual({ shapes: 1, connectors: 1, steps: 1, inHand: null, selected: [added], editing: { type: 'node', id: added } })
    expect(connectorsFrom('c', added)).toHaveLength(1)
    expect(node(added).position.x).toBeGreaterThan(node('c').position.x)
  })

  it('with one shape selected and the connection taken off: on its own, connected to nothing', () => {
    select(['c'])
    const added = landedAlone(after(() => runRow(database(), { connected: false })))
    expect(connectorsFrom('c', added)).toHaveLength(0)
  })

  it('with two shapes selected: on its own', () => {
    select(['b', 'c'])
    landedAlone(after(() => runRow(database(), { connected: true })))
  })

  it('while the layer in hand is locked: nothing lands and the hand is empty', () => {
    useUI.setState({ activeLayerId: 'mid' })
    useDoc.getState().updateLayer('mid', { locked: true })
    expect(after(() => runRow(database(), { connected: true }))).toMatchObject({ shapes: 0, connectors: 0, steps: 0, inHand: null, editing: null })
    expect(ui().tool).toBe('select')
  })

  it('for a row that is no shape while a shape from the rail waits in the hand: the row’s command runs, and the shape stays in the hand', () => {
    ui().startPlacing({ concept: 'queue' })
    expect(after(() => runRow(row('zoom to fit', 'view.fit'), { connected: true }))).toEqual({ shapes: 0, connectors: 0, steps: 0, inHand: { concept: 'queue' }, selected: [], editing: null })
  })

  describe('a shape that is still on its way into the hand', () => {
    /** Picks the row while its shape is on its way, and hands the deed by which it comes, or does not. */
    function pickedOnItsWay(chosen = { connected: true }) {
      let come: (inHand: boolean) => void = () => {}
      onItsWay.pick = new Promise<boolean>((resolve) => (come = resolve))
      const before = { shapes: shapes(), connectors: connectors() }
      runRow(database(), chosen)
      expect({ shapes: shapes(), connectors: connectors() }).toEqual(before)
      return async (inHand: boolean) => {
        come(inHand)
        await onItsWay.pick
        return { shapes: shapes() - before.shapes, connectors: connectors() - before.connectors, inHand: ui().tool === 'place' }
      }
    }

    it('lands once when it has come, joined to the shape that the list named', async () => {
      select(['c'])
      const comes = pickedOnItsWay()
      expect(await comes(true)).toEqual({ shapes: 1, connectors: 1, inHand: false })
      expect(connectorsFrom('c', ui().selection.nodeIds[0])).toHaveLength(1)
    })

    it('lands on its own where another shape is selected by then: it is joined to no other', async () => {
      select(['c'])
      const comes = pickedOnItsWay()
      select(['a'])
      expect(await comes(true)).toEqual({ shapes: 1, connectors: 0, inHand: false })
    })

    it('lands on its own with nothing selected', async () => {
      const comes = pickedOnItsWay()
      expect(await comes(true)).toEqual({ shapes: 1, connectors: 0, inHand: false })
    })

    it('lands nothing where it did not come, and nothing is in the hand that was not there before', async () => {
      select(['c'])
      const comes = pickedOnItsWay()
      ui().setTool('select')
      expect(await comes(false)).toEqual({ shapes: 0, connectors: 0, inHand: false })
    })
  })
})

describe('what the list’s foot says Enter does on the lit row', () => {
  afterEach(() => startShell('full'))

  it('in the simple UI: the row of a shape that can run puts it on the drawing; a row that cannot run, a command’s row, a row of the drawing and no row do not', () => {
    startShell('lean')
    expect(PUT_IT_ON_THE_DRAWING).toBe('Put it on the drawing')
    expect([database(), row('zone', 'insert.zone'), { ...database(), enabled: false }, row('select all', 'select.all'), drawnRow('client', 'a'), undefined].map(enterPutsOnTheDrawing)).toEqual([true, true, false, false, false, false])
  })

  it('in the classic UI: no row does', () => {
    expect([database(), row('select all', 'select.all'), undefined].map(enterPutsOnTheDrawing)).toEqual([false, false, false])
  })
})

/** The rows of the drawing that the list shows for what was typed, with the rows that begin “All”. */
function drawnRows(typed: string): DrawingRow[] {
  const rows = withItems(paletteRows(allCommands(), typed, []), itemsFound(doc(), reachOf(doc()), typed), typed)
  return rows.flatMap((one) => (one.type === 'drawing' ? [one] : []))
}

/** The row of this shape of the open drawing, as the list finds it for the word typed. */
function drawnRow(typed: string, id: string): DrawingItemRow {
  const found = drawnRows(typed).find((one): one is DrawingItemRow => isItemRow(one) && one.found.item.id === id && !one.found.item.where)
  if (!found) throw new Error(`“${typed}” does not find ${id}`)
  return found
}

const lock = (layerId: string) => useDoc.getState().updateLayer(layerId, { locked: true })

describe.each(INTERFACES)('the key that connects on the row of a shape that is already on the drawing, in $name', ({ appMode }) => {
  beforeEach(() => useUI.setState({ appMode }))

  it('would connect the one selected shape to the shape of the row, and the list says so by their two names', () => {
    select(['c'])
    const answer = chordConnects(drawnRow('client', 'a'))
    expect(answer).toEqual({ from: node('c'), to: node('a') })
    expect(chordConnectsSays(answer!)).toBe(`connects ${node('c').label} to ${node('a').label}`)
  })

  it('would connect to a shape of another layer that the keyboard can reach', () => {
    select(['c'])
    expect(chordConnects(drawnRow('cache', 'm'))).toEqual({ from: node('c'), to: node('m') })
  })

  it('answers for a zone as “Connect this shape to…” does: the zone is among the shapes that command offers', () => {
    const zone = useDoc.getState().addNode({ kind: 'zone', layerId: 'base', x: 0, z: 300, label: 'Edge' })
    select(['c'])
    expect(othersOf(doc(), node('c')).others).toContain(node(zone))
    expect(chordConnects(drawnRow('edge', zone))).toEqual({ from: node('c'), to: node(zone) })
  })
})

describe('where the key on a row of the drawing would connect nothing, the list is asked and answers nothing', () => {
  const nothing: Array<[where: string, arrange: () => void, lit: () => DrawingItemRow]> = [
    ['with nothing selected', () => {}, () => drawnRow('client', 'a')],
    ['with two shapes selected', () => select(['b', 'c']), () => drawnRow('client', 'a')],
    ['with a sticky note selected', () => select([useDoc.getState().addNode({ kind: 'note', layerId: 'base', x: 0, z: 300 })]), () => drawnRow('client', 'a')],
    ['with a zone selected', () => select([useDoc.getState().addNode({ kind: 'zone', layerId: 'base', x: 0, z: 300 })]), () => drawnRow('client', 'a')],
    ['while the layer in hand is locked', () => (useUI.setState({ activeLayerId: 'mid' }), lock('mid'), select(['c'])), () => drawnRow('client', 'a')],
    ['on the row of the selected shape itself', () => select(['c']), () => drawnRow('store', 'c')],
    ['on the row of a shape that a connector already leads to from the selected one', () => select(['a']), () => drawnRow('route', 'b')],
    ['on the row of a shape of a locked layer', () => (lock('mid'), select(['c'])), () => drawnRow('cache', 'm')],
    ['on the greyed row of a shape of a layer that is not shown', () => (useDoc.getState().updateLayer('mid', { visible: false }), select(['c'])), () => drawnRow('cache', 'm')],
  ]

  it.each(nothing)('%s', (_where, arrange, lit) => {
    arrange()
    expect(chordConnects(lit())).toBeNull()
  })

  it('on a row that is no shape of the drawing: a shape to add, a command, no row at all', () => {
    select(['c'])
    expect([database(), row('select all', 'select.all'), undefined].map(chordConnects)).toEqual([null, null, null])
  })

  it('on the row that begins “All” under more shapes of the drawing than the list shows', () => {
    for (let n = 1; n <= 6; n++) useDoc.getState().addNode({ layerId: 'base', x: n * 240, z: 600, label: `Worker ${n}` })
    select(['c'])
    const all = drawnRows('worker').filter((one) => !isItemRow(one))
    expect(all).toHaveLength(1)
    expect(chordConnects(all[0])).toBeNull()
    expect(chordConnects(drawnRows('worker')[0])).not.toBeNull()
  })

  it('on the rows of another drawing of the document: the shapes inside a shape, and the row that lists them all', () => {
    const example = loadSample('ai-software-factory')!
    resetApp(example)
    const idOf = (label: string) => Object.values(example.nodes).find((shape) => shape.label === label)!.id
    select([idOf('Product')])
    expect(chordConnects(drawnRow('developer', idOf('Developer')))).toEqual({ from: node(idOf('Product')), to: node(idOf('Developer')) })
    const elsewhere = drawnRows('decision').filter((one) => (isItemRow(one) ? one.found.item.where !== undefined : listsThemHere(one)))
    expect(elsewhere.map(isItemRow)).toEqual(expect.arrayContaining([true, false]))
    expect(elsewhere.map(chordConnects)).toEqual(elsewhere.map(() => null))
  })
})
