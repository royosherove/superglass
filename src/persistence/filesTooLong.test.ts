// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapesNamed, shapesUnderTheBound } from '../api/testing/large'
import { LIMITS, serializeDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { saveDocumentToFile } from './files'
import { initPersistence, saveAs, saveToFile, shutdownPersistence } from './index'
import { fileOf, rememberFile } from './openFile'
import { catchDownloads, diskFile, edit, installPickers, openDocument, recordToasts, removePickers, showPage, visit } from './testing/app'
import type { Download } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * Saving a drawing whose file would be longer than a drawing file may be. The drawings are made in memory, of
 * shapes that share one name; a file holds the name of its drawing once, so each writing out hands that name to
 * JSON.stringify once: those are counted.
 */

const NAME = 'A drawing near the bound'
const TOO_LONG =
  /^This drawing is too long to be saved as one file: its file would be more than [\d,]+ characters long, and a drawing file holds 104,857,600 at the most, so nothing was saved\. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing\.$/

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]
let writings = 0

/** Opens a drawing of so many shapes of the longest name and changes it, so that it is not saved. */
function open(shapes: number): ArchDocument {
  const doc = shapesNamed(shapes)
  doc.name = NAME
  useDoc.getState().setDocument(doc)
  edit('One more')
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
  writings = 0
  const write = JSON.stringify
  vi.spyOn(JSON, 'stringify').mockImplementation(((value: unknown, ...rest: []) => {
    if (value === NAME) writings += 1
    return write(value, ...rest)
  }) as typeof JSON.stringify)
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  removePickers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('saving a drawing whose file would be longer than a drawing file may be', () => {
  it('says so in one message and downloads nothing, where the browser can only download', async () => {
    const doc = open(shapesUnderTheBound() + 2)

    expect(await saveDocumentToFile()).toBe('cancelled')
    expect(await saveDocumentToFile({ as: true })).toBe('cancelled')

    expect(toasts.all).toEqual([expect.objectContaining({ message: expect.stringMatching(TOO_LONG), tone: 'error' }), expect.objectContaining({ message: expect.stringMatching(TOO_LONG), tone: 'error' })])
    expect(downloads).toEqual([])
    expect(writings).toBe(0)
    expect(useDoc.getState().dirty).toBe(true)
    expect(openDocument()).toBe(doc)
  })

  it('asks no dialog and leaves the file of the drawing as it is, by Save and by Save as', async () => {
    const doc = open(shapesUnderTheBound() + 2)
    const file = diskFile('Near the bound.superglass.json', 'what the file held')
    rememberFile(file.handle, doc.id)
    const { save } = installPickers({ save: diskFile('Elsewhere.superglass.json').handle })

    saveToFile()
    saveAs()
    await vi.waitFor(() => expect(toasts.all).toHaveLength(2))

    expect(toasts.messages()).toEqual([expect.stringMatching(TOO_LONG), expect.stringMatching(TOO_LONG)])
    expect(save).not.toHaveBeenCalled()
    expect([file.writes, file.contents]).toEqual([[], 'what the file held'])
    expect(fileOf(doc.id)).toBe(file.handle)
    expect(downloads).toEqual([])
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('saves the drawing with two shapes fewer, and writes it out once', async () => {
    const doc = open(shapesUnderTheBound() - 1)

    expect(await saveDocumentToFile()).toBe('downloaded')

    expect(toasts.all).toEqual([expect.objectContaining({ message: `Downloaded “${NAME}.superglass.json”.`, tone: 'success' })])
    expect(downloads.map((download) => download.name)).toEqual([`${NAME}.superglass.json`])
    expect(writings).toBe(1)
    const written = (await downloads[0].text()).length
    expect(written).toBe(serializeDocument(doc).length)
    expect(written).toBeLessThanOrEqual(LIMITS.text)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('writes a small drawing out once', async () => {
    useDoc.getState().renameDocument(NAME)
    edit('Ledger')
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(writings).toBe(1)
  })
})
