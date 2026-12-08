import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../../files/base64'
import { entry } from '../../files/table'
import type { FileTable } from '../../files/table'
import { createNode } from '../../model/defaults'
import type { ID, NodeItem } from '../../model/types'
import type { ModelFile } from '../../solid/body'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { arrivalOver, holdModelsOf, modelArrives, modelShown, stageSum } from './modelsHeld'
import { plateSays } from './stageModels'

/**
 * The models of the open drawing, with the form's reader, the painter and the workspace's store stood in: what
 * is asked, of whom and when; what is held and what is let go. The bytes here are no real form: the stand-in
 * reader answers by their first byte.
 */

const read = vi.hoisted(() => ({ body: vi.fn(), picture: vi.fn(), store: vi.fn(), told: vi.fn() }))

vi.mock('../../solid/model', async (original) => ({ ...(await original<typeof import('../../solid/model')>()), bodyOfStored: read.body, pictureOfStored: read.picture }))
vi.mock('../../remote/files', () => ({ bytesOfLength: read.store }))
vi.mock('./stageModels', async (original) => ({ ...(await original<typeof import('./stageModels')>()), showModels: read.told }))

/** A full model: as many triangles as a drawing keeps of one. */
const FULL = 32 + 18 * 100_000
const SMALL = 32 + 18 * 12

const bodyOf = (triangles: number): ModelBody => ({
  positions: new Float32Array(0),
  normals: new Float32Array(0),
  colours: new Uint8Array(0),
  unpainted: [],
  width: 1,
  height: 1,
  depth: 1,
  triangles,
  had: triangles,
  plain: true,
})

const PICTURE: ModelPicture = { width: 1, height: 1, rgba: new Uint8ClampedArray(4), seen: 'front' }

/** An entry of a model in the workspace's store (no bytes inside), told from others by one letter of its hash. */
function inStore(letter: string, bytes = SMALL): ModelFile {
  return entry(`${letter}.stl.solid`, { type: 'application/octet-stream', bytes, hash: letter.repeat(64) }, { solid: { triangles: 12, box: [1, 1, 1], plain: true } }) as ModelFile
}

/** A table of `count` models in the workspace's store, `f1`, `f2`, …, each of another hash. */
function manyInStore(count: number): Record<string, ModelFile> {
  const numbered = (n: number): ModelFile => ({ ...inStore('0'), hash: n.toString(16).padStart(64, '0') })
  return Object.fromEntries(Array.from({ length: count }, (_, n) => [`f${n + 1}`, numbered(n + 1)]))
}

/** The same entry with its bytes inside the drawing. */
function inside(model: ModelFile): ModelFile {
  return { ...model, data: dataUrl(model.type, new Uint8Array(model.bytes)) }
}

/** A drawing of shapes `n1`, `n2`, … that each stand by the model of the file they name. */
function drawing(files: FileTable, named: readonly string[]): { nodes: Record<ID, NodeItem>; files: FileTable } {
  const nodes: Record<ID, NodeItem> = {}
  named.forEach((file, index) => {
    const id = `n${index + 1}`
    nodes[id] = { ...createNode({ id, layerId: 'l', kind: 'art' }), file }
  })
  return { nodes, files }
}

/** Lets what was asked of the store, and of the painter, come back: the next turn of the thread. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Longer than the views wait to be told of what came after an open. */
const aFrameLater = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50))

beforeEach(async () => {
  // Every case begins in a turn of its own, with nothing held and nothing told.
  await settled()
  holdModelsOf({ nodes: {}, files: undefined }, false)
  read.body.mockReset().mockImplementation((bytes: Uint8Array) => bodyOf((bytes.length - 32) / 18))
  read.picture.mockReset().mockResolvedValue(null)
  read.store.mockReset().mockResolvedValue(null)
  read.told.mockReset()
})

