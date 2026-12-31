import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { loadedWith, sourcesOf } from '../testing/imports'
import { OWN_WORDS_FILE } from './ownWords'
import { RESOURCE_TYPES_FILE } from './resourceTypes'
import { ROWS_FILE } from './serviceRows'
import { shippedOwnWords, shippedPacks, shippedResourceTypes, shippedTable } from './shipped'

const BUILTIN = resolve(import.meta.dirname, '../../builtin')

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1)

/** The packs of builtin/ as the folder holds them on disk: each folder with a small file, and its shapes' files and the pictures beside them by their ids. */
function onDisk() {
  return readdirSync(BUILTIN)
    .filter((id) => existsSync(resolve(BUILTIN, id, 'superglass-pack.json')))
    .sort()
    .map((id) => {
      const folder = resolve(BUILTIN, id, 'shapes')
      const files = (ending: string) =>
        (existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(ending)) : []).map((name) => ({ id: name.slice(0, -ending.length), text: readFileSync(resolve(folder, name), 'utf8') })).sort(byId)
      return { id, manifest: readFileSync(resolve(BUILTIN, id, 'superglass-pack.json'), 'utf8'), shapes: files('.json'), pictures: files('.svg') }
    })
}

describe('the packs that come with the app', () => {
  it('are the folders of builtin/, each with the text of its small file, of every file of a shape and of every picture beside one', () => {
    const found = shippedPacks().map((pack) => ({ ...pack, shapes: [...pack.shapes].sort(byId), pictures: [...(pack.pictures ?? [])].sort(byId) }))
    expect(found).toEqual(onDisk())
    expect(found.some((pack) => pack.shapes.length > 0)).toBe(true)
  })

  it('hand on the table of rows of each folder that holds one, to the letter, and none for a folder without one', () => {
    const folders = readdirSync(BUILTIN)
    const holding = folders.filter((id) => existsSync(resolve(BUILTIN, id, ROWS_FILE)))
    expect(holding).toEqual(['aws'])
    expect(holding.map(shippedTable)).toEqual(holding.map((id) => readFileSync(resolve(BUILTIN, id, ROWS_FILE), 'utf8')))
    expect(folders.filter((id) => !holding.includes(id)).map(shippedTable).filter((text) => text !== undefined)).toEqual([])
    expect([shippedTable('toString'), shippedTable('../aws'), shippedTable('')]).toEqual([undefined, undefined, undefined])
  })

  it('hand on the list of resource types of each folder that holds one, to the letter, and none for a folder without one', () => {
    const folders = readdirSync(BUILTIN)
    const holding = folders.filter((id) => existsSync(resolve(BUILTIN, id, RESOURCE_TYPES_FILE)))
    expect(holding).toEqual(['aws'])
    expect(holding.map(shippedResourceTypes)).toEqual(holding.map((id) => readFileSync(resolve(BUILTIN, id, RESOURCE_TYPES_FILE), 'utf8')))
    expect(folders.filter((id) => !holding.includes(id)).map(shippedResourceTypes).filter((text) => text !== undefined)).toEqual([])
    expect([shippedResourceTypes('toString'), shippedResourceTypes('../aws'), shippedResourceTypes('')]).toEqual([undefined, undefined, undefined])
  })

  it('hand on the own words of each folder that holds them, to the letter, and none for a folder without them', () => {
    const folders = readdirSync(BUILTIN)
    const holding = folders.filter((id) => existsSync(resolve(BUILTIN, id, OWN_WORDS_FILE))).sort()
    expect(holding).toEqual(['azure', 'cloudflare', 'gcp'])
    expect(holding.map(shippedOwnWords)).toEqual(holding.map((id) => readFileSync(resolve(BUILTIN, id, OWN_WORDS_FILE), 'utf8')))
    expect(folders.filter((id) => !holding.includes(id)).map(shippedOwnWords).filter((text) => text !== undefined)).toEqual([])
    expect([shippedOwnWords('toString'), shippedOwnWords('../gcp'), shippedOwnWords('')]).toEqual([undefined, undefined, undefined])
  })

  it('every pack of builtin/ and the example pack hold one small file, under the name that is written, and none under another name that is read', () => {
    const builtin = readdirSync(BUILTIN, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    const folders = [...builtin.map((entry) => resolve(BUILTIN, entry.name)), resolve(import.meta.dirname, '../../examples/packs/hello')]
    expect(builtin.length).toBe(shippedPacks().length)
    const held = (folder: string): string[] => TECH.packFile.read.filter((name) => existsSync(resolve(folder, name)))
    expect(folders.filter((folder) => held(folder).join() !== TECH.packFile.written)).toEqual([])
  })

  // 42 KB is less than one part in twenty of the app's main file, so names, hints and search words come with the first download.
  it('cost at most 42 KB packed for the files of all their shapes, which the first download carries', () => {
    const texts = shippedPacks().flatMap((pack) => pack.shapes.map((shape) => shape.text))
    expect(gzipSync(texts.join(''), { level: 9 }).length).toBeLessThanOrEqual(42 * 1024)
  })

  it("are read by files that load nothing of the model's catalogue, so that the model can read them as it loads", () => {
    const readers = [...sourcesOf('src/packs'), 'src/extend/packs/manifest.ts']
    const reaching = readers.filter((file) => loadedWith(file).files.includes('src/model/defaults.ts'))
    expect(reaching).toEqual([])
  })
})
