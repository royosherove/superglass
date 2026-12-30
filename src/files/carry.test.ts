import { describe, expect, it } from 'vitest'
import { arrivingFile, carriedFiles, landCarried, landedIds, withCarried } from './carry'
import { dataUrl } from './base64'
import { FILE_LIMITS } from './limits'
import { DEFAULT_NODE_STYLE } from '../model/defaults'
import { entry, factsOf, readFiles } from './table'
import { tableOf } from './tableTestkit'

const photo = entry('photo.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1])))
const spec = entry('spec.pdf', factsOf(new TextEncoder().encode('%PDF-1.7')))

describe('carriedFiles: a copy travels with the entries its shapes name', () => {
  it('carries each named entry once, under the id it has where it is copied from, and no other', () => {
    const doc = { files: { f1: photo, f2: spec } }
    expect(carriedFiles(doc, [{ file: 'f1' }, { file: 'f1' }, {}])).toEqual({ f1: photo })
  })

  it('carries nothing for shapes that name no file, or one the table has not', () => {
    expect(carriedFiles({ files: { f1: photo } }, [{}, { file: 'f9' }])).toBeUndefined()
    expect(carriedFiles({}, [{ file: 'f1' }])).toBeUndefined()
  })
})

describe('carriedFiles: a copy travels with the picture that a shape wears', () => {
  const fern = entry('fern.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x46, 0x65])))
  const bark = entry('bark.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x42, 0x61])))
  const deed = entry('deed.pdf', factsOf(new TextEncoder().encode('%PDF-1.4 deed')))
  const garden = { files: { f12: fern, f15: bark, f18: deed } }
  const wearing = (picture: string) => ({ style: { ...DEFAULT_NODE_STYLE, picture, pictureTile: 25 } })

  it('carries the entry of the picture that the style of a shape names, under the id it has there', () => {
    expect(carriedFiles(garden, [wearing('f12')])).toEqual({ f12: fern })
  })

  it('carries both entries of a picture shape that shows one file and wears another', () => {
    expect(carriedFiles(garden, [{ ...wearing('f12'), file: 'f15' }])).toEqual({ f12: fern, f15: bark })
  })

  it('carries one entry for 28 shapes that wear one picture', () => {
    const carried = carriedFiles(garden, Array.from({ length: 28 }, () => wearing('f15')))
    expect(Object.keys(carried!)).toEqual(['f15'])
    expect(carried!.f15).toBe(bark)
  })

  it('carries nothing for a word that names no entry, a name that every object has, or a file that is no picture', () => {
    expect(carriedFiles(garden, [wearing('f99'), wearing('toString'), wearing('f18')])).toBeUndefined()
    expect(carriedFiles({}, [wearing('f12')])).toBeUndefined()
  })
})

describe('arrivingFile: where a copy lands, a file is found by its hash', () => {
  it('answers the id the same bytes have in the document the copy lands in', () => {
    expect(arrivingFile('f1', { f1: photo }, { f4: spec, f7: photo })).toBe('f7')
  })

  it('never answers the id as it came for a table that holds another file under it', () => {
    expect(arrivingFile('f1', { f1: photo }, { f1: spec })).toBeUndefined()
  })

  it('answers nothing where the copy carries no such entry, or the shape names none', () => {
    expect(arrivingFile('f1', undefined, { f1: photo })).toBeUndefined()
    expect(arrivingFile('f2', { f1: photo }, { f1: photo })).toBeUndefined()
    expect(arrivingFile(undefined, { f1: photo }, { f1: photo })).toBeUndefined()
  })
})

describe('a table that came with an entry of more bytes inside than a drawing lays inside itself', () => {
  const LARGE = new Uint8Array(FILE_LIMITS.inside + 1).fill(0x5a)
  /** The table as the reader keeps it, where the entry's file said this hash of its bytes, or none. */
  const cameWith = (hash?: string) => readFiles({ f1: { name: 'large.bin', bytes: LARGE.length, hash, data: dataUrl('application/octet-stream', LARGE) } }, () => undefined)

  it('lays a copy\'s file as an entry of its own where that entry\'s file said the file\'s hash of other bytes, and the copy\'s shape names the new entry', () => {
    const landing = cameWith(photo.hash)
    const landed = withCarried(landing, { f5: photo })
    expect(landed).toEqual({ ...landing, f2: photo })
    expect(arrivingFile('f5', { f5: photo }, landed)).toBe('f2')
  })

  it('finds that entry for a copy of the shape that names it: it is not laid a second time, and the copy\'s shape names it', () => {
    const landing = cameWith()
    const carried = carriedFiles({ files: landing }, [{ file: 'f1' }])
    expect(withCarried(landing, carried)).toBe(landing)
    expect(arrivingFile('f1', carried, landing)).toBe('f1')
  })
})

describe('withCarried: the table a copy lands in takes the entries it carries', () => {
  it('makes an entry under a new id for bytes the table has not', () => {
    expect(withCarried({ f1: spec }, { f5: photo })).toEqual({ f1: spec, f2: photo })
    expect(withCarried(undefined, { f5: photo })).toEqual({ f1: photo })
  })

  it('leaves out a file that a full table cannot take, and takes the one that still fits', () => {
    const full = tableOf(FILE_LIMITS.entries)
    expect(withCarried(full, { f5: photo })).toBe(full)
    expect(Object.keys(withCarried(tableOf(FILE_LIMITS.entries - 1), { f5: photo, f6: spec }) ?? {})).toHaveLength(FILE_LIMITS.entries)
  })

  it('leaves out a file whose bytes inside would take the drawing past all that it keeps inside itself, and takes what still fits', () => {
    const inside = (megabytes: number, at: number) =>
      entry(`part-${at}.bin`, { type: 'application/octet-stream', bytes: megabytes * 1024 * 1024, hash: at.toString(16).padStart(64, '0') }, { data: 'data:application/octet-stream;base64,' })
    expect(withCarried({ f1: inside(12, 1) }, { f5: inside(6, 2), f6: inside(4, 3) })).toEqual({ f1: inside(12, 1), f2: inside(4, 3) })
    expect(landCarried({ f1: inside(12, 1) }, { f5: inside(6, 2), f6: inside(4, 3), f7: inside(12, 1) })).toEqual({ files: { f1: inside(12, 1), f2: inside(4, 3) }, tableFull: 0, insideFull: 1 })
  })

  it('counts apart what a full table left out and what the bytes kept inside left out', () => {
    const large = entry('large.bin', { type: 'application/octet-stream', bytes: 17 * 1024 * 1024, hash: 'ab'.repeat(32) }, { data: 'data:application/octet-stream;base64,' })
    const landed = landCarried(tableOf(FILE_LIMITS.entries - 1), { f5: large, f6: photo, f7: spec })
    expect({ entries: Object.keys(landed.files ?? {}).length, tableFull: landed.tableFull, insideFull: landed.insideFull }).toEqual({ entries: FILE_LIMITS.entries, tableFull: 1, insideFull: 1 })
  })

  it('answers the same table, untouched, where it holds the bytes already or nothing is carried', () => {
    const landing = { f3: photo }
    expect(withCarried(landing, { f1: photo })).toBe(landing)
    expect(withCarried(landing, undefined)).toBe(landing)
    expect(withCarried(undefined, undefined)).toBeUndefined()
  })
})

describe('landedIds: the ids that the files of a copy have where it landed', () => {
  const fern = entry('fern.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x46])))

  it('answers the file of a shape and the picture of a style by their bytes, and only what the place may show', () => {
    const ids = landedIds({ f1: fern, f2: spec }, { f4: spec, f7: fern })
    expect(ids.file({ kind: 'image', file: 'f1' })).toBe('f7')
    expect(ids.file({ kind: 'image', file: 'f2' })).toBe('f4')
    expect(ids.file({ kind: 'art', file: 'f1' })).toBeUndefined()
    expect(ids.file({ kind: 'box', file: 'f1' })).toBeUndefined()
    expect(ids.picture('f1')).toBe('f7')
    expect(ids.picture('f2')).toBeUndefined()
  })

  it('answers nothing for what the copy does not carry or the table did not take', () => {
    expect(landedIds({ f1: fern }, undefined).picture('f1')).toBeUndefined()
    expect(landedIds(undefined, { f1: fern }).picture('f1')).toBeUndefined()
    expect(landedIds({ f1: fern }, { f1: fern }).file({ kind: 'image' })).toBeUndefined()
  })

  it('searches the table once for a file, however many shapes name it', () => {
    let searched = 0
    const landing = { f7: fern }
    const counted = new Proxy(landing, { ownKeys: (table) => ((searched += 1), Reflect.ownKeys(table)) })
    const ids = landedIds({ f1: fern }, counted)
    for (let shape = 0; shape < 500; shape++) expect(ids.picture('f1')).toBe('f7')
    expect(searched).toBe(1)
  })
})
