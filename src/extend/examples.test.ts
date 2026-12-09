import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { examplesIn } from './examples'

describe('the examples a kind ships', () => {
  it('are offered under the name each file says, in the order of the files\' names, and read only when asked for', async () => {
    const read: string[] = []
    const file = (path: string, extension: unknown) => [path, async () => (read.push(path), extension)] as const
    const files = Object.fromEntries([file('./b-second.superglass-ext.json', { name: ' Second ' }), file('./a-first.superglass-ext.json', { name: 'First' })])
    expect(read).toEqual([])
    expect(await examplesIn(files)).toEqual([
      { name: 'First', extension: { name: 'First' } },
      { name: 'Second', extension: { name: ' Second ' } },
    ])
    expect(read).toEqual(['./a-first.superglass-ext.json', './b-second.superglass-ext.json'])
  })

  it('fall back on the file\'s own name where the file says none', async () => {
    const files = { './folder/plain.superglass-ext.json': async () => ({ name: 7 }), './bare.superglass-ext.json': async () => 'no object' }
    expect((await examplesIn(files)).map((one) => one.name)).toEqual(['bare', 'plain'])
  })

  it('names an example after its file under every ending of an extension’s file, where the file says no name', async () => {
    const files = Object.fromEntries(TECH.extension.read.map((end, at) => [`./folder/plain-${at}${end}`, async () => ({})]))
    expect((await examplesIn(files)).map((one) => one.name)).toEqual(TECH.extension.read.map((_end, at) => `plain-${at}`))
  })
})
