import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { conceptById, createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace } from '../packs/shapesHere'
import { applyOps, MAX_OPS } from './ops'
import { readPack, readShape } from './testing/laidPacksKit'

/**
 * Batches and drawings that were taken before an operation took the id of a pack's shape, asked for a workspace
 * with a pack installed: what each is answered now.
 */

const MARSH = '/srv/marsh'
const REED = copiedShapeId('thatchery', 'reed')!
const BUNDLE = copiedShapeId('thatchery', 'bundle')!

const inMarsh = (ops: unknown[], doc: ArchDocument) => applyOps(doc, ops, { packsOf: MARSH })
const alone = (ops: unknown[], doc: ArchDocument) => applyOps(doc, ops)
/** A drawing that holds a shape of each of these concepts as a pick by hand leaves it: the id, and the look of a plain box. */
function holding(...concepts: string[]): ArchDocument {
  const plain = alone(concepts.map((_, nth) => ({ op: 'addShape', label: `Shape ${nth + 1}`, id: `s${nth + 1}` })), createDocument()).doc
  const nodes = Object.fromEntries(Object.entries(plain.nodes).map(([id, node], nth) => [id, { ...node, concept: concepts[nth] }]))
  return { ...plain, nodes }
}

beforeEach(() => {
  keepShapesOfWorkspace(MARSH)([
    readPack('thatchery', 'The thatchery', readShape('reed', { run: { role: 'none' } }), readShape('bundle', { run: { role: 'none' } })),
    readPack('kiro', 'A folder named as a pack of the app', readShape('agent', { kind: 'diamond' })),
  ])
  takePackSetsHere(() => null)
})

afterEach(() => takePackSetsHere(() => null))

describe('what was taken before, asked for a workspace with a pack installed', () => {
  it('takes as many operations as a batch holds, each with a label of the form of an id, and answers as a batch with no workspace: a label stays a label', () => {
    const drawing = alone([{ op: 'addShape', label: 'Roof', id: 's1' }], createDocument()).doc
    const ops = Array.from({ length: MAX_OPS }, (_, nth) => ({ op: 'updateShape', shape: 's1', label: copiedShapeId('thatchery', `sheaf-${nth}`) }))
    const answer = inMarsh(ops, drawing)
    expect(answer.doc.nodes.s1).toMatchObject({ label: `x-thatchery.sheaf-${MAX_OPS - 1}`, kind: drawing.nodes.s1.kind })
    expect(answer.doc.nodes.s1.concept).toBeUndefined()
    expect(JSON.stringify(answer)).toBe(JSON.stringify(alone(ops, drawing)))
  })

  it('refuses a batch whose operations hold one such text more, in the sentence of the count', () => {
    const ops = [{ op: 'addShape', label: 'Roof', notes: Array.from({ length: MAX_OPS + 1 }, (_, nth) => copiedShapeId('thatchery', `sheaf-${nth}`)) }]
    expect(() => inMarsh(ops, createDocument())).toThrow('ops[0] (batch): The operations hold more than 10000 different texts of the form of the id of a pack\'s shape')
  })

  it('takes addShape, connect, updateShape, a step of a scenario and layout on a drawing that holds shapes of a read pack placed by hand, and says which of them it answers otherwise than a batch with no workspace', () => {
    const drawing = holding(REED, BUNDLE)
    const batches: Record<string, unknown[]> = {
      addShape: [{ op: 'addShape', label: 'Beside' }],
      connect: [{ op: 'connect', from: 's1', to: 's2' }],
      updateShape: [{ op: 'updateShape', shape: 's1', label: 'Renamed' }],
      scenario: [{ op: 'connect', from: 's1', to: 's2', id: 'c1' }, { op: 'setScenario', scenario: 'A walk', starts: [{ at: 's1' }], steps: [{ hop: 's1 -> s2', say: 'On.' }] }],
      layout: [{ op: 'layout' }],
    }
    const otherwise = Object.entries(batches).filter(([, ops]) => JSON.stringify(inMarsh(ops, drawing)) !== JSON.stringify(alone(ops, drawing)))
    // None is refused. A connector to such a shape is made by what the pack's file says of a run, as the page makes it.
    expect(otherwise.map(([name]) => name)).toEqual(['connect', 'scenario'])
  })

  it('takes a batch on a drawing whose pack is away or has no such shape, and leaves that shape, its id and its look as they were', () => {
    const drawing = holding('x-ferry.oar', 'x-thatchery.ladder')
    const after = inMarsh([{ op: 'addShape', label: 'Beside' }, { op: 'connect', from: 's1', to: 'Beside' }], drawing).doc
    expect([after.nodes.s1, after.nodes.s2]).toEqual([drawing.nodes.s1, drawing.nodes.s2])
    expect(Object.keys(after.nodes)).toHaveLength(3)
  })

  it('answers a folder that is named as a pack of the app by how it stands, like any other', () => {
    expect(Object.values(inMarsh([{ op: 'addShape', concept: 'x-kiro.agent' }], createDocument()).doc.nodes)[0]).toMatchObject({ concept: 'x-kiro.agent', kind: 'diamond' })
    expect(() => inMarsh([{ op: 'addShape', concept: 'x-c4.container' }], createDocument())).toThrow('and the workspace has no pack "c4".')
    expect(conceptById('x-kiro.agent')).toBeUndefined()
  })
})
