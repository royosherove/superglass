// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { downloadBlob } from './download'
import { EXPORT_FORMATS, EXPORT_WHAT, saveExport, saveExports } from './index'
import { runEndSaid } from './runEnd'

/*
 * Several formats in one run: each file is handed to the browser the moment it is made, one at a time, and the end
 * of the run is said once. The makers that run here are the real ones of the text formats; the file's way out of
 * the page is stood in for, and a row counts the files that were handed on and the messages.
 */
vi.mock('./download', async (original) => ({ ...(await original<typeof import('./download')>()), downloadBlob: vi.fn() }))

const handedOn = () => vi.mocked(downloadBlob).mock.calls.map(([, filename]) => filename)
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const tones = () => useUI.getState().toasts.map((toast) => toast.tone)
/** Stops the run the moment `when` holds of it. */
const cancelWhen = (when: (format: string | null) => boolean) =>
  useExportRun.subscribe((run) => {
    if (run.phase === 'running' && !run.cancelling && when(run.format)) run.cancel()
  })

beforeEach(() => {
  const doc = createDocument('Order flow')
  const shape = createNode({ id: 'shape', layerId: doc.layers[0].id, kind: 'box', label: 'Step', x: 0, z: 0 })
  doc.nodes[shape.id] = shape
  useDoc.getState().setDocument(doc)
  useUI.setState({ toasts: [], dialog: null })
  useExportRun.getState().finish()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('several formats exported by one press', () => {
  it('hands each file on once, in the order asked, each under its own name, and says them in one message that names no file', async () => {
    expect(await saveExports([{ format: 'svg' }, { format: 'json' }])).toEqual(['saved', 'saved'])
    const names = handedOn()
    expect(names).toHaveLength(2)
    expect(names[0]).toBe('Order flow.svg')
    expect(new Set(names).size).toBe(2)
    expect(said()).toEqual(['Exported 2 files: SVG and JSON'])
    expect(tones()).toEqual(['success'])
    expect(useExportRun.getState().phase).toBe('idle')
  })

  it('is running from the first format to the last: the second is named while it is made, with no idle moment between', async () => {
    const phases: string[] = []
    const stop = useExportRun.subscribe((run) => phases.push(`${run.phase} ${run.format}`))
    await saveExports([{ format: 'svg' }, { format: 'json' }])
    stop()
    expect(phases[0]).toBe('running svg')
    expect(phases).toContain('running json')
    expect(phases.slice(0, -1).every((phase) => phase.startsWith('running'))).toBe(true)
    expect(phases.at(-1)).toBe('idle null')
  })

  it('says the place of each format in the run as it is made, one that fails too; one format alone is 1 of 1', async () => {
    const places = new Set<string>()
    const stop = useExportRun.subscribe((run) => places.add(`${run.format} ${run.at} of ${run.of}`))
    await saveExports([{ format: 'svg' }, { format: 'md' }, { format: 'json' }])
    await saveExport('svg')
    stop()
    expect([...places]).toEqual(['svg 1 of 3', 'md 2 of 3', 'json 3 of 3', 'null 0 of 0', 'svg 1 of 1'])
  })

  it('goes on after a format that fails: the first and the third are handed on, and the failure names its format', async () => {
    useUI.setState({ dialog: 'export' })
    expect(await saveExports([{ format: 'svg' }, { format: 'md' }, { format: 'json' }])).toEqual(['saved', 'failed', 'saved'])
    expect(handedOn()).toHaveLength(2)
    expect(useExportRun.getState().phase).toBe('failed')
    expect(useExportRun.getState().error).toMatch(/^Markdown was not exported: \S/)
    // The dialog stays where a format failed: it says which.
    expect(useUI.getState().dialog).toBe('export')
  })

  it('says a failure in a message where the dialog is not open', async () => {
    expect(await saveExports([{ format: 'md' }, { format: 'json' }])).toEqual(['failed', 'saved'])
    expect(said().filter((message) => message.startsWith('Markdown was not exported: '))).toHaveLength(1)
    expect(useExportRun.getState().phase).toBe('idle')
  })

  it('stops at Cancel: the first stays handed on, the second and the third never are, and one message says so and names the first', async () => {
    vi.mocked(downloadBlob).mockImplementationOnce(() => useExportRun.getState().cancel())
    useUI.setState({ dialog: 'export' })
    expect(await saveExports([{ format: 'svg' }, { format: 'json' }, { format: 'svg' }])).toEqual(['saved', 'cancelled', 'cancelled'])
    expect(handedOn()).toHaveLength(1)
    expect(said()).toEqual(['Export cancelled. Exported before that: SVG.'])
    expect(tones()).toEqual(['info'])
    expect(useExportRun.getState().phase).toBe('idle')
    expect(useUI.getState().dialog).toBe('export')
  })

  it('closes the dialog once, after the last file, where every format was made', async () => {
    useUI.setState({ dialog: 'export' })
    const shown: Array<string | null> = []
    const stop = useUI.subscribe((ui) => shown.push(ui.dialog))
    await saveExports([{ format: 'svg' }, { format: 'json' }])
    stop()
    expect(handedOn()).toHaveLength(2)
    expect(useUI.getState().dialog).toBeNull()
    expect(shown.filter((dialog, at) => dialog === null && shown[at - 1] !== null)).toHaveLength(1)
  })

  it('refuses a second run while one is on, and makes nothing of an empty list', async () => {
    useExportRun.getState().start('png')
    expect(await saveExports([{ format: 'svg' }])).toBe('busy')
    expect(said()).toEqual(['Another export is still running.'])
    useExportRun.getState().finish()
    expect(await saveExports([])).toEqual([])
    expect(handedOn()).toHaveLength(0)
  })

  it('says a failure among several in the open dialog alone: the failure first, the formats that were exported last, and no message', async () => {
    useUI.setState({ dialog: 'export' })
    await saveExports([{ format: 'svg' }, { format: 'md' }, { format: 'json' }])
    expect(useExportRun.getState().error).toMatch(/^Markdown was not exported: \S.* Exported: SVG and JSON\.$/)
    expect(said()).toEqual([])
    expect(useUI.getState().dialog).toBe('export')
  })

  it('says that no file was exported where every format failed', async () => {
    useUI.setState({ dialog: 'export' })
    expect(await saveExports([{ format: 'md' }, { format: 'md' }])).toEqual(['failed', 'failed'])
    expect(useExportRun.getState().error).toMatch(/^Markdown was not exported: \S.* Markdown was not exported: \S.* No file was exported\.$/)
    expect(said()).toEqual([])
    expect(handedOn()).toHaveLength(0)
  })

  it('says the same text in one message of a failure where the dialog is not open', async () => {
    await saveExports([{ format: 'md' }, { format: 'json' }])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Markdown was not exported: \S.* Exported: JSON\.$/)
    expect(tones()).toEqual(['error'])
  })

  it('says "Export cancelled" and no more where several were stopped before any file', async () => {
    const stop = cancelWhen(() => true)
    expect(await saveExports([{ format: 'svg' }, { format: 'json' }])).toEqual(['cancelled', 'cancelled'])
    stop()
    expect(handedOn()).toHaveLength(0)
    expect(said()).toEqual(['Export cancelled'])
  })

  it('says what was exported once where a format failed and the run was then stopped', async () => {
    const stop = cancelWhen((format) => format === 'json')
    expect(await saveExports([{ format: 'svg' }, { format: 'md' }, { format: 'json' }])).toEqual(['saved', 'failed', 'cancelled'])
    stop()
    expect(said()).toHaveLength(2)
    expect(said()[0]).toMatch(/^Markdown was not exported: \S.* Exported: SVG\.$/)
    expect(said()[1]).toBe('Export cancelled')
  })

  it('says a run of one format as the same format exported alone', async () => {
    const alone: string[][] = []
    for (const format of ['svg', 'md'] as const) {
      useUI.setState({ toasts: [] })
      await saveExports([{ format }])
      const asRunOfOne = said()
      useUI.setState({ toasts: [] })
      await saveExport(format)
      expect(said()).toEqual(asRunOfOne)
      alone.push(asRunOfOne)
    }
    expect(alone[0]).toEqual(['Exported “Order flow.svg”'])
    expect(alone[1]).toHaveLength(1)
    expect(alone[1][0]).not.toContain('was not exported')
  })

  it('names every format of the longest list in a message of 120 letters at the most, after Cancel too', () => {
    const longest = Object.values(EXPORT_WHAT).map((entry) => entry.formats).sort((a, b) => b.length - a.length)[0]
    const names = longest.map((format) => EXPORT_FORMATS[format].name)
    expect(names.length).toBeGreaterThanOrEqual(10)
    const all = runEndSaid(names.map((name) => ({ name, became: 'exported', filename: 'a' })))
    const cut = runEndSaid(names.map((name, at) => (at === names.length - 1 ? { name, became: 'stopped' } : { name, became: 'exported', filename: 'a' })))
    for (const message of [all.exported, cut.cancelled]) {
      for (const name of message === all.exported ? names : names.slice(0, -1)) expect(message).toContain(name)
      expect(message?.length).toBeLessThanOrEqual(120)
    }
  })

  it('names three files of one press as ever, says them in one message that holds nothing of a hostile name of the drawing, and one alone between marks that the name cannot close', async () => {
    // Made from code points: a mark that closes a quote, a path, a character that is not seen.
    const marks = [String.fromCodePoint(0x201d), String.fromCodePoint(0x2e, 0x2e, 0x2f), String.fromCodePoint(0x200b), String.fromCodePoint(0x22)]
    useDoc.getState().renameDocument(`Plan ${marks[0]}${marks[1]}x${marks[2]}${marks[3]}`)
    expect(await saveExports([{ format: 'svg' }, { format: 'pdf', options: { includeView: false } }, { format: 'json' }])).toEqual(['saved', 'saved', 'saved'])
    const names = handedOn()
    expect(new Set(names).size).toBe(3)
    for (const name of names) {
      expect(name).not.toMatch(/[/\\"\u200b]/)
      expect(name.startsWith('.')).toBe(false)
    }
    // The one message names formats, which are the app's own words: nothing of the name of the drawing stands in it.
    expect(said()).toEqual(['Exported 3 files: SVG, PDF and JSON'])
    for (const word of ['Plan', ...marks]) expect(said()[0]).not.toContain(word)
    // One road: a file of a run of several is named as the same file exported alone, which says its name: the
    // sentence opens the name with one mark and closes it with one, and the name holds neither.
    vi.mocked(downloadBlob).mockClear()
    expect(await saveExport('svg')).toBe('saved')
    expect(handedOn()).toEqual([names[0]])
    expect(said()).toHaveLength(2)
    expect(said()[1].match(/[“”]/g)).toEqual(['“', '”'])
  })
})
