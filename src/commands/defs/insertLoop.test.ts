import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { copySelection, pasteText } from '../clipboard'
import type { CommandDef } from '../meta'
import { commandDefs } from './index'
import { insertCommands } from './insert'

/** "Connect this shape to itself (a loop)": its row in the list of commands, when it rests and why, and the loop it makes. */

const LOOP = 'insert.loop'
const SELECT_ONE = 'Select one shape first'

/** Two boxes joined by a connector, and a zone; `change` turns the drawing before it is opened. */
function open(change: (doc: ArchDocument) => void = () => {}): void {
  const doc = createDocument('A loop from the keyboard')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Tests' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Merge' })
  doc.nodes.zone = createNode({ id: 'zone', layerId, kind: 'zone', x: 200, z: 400, label: 'Team' })
  doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b' })
  change(doc)
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'basic', tool: 'select', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: layerId })
}

const store = () => useDoc.getState()
const command = (): CommandDef => insertCommands().find((def) => def.id === LOOP)!
const select = (nodeIds: ID[], edgeIds: ID[] = []) => useUI.getState().select({ nodeIds, edgeIds })
const loops = () => Object.values(store().doc.edges).filter((edge) => edge.source.nodeId === edge.target.nodeId)
/** Whether the command can run, and what its greyed row says. */
function rests(): [boolean | undefined, string | undefined] {
  const def = command()
  const why = def.meta?.unavailable
  return [def.enabled?.(), typeof why === 'function' ? why() : why]
}

beforeEach(() => open())

describe('the command that connects the selected shape to itself', () => {
  it('is one row of the list, after "Connect the selected shapes", with no key of its own', () => {
    const ids = insertCommands().map((def) => def.id)
    expect(ids[ids.indexOf('insert.connector') + 1]).toBe(LOOP)
    expect(command()).toMatchObject({ title: 'Connect this shape to itself (a loop)', group: 'Insert' })
    expect(command().keys).toBeUndefined()
    expect(commandDefs().filter((def) => def.id === LOOP)).toHaveLength(1)
  })

  it.each(['loop', 'itself', 'recursive', 'again'])('says the word "%s", which the list finds it by', (word) => {
    const { title, keywords } = command()
    expect(`${title} ${keywords}`.toLowerCase().split(/[^a-z]+/)).toContain(word)
  })

  it('makes a loop out of the right side of the one selected shape: selected, one undo step that redo lays again', () => {
    select(['a'])
    expect(rests()[0]).toBe(true)
    const steps = store().past.length
    command().run()
    const [loop] = loops()
    expect(loops()).toHaveLength(1)
    expect(loop).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'auto' } })
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [loop.id] })
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(Object.keys(store().doc.edges)).toEqual(['line'])
    store().redo()
    expect(loops()).toEqual([loop])
  })

  it('copy and paste keep the loop it made: the copy of the shape has a loop of its own, out of its right side', () => {
    select(['a'])
    command().run()
    const [made] = loops()
    select(['a'])
    pasteText(copySelection()!)
    const [copied, ...others] = loops().filter((loop) => loop.id !== made.id)
    expect(others).toEqual([])
    expect(copied.source.nodeId).not.toBe('a')
    expect(copied).toMatchObject({ source: { side: 'e' }, target: { nodeId: copied.source.nodeId, side: 'auto' } })
  })

  it('puts the Connector tool down where it is in hand: the selected loop has its bar and its handles with the Select tool', () => {
    select(['a'])
    useUI.setState({ tool: 'connect' })
    command().run()
    expect(loops()).toHaveLength(1)
    expect(useUI.getState().tool).toBe('select')
  })

  it('in AI factory the loop is drawn as the relation it is, as a pulled loop is: dotted, with no arrowhead', () => {
    select(['a'])
    command().run()
    expect(loops()[0].style).toMatchObject({ dash: 'solid', arrowEnd: 'arrow' })
    open()
    useUI.setState({ appMode: 'factory' })
    select(['a'])
    command().run()
    expect(loops()[0].style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
  })

  it('rests, and says to select one shape, with nothing, two shapes or a connector selected', () => {
    expect(rests()).toEqual([false, SELECT_ONE])
    select(['a', 'b'])
    expect(rests()).toEqual([false, SELECT_ONE])
    select([], ['line'])
    expect(rests()).toEqual([false, SELECT_ONE])
    select(['a'], ['line'])
    expect(rests()).toEqual([false, SELECT_ONE])
  })

  it('rests on a zone and says that a zone takes no loop', () => {
    select(['zone'])
    expect(rests()).toEqual([false, 'A zone cannot be connected to itself'])
  })

  it.each([
    ['locked', (doc: ArchDocument) => void (doc.layers[0].locked = true)],
    ['hidden', (doc: ArchDocument) => void (doc.layers[0].visible = false)],
  ])('rests where the layer of the shape is %s: the drawing cannot be changed there', (_state, change) => {
    open(change)
    select(['a'])
    expect(rests()).toEqual([false, 'The layer of the selected shape is hidden or locked'])
  })

  it('makes nothing where it rests, however it is run', () => {
    for (const nodeIds of [[], ['a', 'b'], ['zone']]) {
      select(nodeIds)
      command().run()
    }
    expect(loops()).toEqual([])
    expect(store().past).toHaveLength(0)
    open((doc) => void (doc.layers[0].locked = true))
    select(['a'])
    command().run()
    expect(loops()).toEqual([])
    expect(store().past).toHaveLength(0)
  })
})
