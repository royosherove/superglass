// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Lists } from '../drop/tell'
import { FORMATS } from '../import/formats'
import type { ImportFormat } from '../import/format'
import type { Imported, ImportListener } from '../import/result'
import { formatRow } from '../import/testing/rows'
import { neverReadSays, openedSays, refusedSays } from '../import/words'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { barGoes, useConverting, waits } from './converting'
import { openedFilesOf, showPicked } from './files'
import { readerNotLoaded } from './notify'

/** File, Open diagram with formats of the test's own: the reader of a format is loaded, asked and said. */

const made = (name = 'Seq'): Imported => ({ doc: createDocument(name), counts: { parts: 3, shapes: 2, connectors: 1 }, part: 2, leftOut: [{ kind: 'links', count: 2 }], laidOut: false })
const text = (name: string, said = 'a to b'): File => new File([said], name, { type: '' })
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const old = { word: 'old', endings: ['.old'], name: (lower: string) => lower.endsWith('.old'), why: 'is an old file that is not read', advice: 'save it anew' }

let open: string
/** The reader of `chart`: what it answers, and how often its part and its reading were asked for. */
let read: (bytes: Uint8Array, name: string, options?: { progress?: ImportListener }) => Promise<Imported>
const asked = { load: 0 }
const chart: ImportFormat = formatRow('chart', {
  fileBytes: 64,
  load: async () => {
    asked.load += 1
    return { importer: { read: (bytes, name, options) => read(bytes, name, options) } }
  },
})
const LISTS: Lists = { formats: [chart], neverRead: [old] }
const pick = (file: File): Promise<boolean> => showPicked({ file, handle: null }, LISTS)

beforeEach(() => {
  barGoes()
  asked.load = 0
  read = async () => made()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('File, Open diagram with a file of another diagram tool', () => {
  it('offers the formats of the list in the row of kinds: their names, and their endings under the type of each', () => {
    const easel = formatRow('easel', { name: 'Easel', type: 'application/json', endings: ['.easel'], alsoOffered: ['.json'] })
    expect(openedFilesOf([...FORMATS, chart, easel])).toMatchObject({
      types: [{ description: 'Diagrams (Superglass, draw.io, Chart, Easel)', accept: { 'application/json': ['.json', '.easel'], 'application/xml': ['.drawio', '.dio', '.xml'], 'text/plain': ['.chart'] } }],
    })
    expect(openedFilesOf([chart, easel]).accept.split(',').slice(-3)).toEqual(['.chart', '.easel', '.json'])
  })

  it('opens the diagram that the reader made, told by the name of the file, and says which part of how many it is', async () => {
    expect(await pick(text('seq.chart'))).toBe(true)
    expect([useDoc.getState().doc.id === open, useDoc.getState().doc.name]).toEqual([false, 'Seq'])
    expect(said()).toEqual([openedSays(chart, 'seq.chart', { counts: { parts: 3, shapes: 2, connectors: 1 }, part: 2, leftOut: [{ kind: 'links', count: 2 }], laidOut: false })])
    expect(useUI.getState().toasts[0].tone).toBe('info')
  })

  it('says the sentence of the format of a file that is none after all, and never hands it to the reader of diagrams', async () => {
    read = async () => ({ refused: { kind: 'notThis' } })
    expect(await pick(text('seq.chart'))).toBe(false)
    expect(said()).toEqual(['“seq.chart” is not a Chart diagram, so nothing was opened.'])
    expect(useDoc.getState().doc.id).toBe(open)
  })

  it('refuses a file over the bound of its format before its reader is loaded and before a byte of it is read', async () => {
    const large = text('big.chart', 'a to b '.repeat(10))
    const bytes = vi.spyOn(large, 'arrayBuffer')
    expect(await pick(large)).toBe(false)
    expect([asked.load, bytes.mock.calls.length]).toEqual([0, 0])
    expect(said()).toEqual([refusedSays(chart, { name: 'big.chart', bytes: 70 }, { kind: 'tooLarge' }, 'opened')])
  })

  it('refuses a file that grew past the bound between its size and its reading, with no byte handed to the reader', async () => {
    const grew = text('seq.chart')
    vi.spyOn(grew, 'arrayBuffer').mockResolvedValue(new ArrayBuffer(65))
    const reader = vi.fn(read)
    read = reader
    expect(await pick(grew)).toBe(false)
    expect([reader.mock.calls.length, said()]).toEqual([0, [refusedSays(chart, { name: 'seq.chart', bytes: 6 }, { kind: 'tooLarge' }, 'opened')]])
  })

  it('says a reader that throws as a damaged file, and the bar goes', async () => {
    read = async () => {
      throw new Error('a reader that fails')
    }
    expect(await pick(text('seq.chart'))).toBe(false)
    expect(said()).toEqual(['“seq.chart” is a Chart diagram, but the file is damaged or incomplete, so nothing was opened.'])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })
  })

  it('says which format could not be read where the part of its reader cannot be loaded', async () => {
    const lost = formatRow('lost', { name: 'Lost', load: () => Promise.reject(new Error('no such part')) })
    expect(await showPicked({ file: text('plan.lost'), handle: null }, { formats: [lost], neverRead: [] })).toBe(false)
    expect(said()).toEqual([readerNotLoaded('plan.lost', 'Lost')])
  })

  it('shows the bar of the file while it is read, with what was read so far, and opens no other file meanwhile', async () => {
    let goesOn: (answer: Imported) => void = () => undefined
    read = async (_bytes, _name, options) => {
      await options?.progress?.({ read: 1, of: 2, shapes: 12, connectors: 3 })
      return new Promise((resolve) => (goesOn = resolve))
    }
    const first = pick(text('seq.chart'))
    await vi.waitFor(() => expect(useConverting.getState().bar?.label).toBe('Converting “seq.chart”: 12 shapes, 3 connectors'))
    expect(useConverting.getState()).toMatchObject({ said: 'Converting “seq.chart”', busy: 'seq.chart', bar: { value: 0.5 } })
    expect(await pick(text('second.chart'))).toBe(false)
    expect(said()).toEqual(['“seq.chart” is still being converted, so nothing else was opened or added. Try again when it is done.'])
    goesOn(made())
    expect(await first).toBe(true)
    expect(useConverting.getState().busy).toBeNull()
  })

  it('says the sentence of a file that is told and never read, and opens nothing', async () => {
    expect(await pick(text('plan.old'))).toBe(false)
    expect(said()).toEqual([neverReadSays('plan.old', old, 'opened')])
    expect(said()[0]).toBe('“plan.old” is an old file that is not read, so nothing was opened: save it anew.')
    expect(asked.load).toBe(0)
  })

  it('says a name of a megabyte by its beginning in every sentence', async () => {
    const long = `${'n'.repeat(1024 * 1024)}.chart`
    read = async () => ({ refused: { kind: 'nothingDrawn' } })
    await pick(text(long))
    read = async () => made()
    await pick(text(long))
    expect(said()).toHaveLength(2)
    for (const sentence of said()) expect(sentence.length).toBeLessThan(500)
  })
})
