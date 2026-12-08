// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { uploadedWithNoShape } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import { entryOf } from '../../files/table'
import { namedTableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import { useRemote } from '../../remote/status'
import { bodyModel } from '../../solid/body'
import type { ModelRead } from '../../solid/model'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { addModelShape } from './modelDrop'

/**
 * The road of a dropped 3D model, with the reader stood in: what is said, what goes to the store, what is laid
 * in the drawing and what a refusal makes of the file. The reader itself has its own cases (src/solid/model).
 */

const reader = vi.hoisted(() => ({ read: vi.fn(), arrives: vi.fn(), over: vi.fn() }))

vi.mock('../../solid/model', async (original) => ({ ...(await original<typeof import('../../solid/model')>()), readModelFile: reader.read }))
vi.mock('../nodes/modelsHeld', () => ({ modelArrives: reader.arrives, arrivalOver: reader.over }))

/** A form as the reader hands it back: twelve triangles of a tower twice as tall as wide. The bytes are stand-ins. */
const FORM = new Uint8Array(32 + 18 * 12).fill(7)
const taken = (more: Partial<Extract<ModelRead, { ok: true }>> = {}): ModelRead => ({ ok: true, stored: FORM, triangles: 12, had: 12, box: [0.5, 0.25, 1], plain: true, ...more })

const HASH = 'ab'.repeat(32)
const stl = (bytes = 684): File => new File([new Uint8Array(bytes)], 'part.stl')
const doc = () => useDoc.getState().doc
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const lockLayer = (): void => useDoc.getState().updateLayer(doc().layers[0].id, { locked: true })

/** The Superglass server as the page meets it: every upload is kept, and answered as a stored file. `meanwhile`: what happens while an upload is on its way. */
function server(meanwhile: () => void = () => {}): Array<{ address: string; body: Blob }> {
  const sent: Array<{ address: string; body: Blob }> = []
  vi.stubGlobal('fetch', (address: string, init: RequestInit) => {
    sent.push({ address, body: init.body as Blob })
    meanwhile()
    return Promise.resolve(new Response(JSON.stringify({ hash: HASH, bytes: FORM.length, type: 'application/octet-stream', name: 'part.stl.solid', known: false }), { status: 201 }))
  })
  useRemote.setState({ connected: true })
  return sent
}

beforeEach(() => {
  useDoc.getState().newDocument('Shop')
  useUI.setState({ activeLayerId: doc().layers[0].id, toasts: [] })
  reader.read.mockReset()
  reader.arrives.mockReset()
  reader.over.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
})

describe('a dropped 3D model that is read', () => {
  it('says at once that it is being read, and takes that sentence away when it has been', async () => {
    let answer: (read: ModelRead) => void = () => {}
    reader.read.mockReturnValue(new Promise<ModelRead>((resolve) => (answer = resolve)))
    const adding = addModelShape(stl(), undefined)
    expect(said()).toEqual(['Reading “part.stl”…'])
    answer(taken())
    await adding
    expect(said()).toEqual([])
  })

  it('becomes one artwork shape that stands by the form, named after its file, on its model\'s base, selected, in one undo step', async () => {
    reader.read.mockResolvedValue(taken())
    const steps = useDoc.getState().past.length
    const { id, said: more } = await addModelShape(stl(), () => ({ x: 40, z: 60 }))
    const node = doc().nodes[id ?? '']
    expect(node).toMatchObject({ kind: 'art', label: 'Part', size: { width: 80, depth: 160, height: 160 } })
    const kept = bodyModel(node, doc().files)
    expect(kept).toMatchObject({ name: 'part.stl.solid', bytes: FORM.length, solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } })
    expect(more).toBeUndefined()
    expect(useUI.getState().selection.nodeIds).toEqual([id])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })

  it('keeps the form inside the drawing where no server is, and hands it to the stage, which reads it by the road of a stored one', async () => {
    reader.read.mockResolvedValue(taken())
    const { id } = await addModelShape(stl(), undefined)
    const kept = entryOf(doc(), doc().nodes[id ?? ''].file)
    expect(kept?.data).toMatch(/^data:application\/octet-stream;base64,/)
    expect(reader.arrives).toHaveBeenCalledWith(kept?.hash, FORM)
    // And lets the stage's hold go of it once the shape is placed, or was not: no form stays behind.
    expect(reader.over).toHaveBeenCalledWith(kept?.hash)
  })

  it('uploads the form, never the file as it came, where the Superglass server is', async () => {
    reader.read.mockResolvedValue(taken())
    const sent = server()
    const { id } = await addModelShape(stl(5_000_084), undefined)
    expect(sent).toHaveLength(1)
    expect(sent[0].address).toBe('/api/files?name=part.stl.solid')
    expect(sent[0].body.size).toBe(FORM.length)
    const kept = entryOf(doc(), doc().nodes[id ?? ''].file)
    expect(kept).toMatchObject({ hash: HASH, solid: { triangles: 12 } })
    expect(kept?.data).toBeUndefined()
  })

  it('is not sent where the active layer is locked and the Superglass server is there: the layer says why, and the drawing is as it was', async () => {
    reader.read.mockResolvedValue(taken())
    const sent = server()
    lockLayer()
    const before = doc()
    expect(await addModelShape(stl(), undefined)).toEqual({ id: null, took: [] })
    expect(sent).toEqual([])
    expect(said()).toEqual([expect.stringContaining('is locked')])
    expect(doc()).toBe(before)
  })

  it('says after the layer that it was uploaded and has no shape, where the layer is locked while its form is on its way', async () => {
    reader.read.mockResolvedValue(taken())
    const sent = server(lockLayer)
    expect((await addModelShape(stl(), undefined)).id).toBeNull()
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([expect.stringContaining('is locked'), uploadedWithNoShape('part.stl', false, 'form')])
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })

  it('at a table that takes no file more is named by the file that was dropped, not by the name under which its small form is stored', async () => {
    reader.read.mockResolvedValue(taken())
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    expect((await addModelShape(stl(), undefined)).id).toBeNull()
    expect(said()).toEqual([fileWords.tableFullNamed('part.stl')])
  })

  it('hands the other files of its drop to the reader, each under its name, and says which of them the model read as parts of itself', async () => {
    const [materials, notes, part] = [new File(['newmtl red'], 'part.mtl'), new File(['words'], 'notes.pdf'), stl()]
    reader.read.mockResolvedValue(taken({ took: [1] }))
    // The drop's files as they were given, the model among them: it is left out as the list for the reader is made.
    expect((await addModelShape(part, undefined, [materials, part, notes])).took).toEqual([notes])
    expect(reader.read).toHaveBeenCalledWith(part, { beside: [{ name: 'part.mtl', file: materials }, { name: 'notes.pdf', file: notes }] })
  })

  it('says which files it was read with, and of a model in one colour which file its colours are in', async () => {
    const [materials, part] = [new File(['newmtl red'], 'part.mtl'), stl()]
    reader.read.mockResolvedValue(taken({ plain: false, took: [0] }))
    expect((await addModelShape(part, undefined, [part, materials])).said).toBe('It was read with “part.mtl”, which is a part of it and no shape of its own.')
    reader.read.mockResolvedValue(taken({ missed: ['<img src=x onerror=alert(1)>', 'second.mtl'] }))
    expect((await addModelShape(part, undefined)).said).toBe('It is drawn in one colour: drop “<img src=x onerror=alert(1)>” with it for its colours.')
  })

  it('says nothing of a file that was missed where the model has its colours, and every sentence where each is true', async () => {
    const [materials, part] = [new File(['newmtl red'], 'renamed.mtl'), stl()]
    reader.read.mockResolvedValue(taken({ plain: false, took: [0], missed: ['part.mtl'] }))
    expect((await addModelShape(part, undefined, [materials, part])).said).toBe('It was read with “renamed.mtl”, which is a part of it and no shape of its own.')
    reader.read.mockResolvedValue(taken({ had: 225_154, triangles: 98_400, took: [0], missed: ['part.mtl'] }))
    expect((await addModelShape(part, undefined, [materials, part])).said).toBe(
      'It has 225,154 triangles: Superglass draws it with 98,400. It was read with “renamed.mtl”, which is a part of it and no shape of its own. It is drawn in one colour: drop “part.mtl” with it for its colours.',
    )
  })

  it('a model that came alone, or that read none of them, took nothing', async () => {
    reader.read.mockResolvedValue(taken())
    expect((await addModelShape(stl(), undefined)).took).toEqual([])
    expect((await addModelShape(stl(), undefined, [new File(['words'], 'notes.pdf')])).took).toEqual([])
  })

  it('gives both counts where the model is drawn coarser than its file', async () => {
    reader.read.mockResolvedValue(taken({ triangles: 98_400, had: 225_154 }))
    expect((await addModelShape(stl(), undefined)).said).toBe('It has 225,154 triangles: Superglass draws it with 98,400.')
  })
})

