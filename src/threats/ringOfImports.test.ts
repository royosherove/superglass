import { describe, expect, it } from 'vitest'
import { loadedWith, sourcesOf } from '../testing/imports'

describe('the imports among the files of the threat model', () => {
  it('make no ring: no file is loaded by a file that it loads, so each may read the other where it is loaded', () => {
    const files = sourcesOf('src/threats')
    const loads = new Map(files.map((file) => [file, new Set(loadedWith(file).files)]))
    const rings = files.flatMap((file) => files.filter((other) => other > file && loads.get(file)?.has(other) && loads.get(other)?.has(file)).map((other) => `${file} <-> ${other}`))
    expect(rings).toEqual([])
  })
})
