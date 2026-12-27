// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Monospace font" and "Usual font" with any shape selected: the name of a box, a zone and a person in the font and back, the tick, the steps of Undo, and what a row that rests says. */

const MONO = 'look.font.mono'
const USUAL = 'look.font.usual'
const BOTH = [MONO, USUAL]
const BAND_BEARS_NO_LABEL = 'A band of a Sankey bears no label'

const doc = () => useDoc.getState().doc
const fontOf = (id: ID) => (doc().nodes[id] ?? doc().edges[id]).style.font
const hasKey = (id: ID) => 'font' in (doc().nodes[id] ?? doc().edges[id]).style
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const ticked = () => BOTH.map((id) => command(id).checked?.())

/** A harbour office: a box, a zone, a person, an icon tile, a text and a note, two connectors, and a Sankey of two bars and one band. */
function office(): ArchDocument {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.nodes.desk = createNode({ id: 'desk', layerId, kind: 'box', label: 'Desk' })
  drawing.nodes.yard = createNode({ id: 'yard', layerId, kind: 'zone', label: 'Yard', x: 300 })
  drawing.nodes.pilot = createNode({ id: 'pilot', layerId, kind: 'person', label: 'Pilot', x: 600 })
  drawing.nodes.ledger = createNode({ id: 'ledger', layerId, concept: 'database', label: 'Ledger', x: 900 })
  drawing.nodes.sign = createNode({ id: 'sign', layerId, kind: 'text', label: 'Sign', z: 300 })
  drawing.nodes.memo = createNode({ id: 'memo', layerId, kind: 'note', label: 'Memo', x: 300, z: 300 })
  drawing.edges.rope = createEdge({ id: 'rope', source: 'desk', target: 'pilot', label: 'hands 3 slips' })
  drawing.edges.wire = createEdge({ id: 'wire', source: 'pilot', target: 'ledger' })
  drawing.nodes.tide = createNode({ id: 'tide', layerId, kind: 'roundedBox', x: 0, z: 700 })
  drawing.nodes.berth = createNode({ id: 'berth', layerId, kind: 'roundedBox', x: 400, z: 700 })
  drawing.sankeys = { flow: { id: 'flow', at: { x: 0, z: 700 }, along: 500, across: 200 } }
  drawing.edges.band = { ...createEdge({ id: 'band', source: 'tide', target: 'berth' }), sankey: 'flow', value: 4 }
  return drawing
}

const SHAPES = ['desk', 'yard', 'pilot', 'ledger', 'sign', 'memo', 'tide', 'berth']
const LINES = ['rope', 'wire']

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(office())
})