describe('the four states of a model on the stage', () => {
  it('reads a model whose bytes are inside the drawing at once, and gains its flat picture when the worker has painted it', async () => {
    const model = inside(inStore('a'))
    read.picture.mockResolvedValue(PICTURE)
    holdModelsOf(drawing({ f1: model }, ['f1']), false)
    expect(modelShown('n1', model)).toMatchObject({ state: 'here', hash: model.hash, picture: null })
    await settled()
    expect(modelShown('n1', model)).toMatchObject({ state: 'here', picture: PICTURE })
    expect(read.store).not.toHaveBeenCalled()
  })

  it('is on its way while the store is asked, with the entry\'s length held against the answer, and here once it has come', async () => {
    const model = inStore('a')
    read.store.mockResolvedValue(new Uint8Array(SMALL))
    holdModelsOf(drawing({ f1: model }, ['f1']), true)
    expect(modelShown('n1', model)).toEqual({ state: 'asked' })
    expect(read.store).toHaveBeenCalledWith(model.hash, SMALL)
    await settled()
    expect(modelShown('n1', model)).toMatchObject({ state: 'here', body: bodyOf(12) })
  })

  it('LATE ARRIVAL, WITH NO SERVER: a model whose bytes come back into its entry a moment after the page has started is not here first, and stands once they are', () => {
    const model = inStore('a')
    holdModelsOf(drawing({ f1: model }, ['f1']), false)
    expect(modelShown('n1', model)).toEqual({ state: 'not-here' })
    expect(plateSays(modelShown('n1', model))).toBe('Model not here')
    const back = inside(model)
    holdModelsOf(drawing({ f1: back }, ['f1']), false)
    expect(modelShown('n1', back)).toMatchObject({ state: 'here' })
    expect(read.store).not.toHaveBeenCalled()
  })

  it('LATE ARRIVAL, WITH THE SERVER: a model is not here while the tab is not connected, and is asked of the store when the connection comes', async () => {
    const model = inStore('a')
    const doc = drawing({ f1: model }, ['f1'])
    read.store.mockResolvedValue(new Uint8Array(SMALL))
    holdModelsOf(doc, false)
    expect(modelShown('n1', model)).toEqual({ state: 'not-here' })
    expect(read.store).not.toHaveBeenCalled()
    holdModelsOf(doc, true)
    await settled()
    expect(modelShown('n1', model)).toMatchObject({ state: 'here' })
  })

  it('asks a store that does not have the file once a connection, however often the drawing changes, and again when the connection comes anew', async () => {
    const model = inStore('a')
    const doc = drawing({ f1: model }, ['f1'])
    holdModelsOf(doc, true)
    await settled()
    expect(modelShown('n1', model)).toEqual({ state: 'not-here' })
    holdModelsOf({ ...doc, nodes: { ...doc.nodes } }, true)
    holdModelsOf({ ...doc, nodes: { ...doc.nodes } }, true)
    expect(read.store).toHaveBeenCalledTimes(1)
    holdModelsOf(doc, false)
    holdModelsOf(doc, true)
    expect(read.store).toHaveBeenCalledTimes(2)
  })

  it('cannot be drawn, for good, where the form fails its own test', () => {
    const model = inside(inStore('a'))
    read.body.mockReturnValue(null)
    const doc = drawing({ f1: model }, ['f1'])
    holdModelsOf(doc, false)
    holdModelsOf(doc, true)
    expect(modelShown('n1', model)).toEqual({ state: 'cannot' })
    expect(plateSays(modelShown('n1', model))).toBe('This model cannot be drawn')
    expect(read.body).toHaveBeenCalledTimes(1)
  })

  it('cannot be drawn where the store holds a file of another length than the entry says: nothing of it is read', async () => {
    const model = inStore('a')
    read.store.mockResolvedValue('other')
    holdModelsOf(drawing({ f1: model }, ['f1']), true)
    await settled()
    expect(modelShown('n1', model)).toEqual({ state: 'cannot' })
    expect(read.body).not.toHaveBeenCalled()
  })

  it('cannot be drawn where the entry\'s length is no form\'s, and where the form holds more triangles than that length counted for: neither is asked for or kept', () => {
    const odd = inStore('a', 31)
    holdModelsOf(drawing({ f1: odd }, ['f1']), true)
    expect(modelShown('n1', odd)).toEqual({ state: 'cannot' })
    expect(read.store).not.toHaveBeenCalled()
    const more = inside(inStore('b'))
    read.body.mockReturnValue(bodyOf(13))
    holdModelsOf(drawing({ f1: more }, ['f1']), false)
    expect(modelShown('n1', more)).toEqual({ state: 'cannot' })
  })

  it('takes the form a drop has just made from the drop itself, and does not ask the store for it', () => {
    const model = inStore('a')
    modelArrives(model.hash, new Uint8Array(SMALL))
    holdModelsOf(drawing({ f1: model }, ['f1']), true)
    expect(modelShown('n1', model)).toMatchObject({ state: 'here' })
    expect(read.store).not.toHaveBeenCalled()
  })
})

