// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { getCommand, setSingleKeysEnabled } from '../../commands/registry'
import { createEdge, createNode } from '../../model/defaults'
import type { UIState } from '../../store/uiStore'
import type { Facts } from '../types'
import { tokensOf, wordsAsText } from '../words'
import { tutorial } from './drawing'
import { asItBegins, checksOf, itIsDoneByItsMoves, menuWords, namesSaid, readAsDocument, selecting, shapeId, shapeNames, taskOf, withLayerAdded, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * "Build a drawing" held against the app with no browser: its practice drawing, the shapes it names, and what
 * tells each task done: not as it begins, by its own thing, and not by another. What every lesson is held to
 * alike is in ../doors.test.ts.
 */

beforeAll(() => registerAllCommands())

/** The app's own names a sentence says, beside what is written on the shapes. */
const APP_NAMES = new Set(['Play', ...menuWords()])
/** The shapes a task's `done` asks for by name: from then on a sentence may name them. */
const ASKED: Record<string, string[]> = { drop: ['Check'] }

/** A diamond dropped and named, as the app leaves it: selected, its name no longer being typed. */
function dropped(facts: Facts, label: string, editing = false): Facts {
  const shape = createNode({ layerId: facts.doc.groundLayerId, kind: 'diamond', label, x: 40, z: 240 })
  const ui: Partial<UIState> = { tool: 'select', placing: null, selection: { nodeIds: [shape.id], edgeIds: [] }, editing: editing ? { type: 'node', id: shape.id } : null }
  return { ...withUi(facts, ui), doc: { ...facts.doc, nodes: { ...facts.doc.nodes, [shape.id]: shape } }, undo: facts.undo + 2 }
}

function joined(facts: Facts, from: string, to: string): Facts {
  const connector = createEdge({ source: shapeId(facts, from), target: shapeId(facts, to) })
  return { ...facts, doc: { ...facts.doc, edges: { ...facts.doc.edges, [connector.id]: connector } }, undo: facts.undo + 1 }
}

/** What a person's keys do to the app's state, one task at a time: one move for each check of the task's `done`. */
const DO: Moves = {
  find: [(facts) => withUi(facts, { tool: 'place', placing: { kind: 'diamond' } })],
  drop: [(facts) => dropped(facts, 'Check')],
  select: [(facts) => selecting(facts, ['Client'])],
  both: [(facts) => selecting(facts, ['Client', 'Check'])],
  join: [(facts) => joined(facts, 'Client', 'Check')],
  // "Add layer above" keeps the selection and makes the new layer the active one.
  layer: [(facts) => ({ ...withLayerAdded(facts, 'l_added'), undo: facts.undo + 1 })],
  lift: [
    (facts) => {
      const above = facts.doc.layers[1].id
      const nodes = { ...facts.doc.nodes }
      for (const name of ['Client', 'Check']) nodes[shapeId(facts, name)] = { ...nodes[shapeId(facts, name)], layerId: above }
      return { ...facts, doc: { ...facts.doc, nodes }, undo: facts.undo + 1 }
    },
  ],
  lines: [
    (facts) => {
      const marked = new Set(facts.ui.selection.nodeIds)
      const edgeIds = Object.values(facts.doc.edges).filter((connector) => marked.has(connector.source.nodeId) || marked.has(connector.target.nodeId)).map((connector) => connector.id)
      return withUi(facts, { selection: { nodeIds: [], edgeIds } })
    },
  ],
  line: [
    (facts) => {
      const edges = { ...facts.doc.edges }
      for (const id of facts.ui.selection.edgeIds) edges[id] = { ...edges[id], routing: 'straight' }
      return { ...facts, doc: { ...facts.doc, edges }, undo: facts.undo + 1 }
    },
  ],
  threeD: [(facts) => withUi(facts, { viewMode: '3d' })],
  export: [(facts) => withUi(facts, { dialog: 'export' }), (facts) => withUi(facts, { dialog: null })],
}

const before = (id: string): Facts => asItBegins(tutorial, DO, id)

describe('the practice drawing of “Build a drawing”', () => {
  it('is the example “Tiny example”: three shapes on one layer, joined by two connectors', () => {
    const doc = tutorial.drawing()
    expect(doc.name).toBe('Practice: Tiny example')
    expect([...shapeNames(tutorial)]).toEqual(['Client', 'Route', 'Database'])
    expect(Object.keys(doc.edges)).toHaveLength(2)
    expect(doc.layers).toHaveLength(1)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of “Build a drawing”', () => {
  it('runs in Basic, flat, and is about no view', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.mode]).toEqual(['drawing', 'basic', undefined, '2d'])
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['find', 'drop', 'select', 'both', 'join', 'layer', 'lift', 'lines', 'line', 'threeD', 'export'])
  })

  it('differs from the brief’s sentence after `join`, which is over the length once single-key shortcuts are off', () => {
    const was = 'A connector, from the first you chose to the second. With a pointer: {tool.connect}, then drag from one shape to the other.'
    expect(wordsAsText(was).length).toBeLessThanOrEqual(120)
    setSingleKeysEnabled(false)
    try {
      expect(wordsAsText(was).length).toBeGreaterThan(120)
      expect(wordsAsText(taskOf(tutorial, 'join').then ?? '').length).toBeLessThanOrEqual(120)
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('asks for an empty place to drop the shape on, and gives the pointer’s way of a connector by the tool’s name and no key', () => {
    // A shape in hand lands where the pointer rests: over another shape the two would share a place.
    expect(taskOf(tutorial, 'drop').say).toBe('Drop it on an empty place with a click or {edit.drop}, then type “Check” and press {key:Enter}.')
    const then = taskOf(tutorial, 'join').then ?? ''
    expect(tokensOf(then)).toEqual([])
    expect(then.toLowerCase()).toContain(getCommand('tool.connect')!.title.toLowerCase())
    expect(then).toMatch(/drag from one shape to the other/)
  })

  it('carries each task out by what its sentence names, in its order', () => {
    // A command the sentence prints is run; quoted text is typed; a key that is no command is pressed.
    expect(taskOf(tutorial, 'find').keys).toEqual([{ run: 'help.palette' }, { type: 'diamond' }, { press: 'Enter' }])
    expect(taskOf(tutorial, 'drop').keys).toEqual([{ run: 'edit.drop' }, { type: 'Check' }, { press: 'Enter' }])
    expect(taskOf(tutorial, 'both').keys).toEqual([{ select: ['Client', 'Check'] }])
    expect(taskOf(tutorial, 'export').keys).toEqual([{ run: 'file.export' }, { press: 'Escape' }])
    // "Select the connectors of the selected shapes" has no key: its sentence names its row in the Edit menu and the list of commands, which is the way its keys take.
    expect(getCommand('select.connectors')?.keys ?? []).toEqual([])
    expect(taskOf(tutorial, 'lines').point).toEqual({ menu: 'edit', row: 'select.connectors' })
    expect(taskOf(tutorial, 'lines').say).toContain('{help.palette}')
    expect(taskOf(tutorial, 'lines').say).toContain('In the Edit menu, choose')
    for (const task of tutorial.tasks) expect(task.keys.length, task.id).toBeGreaterThan(0)
  })

  it('names only shapes that are in the practice drawing, or that an earlier task asked for by name', () => {
    const known = shapeNames(tutorial)
    for (const task of tutorial.tasks) {
      const named = task.keys.flatMap((act) => ('select' in act ? [act.select].flat() : []))
      if ('shape' in task.point) named.push(task.point.shape)
      for (const name of named) expect(known.has(name), `${task.id} names the shape ${name}`).toBe(true)
      // The name a task asks the person to give a shape is said in that task's own sentence.
      for (const name of ASKED[task.id] ?? []) known.add(name)
      // A capital inside the sentence is a shape's name, or one of the app's own.
      expect(namesSaid(task.say).filter((name) => !known.has(name) && !APP_NAMES.has(name)), `${task.id}.say`).toEqual([])
    }
  })
})

describe('what tells each task of “Build a drawing” done', () => {
  itIsDoneByItsMoves(tutorial, DO)

  it('asks for the new shape by name, once its name is no longer being typed', () => {
    const began = before('drop')
    const [done] = checksOf(taskOf(tutorial, 'drop'))
    expect(done(dropped(began, 'Decision'), began)).toBe(false)
    expect(done(dropped(began, 'Check', true), began)).toBe(false)
    expect(done(dropped(began, ' check '), began)).toBe(true)
    // A shape that was named Check already as the task began is not the one asked for.
    const already = dropped(began, 'Check')
    expect(done(already, already)).toBe(false)
  })

  it('asks for Client first and Check second, and for a connector that leads that way', () => {
    const both = before('both')
    expect(checksOf(taskOf(tutorial, 'both'))[0](selecting(both, ['Check', 'Client']), both)).toBe(false)
    expect(checksOf(taskOf(tutorial, 'both'))[0](selecting(both, ['Client', 'Check', 'Route']), both)).toBe(false)
    const join = before('join')
    expect(checksOf(taskOf(tutorial, 'join'))[0](joined(join, 'Check', 'Client'), join)).toBe(false)
    expect(checksOf(taskOf(tutorial, 'join'))[0](joined(join, 'Client', 'Database'), join)).toBe(false)
  })

  it('asks for a layer above another: one added beneath, which is the active one then, is not it', () => {
    const began = before('layer')
    const [done] = checksOf(taskOf(tutorial, 'layer'))
    expect(done(withLayerAdded(began, 'l_beneath', 'below'), began)).toBe(false)
  })

  it('asks for the shape to stand higher, for connectors alone, and for another kind of line', () => {
    const lift = before('lift')
    expect(checksOf(taskOf(tutorial, 'lift'))[0](selecting(lift, ['Check']), lift)).toBe(false)
    const lines = before('lines')
    const oneConnector = Object.keys(lines.doc.edges).slice(0, 1)
    expect(checksOf(taskOf(tutorial, 'lines'))[0](withUi(lines, { selection: { nodeIds: [shapeId(lines, 'Client')], edgeIds: oneConnector } }), lines)).toBe(false)
    const line = before('line')
    expect(checksOf(taskOf(tutorial, 'line'))[0](joined(line, 'Route', 'Client'), line)).toBe(false)
  })

  it('asks for the export dialog opened and then closed, in that order', () => {
    const began = before('export')
    const [opened, closed] = checksOf(taskOf(tutorial, 'export'))
    expect(opened(withUi(began, { dialog: 'shortcuts' }), began)).toBe(false)
    expect(opened(withUi(began, { dialog: 'export' }), began)).toBe(true)
    expect(closed(withUi(began, { dialog: 'export' }), began)).toBe(false)
  })
})

describe('the pointer’s way in “Build a drawing”', () => {
  it('is said for the second shape: the key that is held, and a click on the shape the ring is round', () => {
    const both = taskOf(tutorial, 'both')
    expect(both.point).toEqual({ shape: 'Check' })
    expect(both.say).toMatch(/, or hold \{key:Shift\} and click Check\.$/)
    // The key is a cap the card draws, never a word of the sentence.
    expect(wordsAsText(both.say)).toBe('Press K, then Tab until Check is marked too, or hold Shift and click Check.')
  })

  it('is said for the palette: the button the ring is round opens it as the key does, and is named by its command’s title', () => {
    const task = taskOf(tutorial, 'find')
    expect(task.point).toEqual({ place: 'rail.palette' })
    expect(task.say).toContain('{help.palette}, or the button “{title:help.palette}” on the left,')
  })

  it('is said for the new layer: the button over the list of layers, named by its command’s title', () => {
    const task = taskOf(tutorial, 'layer')
    expect(task.point).toEqual({ place: 'side.addLayer' })
    expect(task.say).toContain('{layer.addAbove}, or the button “{title:layer.addAbove}” on the right.')
  })

  it('is said for the export: the button the ring is round opens the same dialog, and is named by its command’s title', () => {
    const task = taskOf(tutorial, 'export')
    expect(task.point).toEqual({ command: 'file.export' })
    expect(task.say).toContain('{file.export}, or the button “{title:file.export}”,')
  })
})
