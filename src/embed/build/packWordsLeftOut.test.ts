import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as shippedSets from '../../art/shippedSets'
import { cloudMakers } from '../../model/cloudMakers'
import { CONCEPTS, EVERY_SHIPPED_PACK } from '../../model/defaults'
import { TECH } from '../../name.mjs'
import { packWordsLeftOut } from './packWordsLeftOut.ts'
import type { AskedAs } from './packWordsLeftOut.ts'

const TOP = resolve(import.meta.dirname, '../../..')
const SMALL = TECH.packFile.written

/** A file of a folder of builtin/, named from the top of the repository, with its text. */
interface OfAPack {
  file: string
  text: string
}

const read = (file: string): OfAPack => ({ file, text: readFileSync(resolve(TOP, file), 'utf8') })
const PACKS = readdirSync(resolve(TOP, 'builtin')).filter((id) => existsSync(resolve(TOP, 'builtin', id, SMALL)))
const SMALL_FILES = PACKS.map((id) => read(`builtin/${id}/${SMALL}`))
const SHAPE_FILES = PACKS.flatMap((id) => {
  const shapes = `builtin/${id}/shapes`
  return existsSync(resolve(TOP, shapes)) ? readdirSync(resolve(TOP, shapes)).filter((name) => name.endsWith('.json')).map((name) => read(`${shapes}/${name}`)) : []
})

const left = ({ file, text }: OfAPack, askedAs: AskedAs): Record<string, unknown> => JSON.parse(packWordsLeftOut(file, text, askedAs))

/** The modules of the app that read the packs, loaded anew on the files as the build of the viewer loads them. */
let still: { model: Pick<typeof import('../../model/defaults'), 'CONCEPTS' | 'EVERY_SHIPPED_PACK'>; makers: ReturnType<typeof cloudMakers>; sets: typeof shippedSets }

beforeAll(async () => {
  vi.resetModules()
  for (const { file, text } of SMALL_FILES) vi.doMock(`../../../${file}`, () => ({ default: JSON.parse(packWordsLeftOut(file, text, 'object')) }))
  // The texts are turned where the app is handed them: a test run reads the files of the packs as one table (src/packs/artworkTable.ts), not one module a file.
  vi.doMock('../../packs/shipped', async (original) => {
    const app = await original<typeof import('../../packs/shipped')>()
    return {
      ...app,
      shippedPacks: () =>
        app.shippedPacks().map((pack) => ({
          ...pack,
          manifest: packWordsLeftOut(`builtin/${pack.id}/${SMALL}`, pack.manifest, 'text'),
          shapes: pack.shapes.map(({ id, text }) => ({ id, text: packWordsLeftOut(`builtin/${pack.id}/shapes/${id}.json`, text, 'text') })),
        })),
    }
  })
  const model = await import('../../model/defaults')
  still = { model, makers: (await import('../../model/cloudMakers')).cloudMakers(), sets: await import('../../art/shippedSets') }
})
afterAll(() => vi.resetModules())

describe('the small file of a pack as the build of the viewer loads it', () => {
  it('says as a text all that the file says but for the words of the Library, and that it has a notice where it has one', () => {
    for (const small of SMALL_FILES) {
      const { about: _about, use: _use, together: _together, release: _release, notice, ...rest } = JSON.parse(small.text)
      expect(left(small, 'text'), small.file).toEqual({ ...rest, ...(notice !== undefined && { notice: 'x' }) })
    }
  })

  it('says as an object the name and the icon set of a pack that brings one, and nothing of any other', () => {
    for (const small of SMALL_FILES) {
      const { name, brings } = JSON.parse(small.text)
      expect(left(small, 'object'), small.file).toEqual(brings.iconSet ? { name, brings: { iconSet: brings.iconSet } } : {})
    }
  })

  it('holds in neither form a sentence about the pack, of when to use it or of how its shapes go together', () => {
    const sentences = SMALL_FILES.flatMap(({ text }) => {
      const { about, use, together } = JSON.parse(text)
      return [about, use, together].filter((sentence): sentence is string => typeof sentence === 'string')
    })
    expect(sentences.length).toBeGreaterThanOrEqual(PACKS.length)
    const loaded = SMALL_FILES.flatMap((small) => (['text', 'object'] as const).map((askedAs) => packWordsLeftOut(small.file, small.text, askedAs))).join('\n')
    expect(sentences.filter((sentence) => loaded.includes(JSON.stringify(sentence).slice(1, -1)))).toEqual([])
  })
})

