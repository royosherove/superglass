// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WaitingPull } from '../../scene/interaction/pullWaits'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerAllCommands } from '../defs'
import { FIND_A_COMMAND } from '../defs/help'
import { connectorsFrom, doc, node, resetApp, ui } from '../defs/testkit'
import { allCommands } from '../registry'
import type { PaletteItem } from './model'
import { besideThePull, landAtPull, searchForPull, SAME_SHAPE_AGAIN, shapesToLeadTo } from './pullLands'

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

/**
 * The list of shapes that a connector pulled out of a shape and let go on empty space opens: what it offers,
 * what leads it, what a pick lands and where the list stands. On the commands' small document (three shapes a, b,
 * c in a row on the base layer, one shape m on the layer above).
 */

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  useUI.setState({ shownNodeIds: null, shownBy: null })
})

/** Where the connector was let go: a free place under "c". */
const place = () => ({ x: node('c').position.x, z: node('c').position.z + 300 })
/** A connector pulled out of the lower dot of "c" and let go there. */
const pull = (): WaitingPull => ({ sourceId: 'c', side: 's', at: place(), page: { x: 500, y: 400 }, from: { x: 500, y: 300 } })
/** The rows of the list for that pull, its headings left out. */
function rows(typed: string): PaletteItem[] {
  const shapes = shapesToLeadTo(allCommands().filter((command) => command.id !== FIND_A_COMMAND))
  return searchForPull(pull(), shapes, typed, []).rows.filter((row): row is PaletteItem => row.type === 'command')
}
const row = (typed: string, id: string) => rows(typed).find((item) => item.command.id === id)!

const steps = () => useDoc.getState().past.length
const counts = () => ({ shapes: Object.keys(doc().nodes).length, connectors: Object.keys(doc().edges).length })

describe('the list that a pulled connector opens', () => {
  it('leads with the same shape again while nothing is typed, and says which shape that is like', () => {
    expect(rows('')[0]).toMatchObject({
      enabled: true,
      command: { id: SAME_SHAPE_AGAIN, title: 'The same shape again' },
      hint: `A shape like ${node('c').label}`,
    })
  })

  it('offers shapes a connector can be led to and nothing else: no other command, no zone, text, sticky note or picture', () => {
    const ids = rows('')
      .slice(1)
      .map((item) => item.command.id)
    expect(ids).toContain('insert.concept.database')
    expect(ids).toContain('insert.cylinder')
    expect(ids.filter((id) => !id.startsWith('insert.'))).toEqual([])
    for (const notLedTo of ['insert.zone', 'insert.text', 'insert.note', 'insert.image', 'insert.connector']) expect(ids).not.toContain(notLedTo)
  })

  it('orders its rows by what is typed: the shape that was typed leads, and the same shape again steps back', () => {
    const found = rows('database').map((item) => item.command.id)
    expect(found[0]).toBe('insert.concept.database')
    expect(found).not.toContain(SAME_SHAPE_AGAIN)
  })
})

describe('a pick in the list that a pulled connector opened', () => {
  it('of the first row: a shape like the source where the connector was let go, joined from the dot’s side, its name open, in one undo step', () => {
    const was = { ...counts(), steps: steps() }
    landAtPull(rows('')[0], pull())
    const [added] = ui().selection.nodeIds
    expect({ ...counts(), steps: steps() }).toEqual({ shapes: was.shapes + 1, connectors: was.connectors + 1, steps: was.steps + 1 })
    expect(node(added)).toMatchObject({ kind: node('c').kind, position: place() })
    expect(connectorsFrom('c', added)).toMatchObject([{ source: { nodeId: 'c', side: 's' } }])
    expect(ui().editing).toEqual({ type: 'node', id: added })
  })

  it('of a shape’s row: that shape there, joined from the dot’s side, its name open, nothing left in the hand; one undo takes both away', () => {
    const was = counts()
    const before = steps()
    landAtPull(row('database', 'insert.concept.database'), pull())
    const [added] = ui().selection.nodeIds
    expect(counts()).toEqual({ shapes: was.shapes + 1, connectors: was.connectors + 1 })
    expect(steps()).toBe(before + 1)
    expect(node(added)).toMatchObject({ concept: 'database', layerId: node('c').layerId, position: place() })
    expect(connectorsFrom('c', added)).toMatchObject([{ source: { nodeId: 'c', side: 's' } }])
    expect(ui().editing).toEqual({ type: 'node', id: added })
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()

    useDoc.getState().undo()
    expect(counts()).toEqual(was)
  })

  it('lands joined in Basic too, where a pick of the list otherwise only puts its shape in the hand', () => {
    useUI.setState({ appMode: 'basic' })
    const was = counts()
    landAtPull(row('cylinder', 'insert.cylinder'), pull())
    const [added] = ui().selection.nodeIds
    expect(counts()).toEqual({ shapes: was.shapes + 1, connectors: was.connectors + 1 })
    expect(node(added)).toMatchObject({ kind: 'cylinder', position: place() })
    expect(connectorsFrom('c', added)).toHaveLength(1)
  })
})

describe('where the list of a pulled connector stands', () => {
  const list = { width: 480, height: 400 }
  const window = { width: 1280, height: 720 }

  /** A connector that came from up and to the left of the place it was let go at, as most are pulled. */
  const pulledTo = (x: number, y: number) => ({ page: { x, y }, from: { x: x - 100, y: y - 60 } })

  it('beside the place the connector was let go at, on the far side from where it came: to the right and below for a pull that way', () => {
    expect(besideThePull(pulledTo(200, 150), list, window)).toEqual({ left: 212, top: 162 })
  })

  it('to the left of the place and above it for a connector that was pulled to the left and upward', () => {
    expect(besideThePull({ page: { x: 800, y: 600 }, from: { x: 1000, y: 700 } }, list, window)).toEqual({ left: 800 - 12 - 480, top: 600 - 12 - 400 })
  })

  it('on the other side of the place where the window has no room on the far side', () => {
    expect(besideThePull(pulledTo(1100, 150), list, window)).toEqual({ left: 1100 - 12 - 480, top: 162 })
    expect(besideThePull(pulledTo(200, 600), list, window)).toEqual({ left: 212, top: 600 - 12 - 400 })
    expect(besideThePull({ page: { x: 200, y: 150 }, from: { x: 400, y: 300 } }, list, window)).toEqual({ left: 212, top: 162 })
  })

  it('never out of the window, however little room there is', () => {
    const large = { width: 900, height: 600 }
    const { left, top } = besideThePull(pulledTo(640, 360), large, window)
    expect(left).toBeGreaterThanOrEqual(12)
    expect(top).toBeGreaterThanOrEqual(12)
    expect(left + large.width).toBeLessThanOrEqual(window.width - 12)
    expect(top + large.height).toBeLessThanOrEqual(window.height - 12)
  })
})
