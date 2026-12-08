import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { loadedWith, sourcesOf } from '../testing/imports'
import { shippedPacks } from './shipped'

const BUILTIN = resolve(import.meta.dirname, '../../builtin')

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1)

/** The packs of builtin/ as the folder holds them on disk: each folder with a small file, and its shapes' files by their ids. */
function onDisk() {
  return readdirSync(BUILTIN)
    .filter((id) => existsSync(resolve(BUILTIN, id, 'arch3d-pack.json')))
    .sort()
    .map((id) => {
      const folder = resolve(BUILTIN, id, 'shapes')
      const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')) : []
      return {
        id,
        manifest: readFileSync(resolve(BUILTIN, id, 'arch3d-pack.json'), 'utf8'),
        shapes: files.map((name) => ({ id: name.slice(0, -'.json'.length), text: readFileSync(resolve(folder, name), 'utf8') })).sort(byId),
      }
    })
}

describe('the packs that come with the app', () => {
  it('are the folders of builtin/, each with the text of its small file and of every file of a shape', () => {
    const found = shippedPacks().map((pack) => ({ ...pack, shapes: [...pack.shapes].sort(byId) }))
    expect(found).toEqual(onDisk())
    expect(found.some((pack) => pack.shapes.length > 0)).toBe(true)
  })

  it('cost at most 14 KB packed for the files of all their shapes, which the first download carries', () => {
    const texts = shippedPacks().flatMap((pack) => pack.shapes.map((shape) => shape.text))
    expect(gzipSync(texts.join(''), { level: 9 }).length).toBeLessThanOrEqual(14 * 1024)
  })

  it("are read by files that load nothing of the model's catalogue, so that the model can read them as it loads", () => {
    const readers = [...sourcesOf('src/packs'), 'src/extend/packs/manifest.ts']
    const reaching = readers.filter((file) => loadedWith(file).files.includes('src/model/defaults.ts'))
    expect(reaching).toEqual([])
  })
})
