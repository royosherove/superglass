// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { Lists } from '../../drop/tell'
import type { ImportFormat } from '../../import/format'
import type { Imported } from '../../import/result'
import { formatRow } from '../../import/testing/rows'
import { openedSays, refusedSays } from '../../import/words'
import { createDocument } from '../../model/defaults'
import { barGoes, useConverting } from '../../persistence/converting'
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
