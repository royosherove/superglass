// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { postedByThePage } from '../art/testing/standInRoom'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { downloadBlob } from './download'
import { saveExport } from './index'

/*
 * A person's Cancel while the pages of a PDF are converted: the export window's button lets the run's signal go in
 * a task of the page. The PDF's own maker runs here; the file's way out of the page is stood in for.
 */
vi.mock('./download', async (original) => ({ ...(await original<typeof import('./download')>()), downloadBlob: vi.fn() }))

beforeEach(() => {
  const doc = createDocument('Pages')
  for (let at = 1; at < 4; at += 1) doc.layers.push(createLayer(`Upper ${at}`, at, `upper-${at}`))
  doc.layers.forEach((layer, at) => {
    const shape = createNode({ id: `shape-${at}`, layerId: layer.id, kind: 'box', label: 'Step', x: at * 200, z: 0 })
    doc.nodes[shape.id] = shape
  })
  useDoc.getState().setDocument(doc)
  useUI.setState({ toasts: [] })
  // A signal of jsdom lets go with an error of jsdom's own realm, which the case's `DOMException` is not; a browser has one realm.
  const letGo = new AbortController()
  letGo.abort()
  vi.stubGlobal('DOMException', (letGo.signal.reason as Error).constructor)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('Cancel while the pages of a PDF are converted', () => {
  it('ends the export at the next page: no file is handed on, "Export cancelled" is said once, and the run is over', async () => {
    const parse = DOMParser.prototype.parseFromString
    const converted = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text, type) {
      if (converted.mock.calls.length === 1) postedByThePage(() => useExportRun.getState().cancel())
      return parse.call(this, text, type)
    })
    expect(await saveExport('pdf', { includeView: false })).toBe('cancelled')
    expect(converted).toHaveBeenCalledTimes(1)
    expect(downloadBlob).not.toHaveBeenCalled()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Export cancelled'])
    expect(useExportRun.getState().phase).toBe('idle')
  })

  it('hands the file on where nobody cancels: every page is converted', async () => {
    const converted = vi.spyOn(DOMParser.prototype, 'parseFromString')
    expect(await saveExport('pdf', { includeView: false })).toBe('saved')
    expect(converted).toHaveBeenCalledTimes(5)
    expect(downloadBlob).toHaveBeenCalledTimes(1)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Exported “Pages.pdf”'])
  })

  it('says the file’s name between marks that the name cannot close: it is made of the drawing’s name, which may be a stranger’s words', async () => {
    useDoc.getState().renameDocument('Pages ”of its own“')
    expect(await saveExport('pdf', { includeView: false })).toBe('saved')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Exported “Pages ’of its own‘.pdf”'])
  })
})
