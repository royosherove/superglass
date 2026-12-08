import { describe, expect, it } from 'vitest'
import { entry } from '../files/table'
import type { FileTable } from '../files/table'
import { createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { bodyModel, bodyParts, namesModel } from './body'
import { baseOf, bodyBox, boxOfModel, sizedByHandles } from './solid'
import { LEGO_PERSON } from './testing/figures'
import { partsOf } from './testing/partsOf'

const HASH = 'a'.repeat(64)
/** A stored model twice as tall as wide, and a stored file that is no model. */
const FILES: FileTable = {
  f1: entry('tower.stl.solid', { type: 'application/octet-stream', bytes: 32 + 18 * 12, hash: HASH }, { solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } }),
  f2: entry('notes.txt', { type: 'text/plain', bytes: 9, hash: 'b'.repeat(64) }),
}

function model(more: Partial<NodeItem> = {}): NodeItem {
  return { ...createNode({ layerId: 'l', kind: 'art', label: 'Tower' }), file: 'f1', ...more }
}

describe('the base of a model whose box is next to nothing', () => {
  /** What a shape's side may be: the document's own bound. */
  const within = (size: Partial<Record<'width' | 'depth' | 'height', number>>): boolean => Object.values(size).every((side) => side >= 1 && side <= 100_000)

  it('is a usual shape\'s base where no scale fits the box: never a side that is not a number', () => {
    expect(baseOf({ width: 1e-310, depth: 1e-310, height: 1e-310 })).toEqual({ width: 120, depth: 160, height: 160 })
    expect(baseOf({ width: 5e-324, depth: 5e-324, height: 5e-324 }, { width: 300, depth: 300 })).toEqual({ width: 120, depth: 160, height: 160 })
  })

  it('stays within what a shape may be at a corner drag, whatever the entry says of its box', () => {
    const speck: FileTable = { f1: { ...FILES.f1, solid: { triangles: 1, box: [1e-310, 1e-310, 1e-310] } } }
    expect(within(sizedByHandles(model(), { width: 300, depth: 300 }, false, speck))).toBe(true)
    // The least side an entry may say beside the longest: the scale that fits the footprint is a number, and far too large for the height.
    const needle: FileTable = { f1: { ...FILES.f1, solid: { triangles: 1, box: [2 ** -149, 2 ** -149, 1_000_000] } } }
    expect(sizedByHandles(model(), { width: 300, depth: 300 }, false, needle)).toEqual({ width: 300, depth: 100_000, height: 100_000 })
  })
})

describe('the body of a shape that names a stored 3D model', () => {
  it('is the model its file names, for an artwork shape with no parts', () => {
    expect(namesModel(model())).toBe(true)
    expect(bodyModel(model(), FILES)).toBe(FILES.f1)
    expect(bodyBox(model(), FILES)).toEqual({ width: 0.5, depth: 0.25, height: 1 })
  })

  it('is its parts where it has parts beside the file: parts win', () => {
    const both = model({ parts: partsOf(LEGO_PERSON) })
    expect(bodyParts(both)).toBe(both.parts)
    expect(namesModel(both)).toBe(false)
    expect(bodyModel(both, FILES)).toBeNull()
  })

  it('is no model where the file is not one, where the table has no such file, and for a shape of another kind', () => {
    expect(bodyModel(model({ file: 'f2' }), FILES)).toBeNull()
    expect(bodyModel(model({ file: 'f9' }), FILES)).toBeNull()
    expect(bodyModel(model(), undefined)).toBeNull()
    expect(bodyModel(model({ kind: 'image' }), FILES)).toBeNull()
    expect(bodyBox(model({ kind: 'image' }), FILES)).toBeNull()
  })

  it('stands on a base as a figure does: as wide and as tall as the fitted model, as deep as the larger of its depth and height', () => {
    expect(baseOf(boxOfModel(FILES.f1.solid!))).toEqual({ width: 80, depth: 160, height: 160 })
  })
})

describe('a model sized by its handles', () => {
  const tower = model({ size: { width: 80, depth: 160, height: 160 } })

  it('keeps its proportions: the model is fitted into the new footprint and the size is the base of that', () => {
    expect(sizedByHandles(tower, { width: 160, depth: 320 }, false, FILES)).toEqual({ width: 160, depth: 320, height: 320 })
    expect(sizedByHandles(tower, { width: 40, depth: 80 }, false, FILES)).toEqual({ width: 40, depth: 80, height: 80 })
  })

  it('is no taller than its base is deep once its box is freed', () => {
    expect(sizedByHandles(tower, { width: 160, depth: 100 }, true, FILES)).toEqual({ width: 160, depth: 100, height: 100 })
  })

  it('needs the table of files: without it only the base would grow', () => {
    expect(sizedByHandles(tower, { width: 160, depth: 320 }, false, undefined)).toEqual({ width: 160, depth: 320 })
  })
})
