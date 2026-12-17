// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Lists } from '../../drop/tell'
import type { ImportFormat } from '../../import/format'
import type { Imported } from '../../import/result'
import { formatRow } from '../../import/testing/rows'
import { openedSays, refusedSays, tookTooLongSays } from '../../import/words'
import { createDocument } from '../../model/defaults'
import { barGoes, READ_BOUND, useConverting, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { readerNotLoaded } from '../../persistence/notify'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'

/**
 * A file of another diagram tool that is let go on the drawing, with formats of the test's own: it is opened
 * as a diagram, or kept as the file it is where it is plain text and its reader does not open it.
 */

const NOT_THIS: Imported = { refused: { kind: 'notThis' } }
const made = (): Imported => ({ doc: createDocument('Seq'), counts: { parts: 1, shapes: 1, connectors: 0 }, leftOut: [], laidOut: true })
/** A format whose reader answers this, or fails as this function does. */
const reads = (word: string, answer: Imported | (() => never), over: Partial<ImportFormat> = {}): ImportFormat =>
  formatRow(word, { load: async () => ({ importer: { read: async () => (typeof answer === 'function' ? answer() : answer) } }), ...over })
const among = (...formats: ImportFormat[]): Lists => ({ formats, neverRead: [] })
const text = (name: string, said = 'a to b'): File => new File([said], name, { type: '' })

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const files = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)

let open: string

beforeEach(() => {
  barGoes()
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a file of another diagram tool that is let go on the drawing', () => {
  it('opens as a new diagram, and says the sentence of an opened file', async () => {
    const chart = reads('chart', made())
    await takeChosenFiles([text('seq.chart')], among(chart))
    expect([useDoc.getState().doc.id === open, useDoc.getState().doc.name]).toEqual([false, 'Seq'])
    expect(said()).toEqual([openedSays(chart, 'seq.chart', { counts: { parts: 1, shapes: 1, connectors: 0 }, leftOut: [], laidOut: true })])
  })

  it('is kept as a file with its sentence where it is plain text and its reader does not open it, and the file that came with it is added', async () => {
    await takeChosenFiles([text('seq.chart'), text('notes.txt', 'Call back')], among(reads('chart', NOT_THIS)))
    expect(useDoc.getState().doc.id).toBe(open)
    expect(files()).toEqual(['seq.chart', 'notes.txt'])
    expect(said()).toEqual(['2 files were added as shapes, kept inside this drawing. “seq.chart”: It is not a Chart diagram, so it was kept as a file.'])
  })

  it('says the whole sentence of one kept file: its file shape, then why it was kept', async () => {
    await takeChosenFiles([text('seq.chart')], among(reads('chart', NOT_THIS)))
    expect(said()).toEqual(['“seq.chart” was added as the file “Seq”, kept inside this drawing. It is not a Chart diagram, so it was kept as a file.'])
  })

  it('keeps nothing and adds nothing where it is no plain text and its reader does not open it', async () => {
    const pack = reads('pack', NOT_THIS, { plainText: false })
    await takeChosenFiles([text('plan.pack'), text('notes.txt', 'Call back')], among(pack))
    expect([useDoc.getState().doc.id === open, files()]).toEqual([true, []])
    expect(said()).toEqual([refusedSays(pack, { name: 'plan.pack', bytes: 6 }, { kind: 'notThis' }, 'opened')])
  })

  it('is said to be damaged where its reader throws, and the bar goes', async () => {
    const throws = reads('chart', () => {
      throw new Error('a reader that fails')
    })
    await takeChosenFiles([text('seq.chart')], among(throws))
    expect(said()).toEqual(['“seq.chart” was added as the file “Seq”, kept inside this drawing. It is a Chart diagram, but the file is damaged or incomplete, so it was kept as a file.'])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })
  })

  it('says that the part that reads the format could not be loaded, and keeps a plain-text file with no more words', async () => {
    const chart = formatRow('chart', { load: () => Promise.reject(new Error('no such part')) })
    await takeChosenFiles([text('seq.chart')], among(chart))
    expect(said()).toEqual([readerNotLoaded('seq.chart', 'Chart'), '“seq.chart” was added as the file “Seq”, kept inside this drawing.'])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })
  })

  it('says the kept file of a name of a megabyte by the beginning of its name', async () => {
    await takeChosenFiles([text(`${'n'.repeat(1024 * 1024)}.chart`)], among(reads('chart', NOT_THIS)))
    expect(said()).toHaveLength(1)
    expect(said()[0].length).toBeLessThan(400)
    expect(said()[0]).toContain('It is not a Chart diagram, so it was kept as a file.')
  })
})

