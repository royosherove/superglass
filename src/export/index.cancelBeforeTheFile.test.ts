import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { postedByThePage } from '../art/testing/standInRoom'
import { useRun } from '../factory'
import type { Storyboard } from '../factory/story'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { downloadBlob } from './download'
import { saveExport } from './index'
import { BLACK_PIXEL } from './testing/reckonedAlike'

/*
 * A person's Cancel while the maker of a file ends in one task of the page: the export window's button lets the
 * run's signal go in a task of the page, which waits behind the maker. The makers, the export and the saving are
 * the real ones; a story's pictures of the stage and the file's way out of the page are stood in for.
 */
vi.mock('./download', async (original) => ({ ...(await original<typeof import('./download')>()), downloadBlob: vi.fn() }))
vi.mock('./story/capture', () => ({
  stageFor: vi.fn(async () => async () => undefined),
  captureStory: vi.fn(async (board: Storyboard) => board.frames.map((_, frame) => ({ frame, dataUrl: BLACK_PIXEL, width: 1, height: 1 }))),
}))

beforeEach(() => {
  const sample = loadSample('ticket-to-pull-request', CLASSIC_THEME)
  if (!sample) throw new Error('The example did not load')
  useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView('build')
  useDoc.getState().setDocument(sample)
  useUI.getState().setScenario(null)
  useRun.getState().setWhatIf(null)
  useRun.getState().follow(null)
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

/** Presses the export window's Cancel by a task of the page: it waits behind whatever the page runs now. */
const cancelPosted = (): void => postedByThePage(() => useExportRun.getState().cancel())

/** What an export that was let go leaves: no file handed on, "Export cancelled" said once, and the run over. */
function nothingIsHandedOn(): void {
  expect(downloadBlob).not.toHaveBeenCalled()
  expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Export cancelled'])
  expect(useExportRun.getState().phase).toBe('idle')
}

describe('Cancel while the maker of a file ends in one task of the page', () => {
  it('is heard before the file is handed on: a story’s slides as a PDF, cancelled as the first slide is laid', async () => {
    const { jsPDF } = await import('jspdf')
    const library = jsPDF.API as unknown as { addImage: (...image: unknown[]) => unknown }
    const lay = library.addImage
    const laid = vi.spyOn(library, 'addImage').mockImplementation(function (this: unknown, ...image: unknown[]) {
      if (laid.mock.calls.length === 1) cancelPosted()
      return lay.apply(this, image)
    })

    expect(await saveExport('pdf', { what: 'story' })).toBe('cancelled')
    // The maker laid every slide in the task in which the Cancel was posted.
    expect(laid.mock.calls.length).toBeGreaterThan(1)
    nothingIsHandedOn()
  })

  it('is heard before the file is handed on: a story as text, cancelled as its writing begins', async () => {
    const watched = useExportRun.subscribe((run, before) => {
      if (run.message === 'Writing the story' && before.message !== run.message) cancelPosted()
    })
    const ended = await saveExport('md', { what: 'story' })
    watched()

    expect(ended).toBe('cancelled')
    nothingIsHandedOn()
  })

  it('hands a story’s slides on where nobody cancels', async () => {
    expect(await saveExport('pdf', { what: 'story' })).toBe('saved')
    expect(downloadBlob).toHaveBeenCalledTimes(1)
  })
})
