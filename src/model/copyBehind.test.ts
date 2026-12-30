import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../api'
import type { Originals } from '../api/originals'
import { isBehind, printsOfOriginal, samePrints } from './copyBehind'
import type { OriginalPrints } from './copyBehind'
import type { ArchDocument } from './types'

/** A copy of a bakery inside a town, held against the bakery as it is now: behind exactly where an update would find something. */

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const of = (bakery: ArchDocument): { originals: Originals } => ({ originals: { itself: 'town', read: new Map([['bakery', { doc: bakery }]]), there: [] } })
const made = (name: string, ops: object[], options = {}): ArchDocument => createFromOps(name, ops, options).doc
const after = (doc: ArchDocument, ops: object[], options = {}): ArchDocument => applyOps(doc, ops, options).doc

const BAKERY = made('Our bakery', [
  box('Oven', { position: { x: 0, z: 0 } }),
  box('Counter', { position: { x: 400, z: 0 } }),
  { op: 'connect', from: 'Oven', to: 'Counter', label: 'bread' },
  { op: 'createSubDiagram', shape: 'Oven', name: 'Inside the oven' },
  box('Tray', { diagram: 'g1' }),
])
const TOWN = made('Town', [box('Bread'), { op: 'insertDiagram', from: 'bakery', shape: 'Bread' }], of(BAKERY))

function behind(town: ArchDocument, bakery: ArchDocument): boolean {
  const copy = Object.values(town.diagrams!).find(({ copyOf }) => copyOf === 'bakery')!
  return isBehind(town, copy, printsOfOriginal(town, bakery, copy.copyPhase) as OriginalPrints)
}

/** Whether it is behind, and whether it still is once it was brought up to date. */
const beforeAndAfter = (town: ArchDocument, bakery: ArchDocument): [boolean, boolean] => [behind(town, bakery), behind(after(town, [{ op: 'updateFromOriginal' }], of(bakery)), bakery)]

describe('a copy held against its original', () => {
  it('is not behind as it was made, nor after changes of its own', () => {
    expect(behind(TOWN, BAKERY)).toBe(false)
    const mine = after(TOWN, [box('Shelf', { diagram: 'g1' }), { op: 'updateShape', diagram: 'g1', shape: 'Counter', label: 'Long counter' }, { op: 'removeShape', diagram: 'g2', shape: 'Tray' }])
    expect(behind(mine, BAKERY)).toBe(false)
  })

  it.each<[string, object[]]>([
    ['a new shape', [box('Shelf')]],
    ['a shape that went, with its connector', [{ op: 'removeShape', shape: 'Counter' }]],
    ['another name of a shape', [{ op: 'updateShape', shape: 'Counter', label: 'Long counter' }]],
    ['other words on a connector', [{ op: 'updateConnector', connector: 'e1', label: 'rolls' }]],
    ['a shape further in', [box('Second tray', { diagram: 'g1' })]],
    ['a diagram further in', [{ op: 'createSubDiagram', shape: 'Counter' }, box('Till', { diagram: 'Inside Counter' })]],
    ['its own name', [{ op: 'rename', name: 'The bakery' }]],
  ])('is behind after %s in the original, and no more once it is brought up to date', (_, ops) => {
    expect(beforeAndAfter(TOWN, after(BAKERY, ops))).toEqual([true, false])
  })

  it.each<[string, object[]]>([
    ['another place', [{ op: 'updateShape', shape: 'Oven', position: { x: 900, z: 300 } }]],
    ['another colour', [{ op: 'updateShape', shape: 'Oven', style: { fill: 'teal' } }]],
    ['a layout', [{ op: 'layout' }]],
  ])('is not behind after %s in the original', (_, ops) => {
    const turned = after(BAKERY, ops)
    expect(behind(TOWN, turned)).toBe(false)
    expect(samePrints(BAKERY, turned)).toBe(true)
  })

  it.each<[string, object[], object[]]>([
    ['the same shape', [{ op: 'updateShape', diagram: 'g1', shape: 'Counter', label: 'Till' }], [{ op: 'updateShape', shape: 'Counter', label: 'Long counter' }]],
    ['a shape that is gone here', [{ op: 'removeShape', diagram: 'g1', shape: 'Counter' }], [{ op: 'updateShape', shape: 'Counter', label: 'Long counter' }]],
    ['a shape that is gone there', [{ op: 'updateShape', diagram: 'g1', shape: 'Counter', label: 'Till' }], [{ op: 'removeShape', shape: 'Counter' }]],
    ['a connector to a shape that is gone here', [{ op: 'removeShape', diagram: 'g1', shape: 'Counter' }], [box('Shelf'), { op: 'connect', from: 'Shelf', to: 'Counter' }]],
  ])('is behind once where both changed %s, and is settled by the update that names it', (_, here, there) => {
    expect(beforeAndAfter(after(TOWN, here), after(BAKERY, there))).toEqual([true, false])
  })

  it('is not behind for a thing that was added on both sides under one id', () => {
    const here = after(TOWN, [box('Shelf', { diagram: 'g1', id: 'n9' })])
    expect(behind(here, after(BAKERY, [box('Window', { id: 'n9' })]))).toBe(false)
  })

  it('goes by the phase that the copy shows, and says where the original has it no more', () => {
    const phased = after(BAKERY, [{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Later' }])
    const town = made('Town', [box('Bread'), { op: 'insertDiagram', from: 'bakery', shape: 'Bread', phase: 'Today' }], of(phased))
    expect(behind(town, phased)).toBe(false)
    expect(behind(town, after(phased, [box('Shelf', { phase: 'Later' })]))).toBe(false)
    expect(behind(town, after(phased, [box('Shelf')]))).toBe(true)
    expect(printsOfOriginal(town, BAKERY, 'Today')).toMatchObject({ ok: false, why: 'noPhase' })
  })

  it('changes neither drawing', () => {
    const [town, bakery] = [structuredClone(TOWN), structuredClone(BAKERY)]
    behind(TOWN, BAKERY)
    samePrints(TOWN, BAKERY)
    expect([TOWN, BAKERY]).toEqual([town, bakery])
  })

  it('reads a print that says nothing by what the copy holds', () => {
    const torn = structuredClone(TOWN)
    torn.diagrams!.g1.copyPrint = 'no print'
    expect(behind(torn, BAKERY)).toBe(false)
    expect(behind(torn, after(BAKERY, [box('Shelf')]))).toBe(true)
  })
})
