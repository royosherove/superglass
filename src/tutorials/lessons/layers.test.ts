// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { shapeNamed } from '../facts'
import type { Facts } from '../types'
import { tutorial } from './layers'
import { asItBegins, checksOf, factsAsItOpens, itIsDoneByItsMoves, readAsDocument, shapesAsked, shapesFound, taskOf, withLayerAdded, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

/*
 * "Layers and 3D" held against the app with no browser: its practice drawing, the shape it names, and what tells
 * each task done: not as it begins, by its own thing, and not by another. What every lesson is held to alike is
 * in ../doors.test.ts.
 */

const withDoc = (facts: Facts, doc: ArchDocument): Facts => ({ ...facts, doc })
/** The lowest layer of the drawing, and the one above it once there is one. */
const lowest = (facts: Facts): string => facts.doc.layers[0].id
const database = (facts: Facts) => shapeNamed(facts, 'Database')!

/** What a person's keys do to the app's state, one task at a time (seen in the app: each as written here). */
const MOVES: Moves = {
  select: [(facts) => withUi(facts, { selection: { nodeIds: [database(facts).id], edgeIds: [] } })],
  // "Add layer above" keeps the selection.
  add: [(facts) => withLayerAdded(facts, 'l_added')],
  lift: [(facts) => withDoc(facts, { ...facts.doc, nodes: { ...facts.doc.nodes, [database(facts).id]: { ...database(facts), layerId: facts.ui.activeLayerId } } })],
  threeD: [(facts) => withUi(facts, { viewMode: '3d' })],
  down: [(facts) => withUi(facts, { activeLayerId: lowest(facts) })],
  // The cut at the active layer takes the layer above away, and the selection with it; the same again brings both layers back.
  peek: [(facts) => withUi(facts, { layerCutId: facts.ui.activeLayerId, selection: { nodeIds: [], edgeIds: [] } }), (facts) => withUi(facts, { layerCutId: null })],
  flat: [(facts) => withUi(facts, { viewMode: '2d' })],
}
const before = (id: string): Facts => asItBegins(tutorial, MOVES, id)

describe('the practice drawing of “Layers and 3D”', () => {
  it('has one layer as it begins, so the layer the person adds is the second', () => {
    expect(tutorial.drawing().layers).toHaveLength(1)
  })

  it('has every shape the tasks select and point at, each once', () => {
    expect(shapesAsked(tutorial)).toEqual(['Database'])
    expect(shapesFound(tutorial, shapesAsked(tutorial))).toEqual([1])
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of “Layers and 3D”', () => {
  it('runs in Basic, is about no view of AI factory, and opens flat', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.mode]).toEqual(['layers', 'basic', undefined, '2d'])
  })

  it('has its tasks in the order the app needs: the shape is moved up while the new layer is active, and the cut is asked for on the lower one', () => {
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['select', 'add', 'lift', 'threeD', 'down', 'peek', 'flat'])
  })

  it('carries each task out by the command its sentence names', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ select: 'Database' }],
      [{ run: 'layer.addAbove' }],
      [{ run: 'layer.sendUp' }],
      [{ run: 'view.3d' }],
      [{ run: 'layer.down' }],
      [{ run: 'layer.cut' }, { run: 'layer.cut' }],
      [{ run: 'view.2d' }],
    ])
    for (const task of tutorial.tasks) for (const act of task.keys) expect(task.say, task.id).toContain('run' in act ? `{${act.run}}` : '{select.next}')
  })

  it('gives the pointer’s way where a visible control or a click does the task', () => {
    const said = (id: string): string => taskOf(tutorial, id).say
    expect([said('select'), said('add'), said('threeD'), said('down'), said('flat')].map((say) => /^Click |, or /.test(say))).toEqual([true, true, true, true, true])
  })
})

describe('what tells each task of “Layers and 3D” done', () => {
  itIsDoneByItsMoves(tutorial, MOVES)

  it('asks for Database alone: with another shape beside it the selection is not it', () => {
    const began = factsAsItOpens(tutorial)
    const [done] = checksOf(taskOf(tutorial, 'select'))
    const both = withUi(began, { selection: { nodeIds: [database(began).id, shapeNamed(began, 'Client')!.id], edgeIds: [] } })
    expect(done(both, began)).toBe(false)
  })

  it('asks for a layer ABOVE another: one added beneath, which is the active one then, is not it', () => {
    const began = before('add')
    const [done] = checksOf(taskOf(tutorial, 'add'))
    expect(done(withLayerAdded(began, 'l_beneath', 'below'), began)).toBe(false)
  })

  it('is done by its key from wherever the person stands: above a layer they added beneath first', () => {
    const began = before('add')
    const [done] = checksOf(taskOf(tutorial, 'add'))
    const between = withLayerAdded(withLayerAdded(began, 'l_beneath', 'below'), 'l_between')
    expect(between.doc.layers.map((layer) => layer.id)).toEqual(['l_beneath', 'l_between', began.doc.layers[0].id])
    expect(done(between, began)).toBe(true)
  })

  it('asks for a layer more: going to a layer that was there is not it', () => {
    const began = before('down')
    const [done] = checksOf(taskOf(tutorial, 'add'))
    expect(done(withUi(began, { activeLayerId: lowest(began) }), began)).toBe(false)
  })

  it('asks for Database on a higher layer: a layer more with the shape where it was is not it', () => {
    const began = before('lift')
    const [done] = checksOf(taskOf(tutorial, 'lift'))
    expect(done(withLayerAdded(began, 'l_another'), began)).toBe(false)
  })

  it('asks for a layer beneath the active one: a layer added, which is active then, is not it', () => {
    const began = before('down')
    const [done] = checksOf(taskOf(tutorial, 'down'))
    expect(done(withLayerAdded(began, 'l_another'), began)).toBe(false)
  })

  it('takes the cut held by the pointer for the cut, as the app does', () => {
    const began = before('peek')
    const [shown] = checksOf(taskOf(tutorial, 'peek'))
    expect(shown(withUi(began, { layerCutHeldId: lowest(began) }), began)).toBe(true)
  })

  it('is not done by showing all layers where no cut ever was', () => {
    const began = before('peek')
    const [shown] = checksOf(taskOf(tutorial, 'peek'))
    expect(shown(withUi(began, { layerCutId: null }), began)).toBe(false)
  })
})
