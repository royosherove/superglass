// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { createLayer } from '../model/defaults'
import { LIMITS, parseDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { saveDocumentToFile } from './files'
import { initPersistence, saveAs, saveToFile, shutdownPersistence } from './index'
import { fileOf, rememberFile } from './openFile'
import { catchDownloads, diskFile, installPickers, openDocument, recordToasts, removePickers, showPage, visit } from './testing/app'
import type { Download } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * Saving a drawing that holds more than the reader of a file opens. Such a drawing was opened before the page
 * held those bounds, or came past one by a way that asks none; it is made in memory here.
 */

const NAME = 'A drawing past a bound'
const TOO_MANY_SHAPES = 'This diagram has 20,001 shapes, more than the 20,000 Superglass can open. Nothing was saved.'

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]

/** Opens a drawing of so many shapes and layers and gives it its name, so that it is not saved. */
function open(shapes: number, layers = 1): ArchDocument {
  const doc = shapesNamed(shapes, 'a')
  for (let at = 1; at < layers; at++) doc.layers.push(createLayer(`Layer ${at + 1}`, at))
  useDoc.getState().setDocument(doc)
  useDoc.getState().renameDocument(NAME)
  return openDocument()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  initPersistence()
  toasts = recordToasts()
  downloads = catchDownloads()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  removePickers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('saving a drawing that the reader of a file would not open again', () => {
  it('says what the reader would say and downloads nothing, where the browser can only download', async () => {
    const doc = open(LIMITS.nodes + 1)

    expect(await saveDocumentToFile()).toBe('cancelled')

    expect(toasts.all).toEqual([expect.objectContaining({ message: TOO_MANY_SHAPES, tone: 'error' })])
    expect(downloads).toEqual([])
    expect(useDoc.getState().dirty).toBe(true)
    expect(openDocument()).toBe(doc)
  })

  it('asks no dialog and leaves the file of the drawing as it is, by Save and by Save as', async () => {
    const doc = open(LIMITS.nodes + 1)
    const file = diskFile('Past a bound.superglass.json', 'what the file held')
    rememberFile(file.handle, doc.id)
    const { save } = installPickers({ save: diskFile('Elsewhere.superglass.json').handle })

    saveToFile()
    saveAs()
    await vi.waitFor(() => expect(toasts.all).toHaveLength(2))

    expect(toasts.messages()).toEqual([TOO_MANY_SHAPES, TOO_MANY_SHAPES])
    expect(save).not.toHaveBeenCalled()
    expect([file.writes, file.contents]).toEqual([[], 'what the file held'])
    expect(fileOf(doc.id)).toBe(file.handle)
    expect(downloads).toEqual([])
  })

  it('says so of more layers than a diagram of a file holds', async () => {
    open(2, LIMITS.layers + 1)

    expect(await saveDocumentToFile()).toBe('cancelled')

    expect(toasts.messages()).toEqual(['This diagram has 201 layers, more than the 200 Superglass can open. Nothing was saved.'])
    expect(downloads).toEqual([])
  })

  it('saves the drawing once it was made as small as a file may be, and its file opens again', async () => {
    const doc = open(LIMITS.nodes + 1)
    useDoc.getState().removeNodes(Object.keys(doc.nodes).slice(0, 1))

    expect(await saveDocumentToFile()).toBe('downloaded')

    expect(toasts.messages()).toEqual([`Downloaded “${NAME}.superglass.json”.`])
    expect(Object.keys(parseDocument(await downloads[0].text()).doc.nodes)).toHaveLength(LIMITS.nodes)
    expect(useDoc.getState().dirty).toBe(false)
  })
})