describe('a drop with a file whose reading does not end', () => {
  afterEach(() => void vi.restoreAllMocks())

  it('ends where the reading passed its bound: the one sentence, nothing is kept or added, and the next drop is taken', async () => {
    let passes: (() => void) | undefined
    vi.spyOn(waits, 'rest').mockImplementation((ms) => new Promise((resolve) => void (ms === READ_BOUND && (passes = resolve))))
    const never = formatRow('chart', { load: async () => ({ importer: { read: () => new Promise<Imported>(() => undefined) } }) })
    const drop = takeChosenFiles([text('slow.chart'), text('notes.txt', 'Call back')], among(never))
    await vi.waitFor(() => expect(passes).toBeDefined())
    passes?.()
    await drop
    expect([useDoc.getState().doc.id === open, files()]).toEqual([true, []])
    expect(said()).toEqual([tookTooLongSays('slow.chart', 'opened')])
    expect(useConverting.getState()).toMatchObject({ bar: null, busy: null })

    await takeChosenFiles([text('notes.txt', 'Call back')], among(never))
    expect(files()).toEqual(['notes.txt'])
  })
})

describe('a drop in the moment in which File, Open diagram reads a file', () => {
  afterEach(() => void vi.restoreAllMocks())

  it('adds nothing, as its sentence says: the import of the drop is not read and the file that came with it is not added', async () => {
    vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
    vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
    let goesOn: (answer: Imported) => void = () => undefined
    const chart = formatRow('chart', { load: async () => ({ importer: { read: () => new Promise<Imported>((resolve) => (goesOn = resolve)) } }) })
    const opening = showPicked({ file: text('a.chart'), handle: null }, among(chart))
    await takeChosenFiles([text('b.chart'), text('notes.txt', 'Call back')], among(chart))
    expect(said()).toEqual(['“a.chart” is still being converted, so nothing else was opened or added. Try again when it is done.'])
    expect([useDoc.getState().doc.id === open, files()]).toEqual([true, []])
    goesOn(made())
    expect(await opening).toBe(true)
    expect(useDoc.getState().doc.name).toBe('Seq')
  })
})

describe('a file of another diagram tool that its reader does not open and the drawing cannot keep', () => {
  const MB = 1024 * 1024
  const large = (name: string): File => text(name, 'a'.repeat(3 * MB))

  it('is said the refusal of its format after the sentence of the store: nothing was opened, and nothing is said to be kept', async () => {
    const chart = reads('chart', NOT_THIS, { fileBytes: 8 * MB })
    await takeChosenFiles([large('big.chart')], among(chart))
    expect(files()).toEqual([])
    expect(said()).toHaveLength(2)
    expect(said()[1]).toBe(refusedSays(chart, { name: 'big.chart', bytes: 3 * MB }, { kind: 'notThis' }, 'opened'))
    expect(said().join(' ')).not.toContain('kept as a file')
  })

  it('stays with the sentence of the store alone where the format is kept with no word of the import', async () => {
    await takeChosenFiles([large('big.page')], among(reads('page', NOT_THIS, { fileBytes: 8 * MB, quietWhenKept: true })))
    expect([files(), said().length]).toEqual([[], 1])
  })
})
