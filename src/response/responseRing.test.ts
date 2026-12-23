import { describe, expect, it } from 'vitest'
import { loadedWith, sourcesOf } from '../testing/imports'

describe('the reading of an incident response beside the threat model', () => {
  it('is loaded by no file of the threat model: it reads their helpers, and they read nothing of it', () => {
    const threats = sourcesOf('src/threats')
    const response = new Set(sourcesOf('src/response'))
    expect([threats.length > 0, response.size > 0]).toEqual([true, true])
    expect(threats.filter((file) => loadedWith(file).files.some((loaded) => response.has(loaded)))).toEqual([])
  })

  it('loads files of the threat model, so the row above reads the names of files as the walk gives them', () => {
    const [reader] = sourcesOf('src/response').filter((file) => file.endsWith('responseRead.ts'))
    expect(loadedWith(reader).files.some((loaded) => sourcesOf('src/threats').includes(loaded))).toBe(true)
  })
})
