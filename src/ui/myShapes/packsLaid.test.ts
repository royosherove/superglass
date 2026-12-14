import { afterEach, describe, expect, it } from 'vitest'
import type { ConceptSpec } from '../../model/defaults'
import { keepLaidPacks, laidPacks } from './packsLaid'

const shape = (id: string): ConceptSpec => ({ id, name: id, group: 'Tools', kind: 'box', label: id, hint: '' })

afterEach(() => keepLaidPacks([]))

describe('the packs whose shapes are laid, kept for the Library', () => {
  it('are none until a laying says some', () => {
    expect(laidPacks()).toEqual([])
  })

  it('are, by folder, the name and the shapes of each pack that brought a shape; a pack that brought none is not kept', () => {
    const hello = { folder: 'hello', name: 'Hello pack', shapes: [shape('x-hello.router')] }
    keepLaidPacks([hello, { folder: 'icons', name: 'Icons alone', shapes: [] }])
    expect(laidPacks()).toEqual([hello])
  })

  it('are those of the last laying alone', () => {
    keepLaidPacks([{ folder: 'hello', name: 'Hello pack', shapes: [shape('x-hello.router')] }])
    keepLaidPacks([{ folder: 'late', name: 'Late pack', shapes: [shape('x-late.gate')] }])
    expect(laidPacks().map((pack) => pack.folder)).toEqual(['late'])
  })
})
