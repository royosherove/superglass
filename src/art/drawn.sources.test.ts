import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'

/** What the one place that draws an SVG picture loads: a drawing that it makes can reach nothing that keeps or sends one. */
describe('the sources of the place that draws an SVG picture', () => {
  it('load nothing of a store, of what is kept, of a server or of an export, and no drawing library', () => {
    const { files, packages } = loadedWith('src/art/drawn.ts')
    expect(files.filter((one) => /^src\/(store|persistence|remote|export)\//.test(one))).toEqual([])
    expect([...packages.keys()]).not.toContain('three')
  })
})