describe('the stage\'s sum of triangles', () => {
  it('draws ten shapes of one full model and shows the plate of the eleventh, which says why', () => {
    const model = inside(inStore('a', FULL))
    const doc = drawing({ f1: model }, Array.from({ length: 11 }, () => 'f1'))
    expect([...stageSum(doc.nodes, doc.files).past]).toEqual(['n11'])
    holdModelsOf(doc, false)
    for (let n = 1; n <= 10; n++) expect(modelShown(`n${n}`, model).state).toBe('here')
    expect(modelShown('n11', model)).toEqual({ state: 'too-many' })
    expect(plateSays(modelShown('n11', model))).toBe('Too many 3D models: this one is not drawn')
    expect(read.body).toHaveBeenCalledTimes(1)
  })

  it('neither asks for nor reads a model that only a shape past the bound names', () => {
    const full = inside(inStore('a', FULL))
    const other = inStore('b')
    const doc = drawing({ f1: full, f2: other }, [...Array.from({ length: 10 }, () => 'f1'), 'f2'])
    holdModelsOf(doc, true)
    expect(modelShown('n11', other)).toEqual({ state: 'too-many' })
    expect(read.store).not.toHaveBeenCalled()
    expect(read.body).toHaveBeenCalledTimes(1)
  })

  it('counts a model by its file\'s length alone, never by what its entry says of its triangles', () => {
    const lying = { ...inside(inStore('a', FULL)), solid: { triangles: 1, box: [1, 1, 1] as [number, number, number] } }
    const doc = drawing({ f1: lying }, Array.from({ length: 11 }, () => 'f1'))
    expect(stageSum(doc.nodes, doc.files).past.size).toBe(1)
  })

  it('lets go of a model that no shape of the open drawing draws any more, and reads it anew when one does again', async () => {
    const model = inside(inStore('a'))
    const doc = drawing({ f1: model }, ['f1'])
    holdModelsOf(doc, false)
    expect(modelShown('n1', model).state).toBe('here')
    holdModelsOf({ nodes: {}, files: doc.files }, false)
    expect(modelShown('n1', model)).toEqual({ state: 'asked' })
    // A form is read one a turn: the second reading is the next turn's.
    await settled()
    holdModelsOf(doc, false)
    expect(modelShown('n1', model).state).toBe('here')
    expect(read.body).toHaveBeenCalledTimes(2)
  })
})