describe('a dropped 3D model that is not read', () => {
  it('took none of the files of its drop, whatever was read of them: each stays a file of its own', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'empty', took: [0] })
    expect((await addModelShape(stl(), undefined, [new File(['newmtl red'], 'part.mtl')])).took).toEqual([])
  })

  it('is kept as a file, with the model\'s own reason, where the store can hold the file', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'not-binary-stl' })
    const { id, said: more } = await addModelShape(stl(), undefined)
    expect(doc().nodes[id ?? '']).toMatchObject({ kind: 'image', label: 'Part' })
    expect(entryOf(doc(), doc().nodes[id ?? ''].file)).toMatchObject({ name: 'part.stl', bytes: 684 })
    expect(more).toBe('It could not be read as a 3D model (it looked like an STL file and is not one): it is kept as a file.')
    expect(said()).toEqual([])
  })

  it.each([
    ['cut-short', undefined, 'It could not be read as a 3D model (it ends in the middle of a triangle)'],
    ['too-slow', undefined, 'Reading it took longer than 10 seconds and was stopped'],
    ['too-many', 3_100_000, 'It has 3,100,000 triangles. Superglass reads models up to 2,000,000'],
  ] as const)('adds nothing and says the model\'s own reason (%s), never the store\'s sentence, where no server is and the file is over what a drawing keeps inside', async (why, had, reason) => {
    reader.read.mockResolvedValue({ ok: false, why, had })
    const { id } = await addModelShape(stl(2 * 1024 * 1024 + 1), undefined)
    expect(id).toBeNull()
    expect(said()).toEqual([`“part.stl” was not added as a 3D model. ${reason}: nothing was added.`])
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })

  it.each([
    ['notes.obj', 'It could not be read as a 3D model (it looked like an OBJ file and is not one that Superglass can read): it is kept as a file.'],
    ['notes.amf', 'It could not be read as a 3D model (it looked like an AMF file and is not one that Superglass can read): it is kept as a file.'],
    ['notes.stl', 'It could not be read as a 3D model (it ends in the middle of a triangle): it is kept as a file.'],
  ])('a file that no reader took says what is true of a file of its name: %s', async (name, sentence) => {
    reader.read.mockResolvedValue({ ok: false, why: 'cut-short' })
    expect((await addModelShape(new File(['the notes of a meeting'], name), undefined)).said).toBe(sentence)
  })

  it('and where nothing is added, a file named as an OBJ reads the same true sentence', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'not-binary-stl' })
    await addModelShape(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'notes.obj'), undefined)
    expect(said()).toEqual(['“notes.obj” was not added as a 3D model. It could not be read as a 3D model (it looked like an OBJ file and is not one that Superglass can read): nothing was added.'])
  })

  it('is kept as a file whose sentence names the file that its shapes are in, where that file did not come with it', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'elsewhere', missed: ['part.bin'] })
    expect((await addModelShape(stl(), undefined)).said).toBe('It keeps its shapes in “part.bin”, which was not dropped with it: it is kept as a file. Drop the two together.')
  })

  it('names the file that its shapes are in where nothing is added either', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'elsewhere', missed: ['part.bin'] })
    expect((await addModelShape(stl(2 * 1024 * 1024 + 1), undefined)).id).toBeNull()
    expect(said()).toEqual(['“part.stl” was not added as a 3D model. It keeps its shapes in “part.bin”, which was not dropped with it: nothing was added. Drop the two together.'])
  })

  it('says of a name that two of the dropped files have that they have it: of a model that is kept as a file, and of one that stands in one colour', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'named-twice', twice: ['scene.bin'] })
    expect((await addModelShape(stl(), undefined)).said).toBe('It keeps its shapes in “scene.bin”, and two of the dropped files have that name, capitals aside: it is kept as a file. Drop it again with the right one alone.')
    reader.read.mockResolvedValue(taken({ twice: ['part.mtl'], missed: ['other.mtl'] }))
    expect((await addModelShape(stl(), undefined)).said).toBe('It is drawn in one colour: two of the dropped files are named “part.mtl”, capitals aside. Drop it again with the right one alone for its colours.')
  })

  it('adds nothing where the server is and the file is over what its store takes', async () => {
    reader.read.mockResolvedValue({ ok: false, why: 'too-many', had: 3_100_000 })
    const sent = server()
    const { id } = await addModelShape(stl(32 * 1024 * 1024 + 1), undefined)
    expect(id).toBeNull()
    expect(sent).toEqual([])
    expect(said()).toEqual(['“part.stl” was not added as a 3D model. It has 3,100,000 triangles. Superglass reads models up to 2,000,000: nothing was added.'])
  })
})
