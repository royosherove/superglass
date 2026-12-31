// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import type { Lists } from '../drop/tell'
import { AS_ARRANGED } from '../import/clearer'
import { drawio } from '../import/drawio/format'
import type { ImportFormat } from '../import/format'
import { FORMATS } from '../import/formats'
import type { Imported, ImportListener, ReadOptions } from '../import/result'
import { formatRow } from '../import/testing/rows'
import { neverReadSays, openedSays, refusedSays, tookTooLongSays } from '../import/words'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { barGoes, READ_BOUND, useConverting, waits } from './converting'
import { openedFilesOf, showPicked } from './files'
import { readerNotLoaded } from './notify'

/** File, Open diagram with formats of the test's own: the reader of a format is loaded, asked and said. */

const made = (name = 'Seq'): Imported => ({ doc: createDocument(name), counts: { parts: 3, shapes: 2, connectors: 1 }, part: 2, leftOut: [{ kind: 'links', count: 2 }], laidOut: false })
const text = (name: string, said = 'a to b'): File => new File([said], name, { type: '' })
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const old = { word: 'old', endings: ['.old'], name: (lower: string) => lower.endsWith('.old'), why: 'is an old file that is not read', advice: 'save it anew' }

let open: string
/** The reader of `chart`: what it answers, and how often its part and its reading were asked for. */
let read: (bytes: Uint8Array, name: string, options?: ReadOptions) => Promise<Imported>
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
    expect(openedFilesOf([drawio, chart, easel])).toMatchObject({
      types: [{ description: 'Diagrams (Superglass, draw.io, Chart, Easel)', accept: { 'application/json': ['.json', '.easel'], 'application/xml': ['.drawio', '.dio', '.xml'], 'text/plain': ['.chart'] } }],
    })
    expect(openedFilesOf([chart, easel]).accept.split(',').slice(-3)).toEqual(['.chart', '.easel', '.json'])
  })

  it('hands the system dialog no ending with two dots, of the list or of a row of its own, and the plain file input every ending whole', () => {
    const ledger = formatRow('ledger', { name: 'Ledger', type: 'text/x-ledger', endings: ['.ledger.txt'], alsoOffered: ['.txt'] })
    const journal = formatRow('journal', { name: 'Journal', type: 'text/x-journal', endings: ['.journal.txt'] })
    const rows: readonly ImportFormat[] = [...FORMATS, ledger, journal]
    const sort = openedFilesOf(rows)
    const [{ accept }] = sort.types
    expect(Object.values(accept).flat().filter((ending) => ending.includes('.', 1))).toEqual([])
    expect(accept['text/x-ledger']).toEqual(['.txt'])
    // A type with no ending left is not handed on: a dialog refuses a type that lists none.
    expect(Object.keys(accept)).not.toContain('text/x-journal')
    expect(Object.values(accept).filter((endings) => endings.length === 0)).toEqual([])
    for (const row of rows) for (const ending of [...row.endings, ...(row.alsoOffered ?? [])]) expect(sort.accept.split(','), ending).toContain(ending)
    expect(sort.types[0].description).toContain('Ledger, Journal')
  })

  it('opens the diagram that the reader made, told by the name of the file, and says which part of how many it is', async () => {
    expect(await pick(text('seq.chart'))).toBe(true)
    expect([useDoc.getState().doc.id === open, useDoc.getState().doc.name]).toEqual([false, 'Seq'])
    expect(said()).toEqual([openedSays(chart, 'seq.chart', { counts: { parts: 3, shapes: 2, connectors: 1 }, part: 2, leftOut: [{ kind: 'links', count: 2 }], laidOut: false })])
    expect(useUI.getState().toasts[0].tone).toBe('info')
  })

  it('hands the reader what lays a drawing out as "Arrange the shapes" does', async () => {
    const handed: unknown[] = []
    read = async (_, __, options) => (handed.push(options), made())
    await pick(text('plan.chart'))
    expect(handed).toEqual([expect.objectContaining(AS_ARRANGED)])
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

describe('File, Open diagram with a file whose reading does not end', () => {
  it('waits for the reading no longer than its bound: one sentence, the bar goes, the next file is opened, and the answer that comes late opens nothing', async () => {
    let passes: (() => void) | undefined
    vi.spyOn(waits, 'rest').mockImplementation((ms) => new Promise((resolve) => void (ms === READ_BOUND && (passes = resolve))))
    let answers: (answer: Imported) => void = () => undefined
    let reports: ImportListener | undefined
    read = (_bytes, _name, options) => {
      reports = options?.progress
      return new Promise((resolve) => (answers = resolve))
    }
    const slow = pick(text('slow.chart'))
    await vi.waitFor(() => expect(passes).toBeDefined())
    expect(useConverting.getState().busy).toBe('slow.chart')
    passes?.()
    expect(await slow).toBe(false)
    expect(said()).toEqual([tookTooLongSays('slow.chart', 'opened')])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })
    expect(useDoc.getState().doc.id).toBe(open)

    read = async () => made()
    expect(await pick(text('seq.chart'))).toBe(true)
    const stands = useDoc.getState().doc.id
    await reports?.({ read: 1, of: 2, shapes: 1, connectors: 0 })
    answers(made('Late'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect([useDoc.getState().doc.id, useDoc.getState().doc.name]).toEqual([stands, 'Seq'])
    expect(said()).toHaveLength(2)
    expect(useConverting.getState().bar?.label ?? '').not.toContain('slow.chart')
  })
})

describe('File, Open diagram with a reader whose answer is outside its type', () => {
  const failing = { parts: 1, shapes: 1, connectors: 0 }
  Object.defineProperty(failing, 'parts', {
    get: () => {
      throw new Error('a count that fails')
    },
  })

  it.each([
    ['no counts', { doc: createDocument('Seq'), leftOut: [], laidOut: true }],
    ['a count that fails when it is asked', { ...made(), counts: failing }],
    ['what was left out is no list', { ...made(), leftOut: 'links' }],
    ['a thing that was left out is none', { ...made(), leftOut: [null] }],
    ['a refusal that is none', { refused: null }],
    ['a refusal of no kind', { refused: {} }],
  ])('says the file as damaged, in the words of the app alone, and opens nothing: %s', async (_what, answer) => {
    read = async () => answer as unknown as Imported
    expect(await pick(text('seq.chart'))).toBe(false)
    expect(said()).toEqual(['“seq.chart” is a Chart diagram, but the file is damaged or incomplete, so nothing was opened.'])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })
    expect(useDoc.getState().doc.id).toBe(open)
  })

  it('holds how far the bar is between nought and the whole, whatever the reader reports', async () => {
    const values: Array<number | null | undefined> = []
    read = async (_bytes, _name, options) => {
      for (const [so, of] of [[-5, 10], [-20, -10], [1, 2], [0, Number.POSITIVE_INFINITY], [Number.NaN, 2]]) {
        await options?.progress?.({ read: so, of, shapes: 0, connectors: 0 })
        values.push(useConverting.getState().bar?.value)
      }
      return made()
    }
    expect(await pick(text('seq.chart'))).toBe(true)
    expect(values).toEqual([0, 1, 0.5, 0, null])
  })
})

describe('File, Open diagram with a reader that names the layer in hand', () => {
  it('takes that layer in hand where the diagram holds it, and leaves the layer in hand as the stage has it where the reader names none or one that the diagram does not hold', async () => {
    const doc = applyOps(createDocument('Seq'), [{ op: 'addLayer', name: 'Upper' }]).doc
    const [ground, upper] = [doc.layers[0].id, doc.layers.find((layer) => layer.name === 'Upper')?.id]
    expect(upper).toBeDefined()
    for (const [named, inHand] of [[upper, upper], [undefined, ground], ['a layer of no diagram', ground]]) {
      read = async () => ({ ...made(), doc, layerInHand: named })
      useUI.setState({ activeLayerId: ground })
      expect(await pick(text('seq.chart'))).toBe(true)
      expect(useUI.getState().activeLayerId).toBe(inHand)
    }
  })
})
