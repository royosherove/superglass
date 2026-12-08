import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { binaryStl, cube, mtlText, objText } from './testing/figures'
import { readModelsHere } from './testing/readHere'

let model: typeof import('./index')

beforeEach(async () => {
  vi.resetModules()
  model = await import('./index')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a model file through the one door of the folder', () => {
  it('in a realm with no worker nothing is read and nothing is painted', async () => {
    expect(await model.readModelFile(binaryStl(cube()))).toEqual({ ok: false, why: 'no-worker' })
    expect(await model.pictureOfStored(new Uint8Array(32 + 18))).toBeNull()
  })

  it('a test that asks for it has the file read in its own realm: the form, what the page draws of it, and its picture', async () => {
    const back = readModelsHere()
    try {
      const read = await model.readModelFile(binaryStl(cube(25)))
      expect(read).toMatchObject({ ok: true, triangles: 12, had: 12, box: [1, 1, 1], plain: true })
      if (!read.ok) return
      expect(model.trianglesOfStored(read.stored.byteLength)).toBe(12)
      expect(model.bodyOfStored(read.stored)).toMatchObject({ triangles: 12, width: 1, height: 1, depth: 1 })
      expect(await model.pictureOfStored(read.stored)).toMatchObject({ width: 256, height: 256, seen: 'front' })
    } finally {
      back()
    }
    expect(typeof Worker).toBe('undefined')
  })

  it('an OBJ read with the files of its drop beside it: one model in the colours of its materials, and which file it took and which it missed', async () => {
    const back = readModelsHere()
    try {
      const file = new Blob([`mtllib gone.mtl\nmtllib cube.mtl\nusemtl red\n${objText(cube(25))}`])
      const read = await model.readModelFile(file, { beside: [{ name: 'cube.mtl', file: new Blob([mtlText({ red: [1, 0, 0] })]) }] })
      expect(read).toMatchObject({ ok: true, triangles: 12, box: [1, 1, 1], plain: false, took: [0], missed: ['gone.mtl'] })
      if (!read.ok) return
      expect(Array.from(model.bodyOfStored(read.stored)?.colours.subarray(0, 3) ?? [])).toEqual([255, 0, 0])
    } finally {
      back()
    }
  })

  it('a refusal says why', async () => {
    const back = readModelsHere()
    try {
      expect(await model.readModelFile(new Blob(['solid of text']))).toEqual({ ok: false, why: 'not-binary-stl' })
    } finally {
      back()
    }
  })

  it('the switch for tests refuses a realm that has a Worker of its own', () => {
    vi.stubGlobal('Worker', class {})
    expect(() => readModelsHere()).toThrow('never read beside one')
  })
})
