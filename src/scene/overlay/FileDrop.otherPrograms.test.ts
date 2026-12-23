// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TELL_BYTES } from '../../drop/tell'
import type { OtherProgramForm } from '../../drop/tell'
import { exportInstead, takenWords } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import { namedTableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import { createDocument } from '../../model/defaults'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeDropped } from '../../ui/factory/traces/drop'
import { takeChosenFiles } from './FileDrop'

/**
 * A file of another 3D program goes the road of a drop by its name alone: its first bytes are looked at as of any
 * file, its text is never asked, in AI factory it is not handed to the reader of traces, and it stands as a file
 * shape with what to export instead said first.
 */

vi.mock('../../ui/factory/traces/drop', async (original) => {
  const real = await original<typeof import('../../ui/factory/traces/drop')>()
  return { ...real, takeDropped: vi.fn(real.takeDropped) }
})

const letters = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))
const nought = (count: number): number[] => new Array<number>(count).fill(0)

/** A file of each form, made here in a few bytes as its program begins one. */
const MADE: ReadonlyArray<readonly [form: OtherProgramForm, name: string, bytes: number[]]> = [
  ['fbx', 'crate.fbx', [...letters('Kaydara FBX Binary  '), 0, 0x1a, 0, 0xe8, 0x1c, 0, 0, ...nought(13)]],
  ['collada', 'crate.dae', letters('<?xml version="1.0" encoding="utf-8"?>\n<COLLADA version="1.4.1"><asset/></COLLADA>\n')],
  ['usd', 'crate.usda', letters('#usda 1.0\ndef Xform "Crate"\n{\n}\n')],
  ['blender', 'crate.blend', [...letters('BLENDER-v293REND'), ...nought(16)]],
]
const made = (bytes: number[], name: string, type = ''): File => new File([Uint8Array.from(bytes)], name, { type })
const FORTY_MB = 40 * 1024 * 1024

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes)
const keptAsFile = (file: string, other: OtherProgramForm, kept: 'drawing' | 'server' = 'drawing'): string => takenWords([{ file, shape: 'Crate', as: 'file', kept, other }])

/** What is asked of every file and of every slice of one while a drop is taken. */
function asked() {
  const slices = vi.spyOn(Blob.prototype, 'slice')
  const texts = vi.spyOn(Blob.prototype, 'text')
  const buffers = vi.spyOn(Blob.prototype, 'arrayBuffer')
  return { slices: () => slices.mock.calls.map((call) => [...call]), texts: () => texts.mock.calls.length, buffers: () => buffers.mock.calls.length }
}

beforeEach(() => {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  vi.mocked(takeDropped).mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
})

describe.each(['basic', 'factory'] as const)('a file of another 3D program let go alone, in the interface %s', (appMode) => {
  beforeEach(() => useUI.setState({ appMode }))

  it.each(MADE)('of the form %s stands as a file shape with what to export said first: its text is never asked and nothing of Observe opens', async (form, name, bytes) => {
    const reads = asked()
    await takeChosenFiles([made(bytes, name)])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Crate' }])
    expect(said()).toEqual([keptAsFile(name, form)])
    expect(said()[0].startsWith(`${exportInstead([form])} `)).toBe(true)
    expect(Object.values(useDoc.getState().doc.files ?? {})).toMatchObject([{ name, bytes: bytes.length }])
    // The head for the teller, then the store's one reading of the file, as of any file.
    expect([reads.slices(), reads.buffers(), reads.texts()]).toEqual([[[0, TELL_BYTES]], 2, 0])
    expect(vi.mocked(takeDropped)).toHaveBeenCalledTimes(0)
    expect(useUI.getState().appMode).toBe(appMode)
  })

  it.each(MADE)('of the form %s that says 40 MB is told what to export before the sentence of the store: one slice of its first bytes is read, and no byte more', async (form, name, bytes) => {
    const large = made(bytes, name)
    Object.defineProperty(large, 'size', { value: FORTY_MB })
    const reads = asked()
    await takeChosenFiles([large])
    expect(shapes()).toEqual([])
    expect(said()).toEqual([`${exportInstead([form])} ${fileWords.tooLarge(name, FORTY_MB)}`])
    expect([reads.slices(), reads.buffers(), reads.texts()]).toEqual([[[0, TELL_BYTES]], 1, 0])
    expect(vi.mocked(takeDropped)).toHaveBeenCalledTimes(0)
  })

  it.each(['image/png', 'image/svg+xml', 'application/json'])('under the type %s is kept as a file all the same: the name speaks before the type', async (type) => {
    const [form, name, bytes] = MADE[3]
    const reads = asked()
    await takeChosenFiles([made(bytes, name, type)])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Crate' }])
    expect(said()).toEqual([keptAsFile(name, form)])
    expect(reads.texts()).toBe(0)
  })
})

describe('a file of another 3D program and the store', () => {
  /** The server as the page meets it: the address of every request is kept. */
  function server(name: string, bytes: number): string[] {
    const sent: string[] = []
    vi.stubGlobal('fetch', (address: string) => {
      sent.push(address)
      return Promise.resolve(new Response(JSON.stringify({ hash: 'ab'.repeat(32), bytes, type: 'application/octet-stream', name, known: false }), { status: 201 }))
    })
    useRemote.setState({ connected: true })
    return sent
  }

  it('is uploaded where the server is, and its sentence says so after what to export', async () => {
    const [form, name, bytes] = MADE[0]
    const sent = server(name, bytes.length)
    await takeChosenFiles([made(bytes, name)])
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([keptAsFile(name, form, 'server')])
  })

  it.each([
    ['with no server', false],
    ['where the server is', true],
  ])('%s, a table that is full keeps nothing more: the drop says the sentence of the table, as of any file, and nothing is sent', async (_where, connected) => {
    const [, name, bytes] = MADE[0]
    const sent = connected ? server(name, bytes.length) : []
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    await takeChosenFiles([made(bytes, name)])
    expect([sent, shapes()]).toEqual([[], []])
    expect(said()).toEqual([fileWords.tableFullNamed(name)])
  })

  it('says what to export once for two files of two forms that came with another file', async () => {
    const [, usd, blend] = [MADE[0], MADE[2], MADE[3]]
    await takeChosenFiles([made(blend[2], blend[1]), new File(['a text'], 'notes.txt', { type: 'text/plain' }), made(usd[2], usd[1])])
    expect(shapes().map((shape) => shape.label)).toEqual(['Crate', 'Notes', 'Crate'])
    expect(said()).toEqual([`3 files were added as shapes, kept inside this drawing. ${exportInstead(['usd', 'blender'])}`])
  })
})
