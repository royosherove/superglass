import { describe, expect, it } from 'vitest'
import { LIMITS, serializeDocument, WORLD } from '../model/validate'
import { bakeryMovedApart, bakeryStack } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { BATCH_WORK_AT_MOST, applyOps, TOO_MUCH_WORK } from './ops'
import type { Op } from './ops'
import { LAYING_PLACE_WORK } from './batchKindsTell'
import { describeChanges } from './diff'
import { describeDocument } from './outline'

const set = (layersApart: unknown): Op => ({ op: 'setSettings', layersApart }) as Op
const said = (doc: ArchDocument, layersApart: boolean): string | undefined => applyOps(doc, [set(layersApart)]).results[0].say

describe('setSettings with layersApart', () => {
  it('lays the layers apart in the flat view, moves nothing and says so; false gives the first file back', () => {
    const doc = bakeryStack(false)
    const { doc: apart, results } = applyOps(doc, [set(true)])
    expect(results[0].say).toBe('In the flat view each layer now lies below the one above it. Nothing was moved: the 3D view and the positions are as they were.')
    expect(apart).toEqual({ ...doc, settings: { ...doc.settings, layersApart: true } })
    const back = applyOps(apart, [set(false)])
    expect(back.results[0].say).toBe('In the flat view each layer lies where its shapes stand again.')
    expect(serializeDocument(back.doc)).toBe(serializeDocument(doc))
  })

  it('says where it was so already', () => {
    expect(said(bakeryStack(), true)).toBe('The layers lie apart in the flat view already.')
    expect(said(bakeryStack(false), false)).toBe('The layers do not lie apart in the flat view: nothing changed.')
  })

  it('says where nothing looks different, and why', () => {
    expect(said(bakeryMovedApart(), true)).toBe('It is set, and nothing looks different: no two layers lie over one another.')
    const low = bakeryStack(false)
    for (const shape of Object.values(low.nodes)) shape.position.z += WORLD - 400
    expect(said(low, true)).toBe('It is set, and nothing looks different: laid apart, the layers would pass the bounds of what a file may hold.')
  })

  it('looks at the diagrams inside too', () => {
    const doc = applyOps(bakeryMovedApart(), [{ op: 'createSubDiagram', shape: 'Shop1' }]).doc
    const [id] = Object.keys(doc.diagrams ?? {})
    const { layers, groundLayerId, nodes, edges } = bakeryStack(false)
    expect(said({ ...doc, diagrams: { [id]: { ...doc.diagrams![id], layers, groundLayerId, nodes, edges } } }, true)).toMatch(/^In the flat view each layer now lies/)
  })

  it('is true or false, and of the whole document', () => {
    expect(() => applyOps(bakeryStack(false), [set('yes')])).toThrow('"layersApart" must be true or false')
    const doc = applyOps(bakeryStack(false), [{ op: 'createSubDiagram', shape: 'Shop1' }]).doc
    expect(() => applyOps(doc, [{ ...set(true), diagram: Object.keys(doc.diagrams!)[0] } as Op])).toThrow('The other settings belong to the whole document')
  })

  it('the shapes that it reads count toward the work of its batch', () => {
    const doc = bakeryStack(false)
    const shape = doc.nodes.Shop1
    for (let at = Object.keys(doc.nodes).length; at < LIMITS.nodes; at++) doc.nodes[`more${at}`] = { ...shape, id: `more${at}` }
    const turns = Math.ceil(BATCH_WORK_AT_MOST / (LAYING_PLACE_WORK * LIMITS.nodes)) + 1
    const batch = Array.from({ length: turns }, () => [set(true), set(false)]).flat()
    expect(() => applyOps(doc, batch)).toThrow(TOO_MUCH_WORK)
  })
})

describe('what is told of a drawing whose layers lie apart', () => {
  it('the outline says it among the settings', () => {
    expect(describeDocument(bakeryStack())).toMatch(/^Settings: .*flat view: each layer below the one above it/m)
    expect(describeDocument(bakeryStack(false))).not.toContain('flat view')
  })

  it('a comparison says it in one line', () => {
    const off = bakeryStack(false)
    const on = { ...off, settings: { ...off.settings, layersApart: true as const } }
    expect(describeChanges(off, on).join('\n')).toMatch(/in the flat view each layer now lies below the one above it$/)
    expect(describeChanges(on, off).join('\n')).toMatch(/in the flat view each layer lies where its shapes stand again$/)
  })
})