describe('"Monospace font" and "Usual font" with any shape selected', () => {
  it('lay the font on a box, a zone and a person in ONE undo step and are ticked after; back leaves no key in one step; a second press makes none', () => {
    select(['desk', 'yard', 'pilot'])
    expect(BOTH.map((id) => isEnabled(command(id)))).toEqual([true, true])
    expect(ticked()).toEqual([false, true])
    const before = steps()
    expect(runCommand(MONO)).toBe(true)
    expect(['desk', 'yard', 'pilot'].map(fontOf)).toEqual(['mono', 'mono', 'mono'])
    expect(['ledger', 'sign', 'memo', 'rope'].map(hasKey)).toEqual([false, false, false, false])
    expect(steps()).toBe(before + 1)
    expect(ticked()).toEqual([true, false])
    runCommand(MONO)
    expect(steps()).toBe(before + 1)
    expect(runCommand(USUAL)).toBe(true)
    expect(['desk', 'yard', 'pilot'].map(hasKey)).toEqual([false, false, false])
    expect(steps()).toBe(before + 2)
    expect(ticked()).toEqual([false, true])
    runCommand(USUAL)
    expect(steps()).toBe(before + 2)
    useDoc.getState().undo()
    expect(['desk', 'yard', 'pilot'].map(fontOf)).toEqual(['mono', 'mono', 'mono'])
    useDoc.getState().undo()
    expect(['desk', 'yard', 'pilot'].map(hasKey)).toEqual([false, false, false])
  })

  it('take a box, a text and a connector together in one step', () => {
    select(['desk', 'sign'], ['rope'])
    const before = steps()
    runCommand(MONO)
    expect(['desk', 'sign', 'rope'].map(fontOf)).toEqual(['mono', 'mono', 'mono'])
    expect(steps()).toBe(before + 1)
    // One of the three in the font already: the others follow in one step, and the tick says when all are.
    runCommand(USUAL)
    select(['desk'])
    runCommand(MONO)
    select(['desk', 'sign'], ['rope'])
    expect(ticked()).toEqual([false, false])
    const again = steps()
    runCommand(MONO)
    expect(steps()).toBe(again + 1)
    expect(ticked()).toEqual([true, false])
  })

  it('after Select all take every shape and every connector that is no band of the diagram on the stage, and nothing of a diagram inside a shape', () => {
    const drawing = applyOps(office(), [
      { op: 'createSubDiagram', shape: 'desk', name: 'Inside the desk' },
      { op: 'addShape', id: 'drawer', label: 'Drawer', diagram: 'g1' },
      { op: 'addShape', id: 'key', kind: 'person', label: 'Key', diagram: 'g1' },
    ]).doc
    resetApp(drawing)
    const before = steps()
    expect(runCommand('select.all')).toBe(true)
    expect(runCommand(MONO)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(SHAPES.map(fontOf)).toEqual(SHAPES.map(() => 'mono'))
    expect(LINES.map(fontOf)).toEqual(['mono', 'mono'])
    expect(hasKey('band')).toBe(false)
    const inside = subDiagramsOf(flattenToRoot(doc())).g1
    expect(Object.values(inside.nodes).map((node) => 'font' in node.style)).toEqual([false, false])
    useDoc.getState().undo()
    expect([...SHAPES, ...LINES].map(hasKey)).toEqual([...SHAPES, ...LINES].map(() => false))
  })

  it('rest with bands of a Sankey alone selected and say so in 33 letters, and with nothing selected say the sentence of every row', () => {
    expect(BAND_BEARS_NO_LABEL).toHaveLength(33)
    for (const [shapes, lines, why] of [
      [[], ['band'], BAND_BEARS_NO_LABEL],
      [[], [], 'Select a shape or a connector first'],
    ] as const) {
      select([...shapes], [...lines])
      const before = steps()
      for (const id of BOTH) {
        expect(isEnabled(command(id)), id).toBe(false)
        expect(command(id).checked?.(), id).toBe(false)
        expect(commandUnavailable(id), id).toBe(why)
        expect(runCommand(id), id).toBe(false)
      }
      expect(steps()).toBe(before)
    }
    // A bar of the Sankey is a shape with a name: with it the rows run, and the band beside it is left.
    select(['tide'], ['band'])
    expect(runCommand(MONO)).toBe(true)
    expect([fontOf('tide'), hasKey('band')]).toEqual(['mono', false])
  })

  it('leave the rows of the prompt and of the colours resting for a box in the font, with their sentence', () => {
    select(['desk'])
    runCommand(MONO)
    for (const id of ['look.prompt.sign', 'look.inks.shell']) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Select a text or a note in the monospace font first')
    }
    for (const id of ['look.prompt.none', 'look.inks.none']) expect(isEnabled(command(id)), id).toBe(false)
    select(['sign'])
    runCommand(MONO)
    expect(isEnabled(command('look.prompt.sign'))).toBe(true)
  })

  it('write on a locked box what they write on a locked text', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.desk.locked = true
      draft.nodes.sign.locked = true
    })
    select(['desk', 'sign'])
    const before = steps()
    expect(runCommand(MONO)).toBe(true)
    expect([fontOf('desk'), fontOf('sign')]).toEqual(['mono', 'mono'])
    expect(steps()).toBe(before + 1)
    expect(useUI.getState().toasts).toHaveLength(0)
  })
})
