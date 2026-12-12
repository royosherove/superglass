import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { isLoop, LOOP_LOGICS, NOTHING_SAID } from '../../model/loopLogic'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { duplicateSelection } from '../clipboard'
import type { CommandDef } from '../meta'
import { commandDefs } from './index'
import { loopCommands, SELECT_A_LOOP } from './loop'

/** The three commands that say a loop's logic from the list of commands: their words, when they rest and what they lay. */

function drawing(): ArchDocument {
  const doc = createDocument('Loop commands')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Tests' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Merge' })
  doc.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  doc.edges.again = createEdge({ id: 'again', source: 'b', target: 'b' })
  doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b' })
  return doc
}

const IDS = ['loop.while', 'loop.recursive', 'loop.none']
const store = () => useDoc.getState()
const logicOf = (id: ID) => store().doc.edges[id].logic
const select = (edgeIds: ID[], nodeIds: ID[] = []) => useUI.getState().select({ nodeIds, edgeIds })
const lower = (words: string) => words[0].toLowerCase() + words.slice(1)

function run(id: string): void {
  const def = loopCommands().find((each: CommandDef) => each.id === id)
  if (!def) throw new Error(`no command ${id}`)
  def.run()
}

beforeEach(() => {
  store().setDocument(drawing())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, activeLayerId: store().doc.layers[0].id })
})

describe('the commands that say a loop’s logic', () => {
  it('are three rows of the list, worded from the one table, with no key of their own', () => {
    const defs = loopCommands()
    expect(defs.map((def) => def.id)).toEqual(IDS)
    expect(defs.map((def) => def.title)).toEqual(['Logic: while … is true', 'Logic: calls itself', 'Logic: nothing said'])
    expect(defs.map((def) => def.title)).toEqual([LOOP_LOGICS.while.words, LOOP_LOGICS.recursive.words, NOTHING_SAID].map((words) => `Logic: ${lower(words)}`))
    // The word that these titles gave up is still a word that the list finds them by.
    expect(defs.every((def) => def.keywords?.split(' ').includes('loop'))).toBe(true)
    expect(defs.every((def) => def.keys === undefined)).toBe(true)
  })

  it('are among the commands of the app', () => {
    const ids = new Set(commandDefs().map((def) => def.id))
    expect(IDS.filter((id) => ids.has(id))).toEqual(IDS)
  })

  it('rest, each with the reason, while no loop is selected', () => {
    const rests = () => loopCommands().map((def) => [def.enabled?.(), def.meta?.unavailable])
    const resting = IDS.map(() => [false, SELECT_A_LOOP])
    expect(rests()).toEqual(resting)
    select([], ['a'])
    expect(rests()).toEqual(resting)
    select(['line'])
    expect(rests()).toEqual(resting)
    select(['loop'])
    expect(loopCommands().map((def) => def.enabled?.())).toEqual([true, true, true])
    expect(SELECT_A_LOOP).toBe('Select a connector from a shape back to itself first')
  })

  it('each lays its kind on the selected loop in one undo step, and the one in force is ticked', () => {
    select(['loop'])
    const ticked = () => loopCommands().map((def) => def.checked?.())
    expect(ticked()).toEqual([false, false, true])
    const steps = store().past.length
    run('loop.while')
    expect(logicOf('loop')).toBe('while')
    expect(store().past.length).toBe(steps + 1)
    expect(ticked()).toEqual([true, false, false])
    run('loop.recursive')
    expect(logicOf('loop')).toBe('recursive')
    expect(ticked()).toEqual([false, true, false])
    run('loop.none')
    expect('logic' in store().doc.edges.loop).toBe(false)
    expect(ticked()).toEqual([false, false, true])
    store().undo()
    store().undo()
    expect(logicOf('loop')).toBe('while')
    store().undo()
    expect('logic' in store().doc.edges.loop).toBe(false)
  })

  it('with two loops and a line between two shapes selected, the loops alone take it, in one step', () => {
    select(['loop', 'again', 'line'])
    const steps = store().past.length
    run('loop.recursive')
    expect([logicOf('loop'), logicOf('again'), logicOf('line')]).toEqual(['recursive', 'recursive', undefined])
    expect('logic' in store().doc.edges.line).toBe(false)
    expect(store().past.length).toBe(steps + 1)
  })

  it('Duplicate keeps the logic of a loop that goes with its shape', () => {
    store().updateEdge('loop', { logic: 'while' })
    select([], ['a'])
    duplicateSelection()
    const copies = Object.values(store().doc.edges).filter((edge) => isLoop(edge) && edge.source.nodeId !== 'a' && edge.source.nodeId !== 'b')
    expect(copies.map((edge) => edge.logic)).toEqual(['while'])
  })
})
