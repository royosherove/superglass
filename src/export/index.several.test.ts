// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { downloadBlob } from './download'
import { saveExport, saveExports } from './index'

/*
 * Several formats in one run: each file is handed to the browser the moment it is made, one at a time. The makers
 * that run here are the real ones of the text formats; the file's way out of the page is stood in for, and a row
 * counts the files that were handed on.
 */
vi.mock('./download', async (original) => ({ ...(await original<typeof import('./download')>()), downloadBlob: vi.fn() }))

const handedOn = () => vi.mocked(downloadBlob).mock.calls.map(([, filename]) => filename)
const said = () => useUI.getState().toasts.map((toast) => toast.message)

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
  it('hands each file on once, in the order asked, each under its own name, and says each', async () => {
    expect(await saveExports([{ format: 'svg' }, { format: 'json' }])).toEqual(['saved', 'saved'])
    const names = handedOn()
    expect(names).toHaveLength(2)
    expect(names[0]).toBe('Order flow.svg')
    expect(new Set(names).size).toBe(2)
    expect(said()).toEqual(names.map((name) => `Exported “${name}”`))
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

  it('stops at Cancel: the first stays handed on, the second and the third never are, and "Export cancelled" is said once', async () => {
    vi.mocked(downloadBlob).mockImplementationOnce(() => useExportRun.getState().cancel())
    useUI.setState({ dialog: 'export' })
    expect(await saveExports([{ format: 'svg' }, { format: 'json' }, { format: 'svg' }])).toEqual(['saved', 'cancelled', 'cancelled'])
    expect(handedOn()).toHaveLength(1)
    expect(said().filter((message) => message === 'Export cancelled')).toHaveLength(1)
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

  it('names three files of one press, and says them, between marks that a hostile name of the drawing cannot close', async () => {
    // Made from code points: a mark that closes a quote, a path, a character that is not seen.
    useDoc.getState().renameDocument(`Plan ${String.fromCodePoint(0x201d)}${String.fromCodePoint(0x2e, 0x2e, 0x2f)}x${String.fromCodePoint(0x200b)}${String.fromCodePoint(0x22)}`)
    expect(await saveExports([{ format: 'svg' }, { format: 'pdf', options: { includeView: false } }, { format: 'json' }])).toEqual(['saved', 'saved', 'saved'])
    const names = handedOn()
    expect(new Set(names).size).toBe(3)
    for (const name of names) {
      expect(name).not.toMatch(/[/\\"\u200b]/)
      expect(name.startsWith('.')).toBe(false)
    }
    // A sentence opens its name with one mark and closes it with one: the name holds neither.
    for (const sentence of said()) expect(sentence.match(/[“”]/g)).toEqual(['“', '”'])
    // One road: a file of a run of several is named as the same file exported alone.
    vi.mocked(downloadBlob).mockClear()
    expect(await saveExport('svg')).toBe('saved')
    expect(handedOn()).toEqual([names[0]])
  })
})
