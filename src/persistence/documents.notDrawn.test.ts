// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../art/testing/madePictures'
import { serializeDocument } from '../model/validate'
import { initPersistence, openFromText, shutdownPersistence } from './index'
import { fakeSamples, recordToasts, showPage, visit } from './testing/app'

/** What is said once of an opened drawing that holds a picture which is not handed to the browser. */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const KEPT = ' The diagram you were working on is kept: File, Reopen previous.'
const opened = (...addresses: string[]): string[] => {
  openFromText(serializeDocument(drawingWith(...addresses)))
  return toasts.all.map(({ message, tone }) => `${tone}: ${message.replace(KEPT, '')}`)
}

describe('an opened drawing with a picture that is not drawn', () => {
  it('says so once, with the bound that the picture breaks', () => {
    expect(opened(svgAddress(OVER_FULL['too-many']), PNG_ADDRESS)).toEqual(['info: Opened "Pictures". 1 picture in it is not drawn: it has more than 50,000 elements. Replace it with a PNG of it.'])
  })

  it('says several pictures by their number', () => {
    expect(opened(svgAddress(OVER_FULL['too-deep']), svgAddress(OVER_FULL.declares))).toEqual([
      'info: Opened "Pictures". 2 pictures in it are not drawn. The first: its elements stand more than 500 deep, one in the other. Replace each with a PNG of it.',
    ])
  })

  it('says nothing more of a drawing whose pictures are within the bounds', () => {
    expect(opened(svgAddress(HONEST), PNG_ADDRESS)).toEqual(['success: Opened "Pictures".'])
  })
})
