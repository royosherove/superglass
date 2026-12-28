// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { lendPage } from '../export/capture'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { saveDocumentToFile } from './files'
import { catchDownloads, diskFile, installPickers, recordToasts, removePickers } from './testing/app'

/** Save and Save as pressed while a film on another page has the drawing: the file gets the colours of the drawing. */

const BARE = createDocument('Mill')
const PLAIN = applyOps({ ...BARE, settings: { ...BARE.settings, background: '#1b2a41' } }, [{ op: 'addShape', id: 'race', kind: 'box', label: 'Race', position: { x: 0, z: 0 } }]).doc
const OPENED = applyOps(PLAIN, [{ op: 'createSubDiagram', shape: 'race', name: 'Inside' }]).doc
const WITH_INSIDE: ArchDocument = { ...OPENED, diagrams: { g1: { ...OPENED.diagrams!.g1, background: '#101418' } } }

const colours = (doc: ArchDocument) => [doc.settings.background, doc.diagrams?.g1?.background]
const inFile = (text: string) => colours(parseDocument(text).doc)

/** Runs what is done while a film on white has the drawing. */
async function duringAFilm(done: () => Promise<unknown>): Promise<void> {
  let giveBack = (): void => {}
  useUI.getState().setExporting(true)
  lendPage('#ffffff', (back) => (giveBack = back), true)
  expect(useDoc.getState().doc.settings.background).toBe('#ffffff')
  await done()
  giveBack()
  useUI.getState().setExporting(false)
}

let toasts: ReturnType<typeof recordToasts>
beforeEach(() => {
  localStorage.clear()
  toasts = recordToasts()
})
afterEach(() => {
  toasts.stop()
  removePickers()
  vi.restoreAllMocks()
})

describe.each([
  ['with a diagram inside', WITH_INSIDE],
  ['with none', PLAIN],
])('a drawing %s that is saved while a film on white is made of it', (_what, drawing) => {
  it('goes to its file, and to a download, in its own colours, and counts as saved', async () => {
    const disk = diskFile('Mill.superglass.json')
    installPickers({ save: disk.handle })
    useDoc.getState().setDocument(drawing)
    useDoc.getState().renameDocument('Mill two')
    await duringAFilm(() => saveDocumentToFile({ as: true }))
    expect(disk.writes.map(inFile)).toEqual([colours(drawing)])
    expect([useDoc.getState().dirty, colours(useDoc.getState().doc)]).toEqual([false, colours(drawing)])

    removePickers()
    const downloads = catchDownloads()
    useDoc.getState().renameDocument('Mill three')
    await duringAFilm(() => saveDocumentToFile({ as: true }))
    expect(inFile(await downloads[0].text())).toEqual(colours(drawing))
    expect([downloads.length, useDoc.getState().dirty]).toEqual([1, false])
  })
})

it('counts as unsaved where the drawing is changed while its file is written during a film', async () => {
  const disk = diskFile('Mill.superglass.json')
  installPickers({ save: disk.handle })
  useDoc.getState().setDocument(WITH_INSIDE)
  await duringAFilm(async () => {
    const saving = saveDocumentToFile({ as: true })
    useDoc.getState().renameDocument('Changed')
    await saving
  })
  expect([disk.writes.map((text) => parseDocument(text).doc.name), useDoc.getState().dirty]).toEqual([['Mill'], true])
})