describe('what an open costs the page\'s thread', () => {
  it('tells the shapes\' views once, however many models the drawing names', () => {
    const files = manyInStore(2000)
    holdModelsOf(drawing(files, Object.keys(files)), false)
    expect(read.told).toHaveBeenCalledTimes(1)
  })

  it('tells them once more, a frame later, of everything the store answered: not once an answer', async () => {
    const files = manyInStore(2000)
    holdModelsOf(drawing(files, Object.keys(files)), true)
    expect(read.told).toHaveBeenCalledTimes(1)
    await aFrameLater()
    expect(read.store).toHaveBeenCalledTimes(2000)
    expect(read.told).toHaveBeenCalledTimes(2)
    expect(modelShown('n2000', files.f2000)).toEqual({ state: 'not-here' })
  })

  it('reads one form a turn where a drawing opens with several inside it', async () => {
    const files = Object.fromEntries(Object.entries(manyInStore(8)).map(([id, model]) => [id, inside(model)]))
    holdModelsOf(drawing(files, Object.keys(files)), false)
    const readByTurn = [read.body.mock.calls.length]
    for (let turn = 1; turn <= 8; turn++) {
      await settled()
      readByTurn.push(read.body.mock.calls.length)
    }
    expect(readByTurn).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8])
    for (let n = 1; n <= 8; n++) expect(modelShown(`n${n}`, files[`f${n}`]).state).toBe('here')
  })

  it('asks the store for six models at a time, in the drawing\'s order: the rest wait for an answer', async () => {
    const files = manyInStore(20)
    const answers: Array<(bytes: null) => void> = []
    read.store.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    holdModelsOf(drawing(files, Object.keys(files)), true)
    expect(read.store.mock.calls.map(([hash]) => hash)).toEqual(Object.values(files).slice(0, 6).map((model) => model.hash))
    answers[0](null)
    await settled()
    expect(read.store).toHaveBeenCalledTimes(7)
    /** Every ask that is out is answered, and what each answer starts in its turn. */
    const answerAll = async (): Promise<void> => {
      for (let answered = 0; answered < answers.length; ) {
        for (; answered < answers.length; answered++) answers[answered](null)
        await settled()
      }
    }
    await answerAll()
    expect(read.store).toHaveBeenCalledTimes(20)
    // A model that was let go while it waited is not asked for at all.
    read.store.mockClear()
    const more = manyInStore(8)
    holdModelsOf(drawing(more, Object.keys(more)), false)
    holdModelsOf(drawing(more, Object.keys(more)), true)
    holdModelsOf({ nodes: {}, files: more }, true)
    await answerAll()
    expect(read.store).toHaveBeenCalledTimes(6)
  })

  it('asks the painter for the flat pictures of 64 models of a drawing at the most: a model past that stands without one', async () => {
    const files = Object.fromEntries(Object.entries(manyInStore(70)).map(([id, model]) => [id, inside(model)]))
    read.picture.mockResolvedValue(PICTURE)
    holdModelsOf(drawing(files, Object.keys(files)), false)
    for (let turn = 1; turn <= 70; turn++) await settled()
    expect(read.body).toHaveBeenCalledTimes(70)
    expect(read.picture).toHaveBeenCalledTimes(64)
    expect(modelShown('n64', files.f64)).toMatchObject({ state: 'here', picture: PICTURE })
    expect(modelShown('n65', files.f65)).toMatchObject({ state: 'here', picture: null })
  })

  it('asks for no more pictures in a drawing where three came back with none, and the models stand all the same', async () => {
    const files = Object.fromEntries(Object.entries(manyInStore(6)).map(([id, model]) => [id, inside(model)]))
    holdModelsOf(drawing(files, Object.keys(files)), false)
    for (let turn = 1; turn <= 6; turn++) await settled()
    expect(read.picture).toHaveBeenCalledTimes(3)
    for (let n = 1; n <= 6; n++) expect(modelShown(`n${n}`, files[`f${n}`]).state).toBe('here')
    // Another drawing is asked anew.
    holdModelsOf({ nodes: {}, files: undefined }, false)
    await settled()
    holdModelsOf(drawing({ f1: files.f1 }, ['f1']), false)
    expect(read.picture).toHaveBeenCalledTimes(4)
  })

  it('counts the pictures that came back with none anew once a picture has come: two heavy models do not cost the others theirs', async () => {
    const files = Object.fromEntries(Object.entries(manyInStore(6)).map(([id, model]) => [id, inside(model)]))
    read.picture.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(PICTURE)
    holdModelsOf(drawing(files, Object.keys(files)), false)
    for (let turn = 1; turn <= 6; turn++) await settled()
    // Two with none, a picture, then three with none: all six were asked for.
    expect(read.picture).toHaveBeenCalledTimes(6)
    expect(modelShown('n3', files.f3)).toMatchObject({ state: 'here', picture: PICTURE })
  })

  it('hands the painter bytes that own their buffer, never a view of a larger one: a message to the worker copies the whole buffer', async () => {
    const model = inStore('a')
    read.store.mockResolvedValue(new Uint8Array(new ArrayBuffer(4096), 100, SMALL))
    holdModelsOf(drawing({ f1: model }, ['f1']), true)
    await settled()
    const [handed] = read.picture.mock.calls[0] as [Uint8Array]
    expect([handed.byteLength, handed.buffer.byteLength]).toEqual([SMALL, SMALL])
  })

  it('lets go of the form a drop made where its shape was not placed: the store is asked like for any other', () => {
    const model = inStore('a')
    modelArrives(model.hash, new Uint8Array(SMALL))
    arrivalOver(model.hash)
    holdModelsOf(drawing({ f1: model }, ['f1']), true)
    expect(read.store).toHaveBeenCalledTimes(1)
    expect(read.body).not.toHaveBeenCalled()
  })

  it('does not read a form that waits its turn once no shape draws its model any more', async () => {
    const files = Object.fromEntries(Object.entries(manyInStore(3)).map(([id, model]) => [id, inside(model)]))
    holdModelsOf(drawing(files, Object.keys(files)), false)
    holdModelsOf({ nodes: {}, files }, false)
    for (let turn = 1; turn <= 3; turn++) await settled()
    expect(read.body).toHaveBeenCalledTimes(1)
  })
})