describe('the file of a shape as the build of the viewer loads it', () => {
  it('says all that the file says but for the everyday words that the search finds the shape by', () => {
    const wordy = SHAPE_FILES.filter((shape) => 'words' in JSON.parse(shape.text))
    expect(wordy.length).toBeGreaterThan(0)
    for (const shape of SHAPE_FILES) {
      const { words: _words, ...rest } = JSON.parse(shape.text)
      expect(left(shape, 'text'), shape.file).toEqual(rest)
      expect(rest.hint, shape.file).toEqual(expect.any(String))
    }
  })
})

describe('the packs read from the files as the build of the viewer loads them', () => {
  it('are the packs of the app with no fault, with nothing new said as left out, and with the same shapes but for their everyday words, the same orders and pictures', () => {
    const wordless = (shapes: typeof CONCEPTS) => shapes.map(({ words: _words, ...shape }) => shape)
    const read = (packs: typeof EVERY_SHIPPED_PACK) => packs.map(({ id, name, brings, bar, shapes, orders, pictures, left, faults }) => ({ id, name, brings, bar, shapes: wordless(shapes), orders, pictures, left, faults }))
    expect(still.model.EVERY_SHIPPED_PACK).toHaveLength(PACKS.length)
    expect(read(still.model.EVERY_SHIPPED_PACK)).toEqual(read(EVERY_SHIPPED_PACK))
    expect(still.model.EVERY_SHIPPED_PACK.flatMap((pack) => pack.faults)).toEqual([])
    expect(wordless(still.model.CONCEPTS)).toEqual(wordless(CONCEPTS))
    expect(still.model.CONCEPTS.filter((shape) => shape.words !== undefined)).toEqual([])
  })

  it('name the same packs of the makers', () => {
    expect(still.makers.map((pack) => pack.id)).toEqual(cloudMakers().map((pack) => pack.id))
    expect(still.makers).not.toEqual([])
  })

  it('give the same icon sets in the same order, and the same ones drawn by hand', () => {
    const named = (sets: typeof shippedSets.SHIPPED_SETS) => sets.map(({ id, name }) => ({ id, name }))
    expect(named(still.sets.SHIPPED_SETS)).toEqual(named(shippedSets.SHIPPED_SETS))
    expect(still.sets.SHIPPED_SETS).not.toEqual([])
    expect([...still.sets.FREEHAND_SETS]).toEqual([...shippedSets.FREEHAND_SETS])
    // These rows read the files as they were left, and not the files of the app.
    expect(still.sets.SHIPPED_SETS.filter((set) => set.description !== '')).toEqual([])
  })
})

describe('a text that the build of the viewer loads as it is', () => {
  it('is a small file that is no JSON object, and every file that is neither the small file of a pack nor the file of a shape', () => {
    const small = `builtin/pottery/${SMALL}`
    const words = '{ "about": "Kilns", "words": "oven" }'
    for (const askedAs of ['text', 'object'] as const) {
      for (const text of ['', 'about', '[ 1 ]', 'null', '"about"', '{ "about": ']) for (const file of [small, 'builtin/pottery/shapes/kiln.json']) expect(packWordsLeftOut(file, text, askedAs), text).toBe(text)
      for (const file of ['builtin/pottery/service-rows.json', 'builtin/pottery/resource-types.json', 'builtin/pottery/own-words.json', `builtin/pottery/more/${SMALL}`, 'builtin/pottery/shapes/more/kiln.json', `src/pottery/${SMALL}`]) expect(packWordsLeftOut(file, words, askedAs), file).toBe(words)
    }
  })

  it('and a notice that says nothing stays as it is written: it is no notice in the app either', () => {
    expect(packWordsLeftOut(`builtin/pottery/${SMALL}`, '{"notice":" "}', 'text')).toBe('{"notice":" "}')
  })
})

describe('the script that builds the viewer', () => {
  it('loads the files of the packs by this table, in both forms', () => {
    const build = readFileSync(resolve(TOP, 'scripts/build-viewer.mjs'), 'utf8')
    expect(build).toContain("packWordsLeftOut(file, text, asText ? 'text' : 'object')")
  })
})
