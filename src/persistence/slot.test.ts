// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { slotKeeps } from './slot'
import { AUTOSAVE_KEY } from './storage'
import { autosaveMeta, edit, fillStorage, openDocument, visit } from './testing/app'

/** Whether the autosave slot keeps the drawing on the stage (`slotKeeps`): as it is, or without its largest pictures. */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  initPersistence()
})

afterEach(() => {
  shutdownPersistence()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const picture = (length: number): string => `data:image/png;base64,${'A'.repeat(length)}`

/** Adds an image shape to the open drawing, with its picture or still without one, and returns its id. */
function addImage(imageSrc?: string): string {
  const { doc, addNode } = useDoc.getState()
  return addNode({ layerId: doc.layers[0].id, kind: 'image', label: 'Screenshot', x: 0, z: 300, ...(imageSrc === undefined ? {} : { imageSrc }) })
}

const givePicture = (shape: string, imageSrc: string): void =>
  useDoc.getState().apply((d) => {
    d.nodes[shape].imageSrc = imageSrc
  })

/** The autosave writes the open drawing; the slot takes no text longer than `room`, so the largest pictures stay out. */
function slotIsWritten(room = Infinity): void {
  fillStorage((key, value) => key === AUTOSAVE_KEY && value.length > room)
  vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
}

/** The tab's own autosave steps aside, as it does when a workspace diagram takes the stage. */
const autosaveStepsAside = shutdownPersistence

describe('the slot keeps the drawing on the stage', () => {
  it('text for text, once no autosave of this tab is running: while one runs the slot is about to be written over', () => {
    edit('Order desk')
    slotIsWritten()
    expect(slotKeeps(openDocument())).toBe(false)
    autosaveStepsAside()
    expect(slotKeeps(openDocument())).toBe(true)
  })

  it('when it holds it without its largest pictures: the slim copy of a drawing is that drawing', () => {
    edit('Order desk')
    addImage(picture(40_000))
    addImage(picture(2000))
    slotIsWritten(20_000)
    expect(autosaveMeta()).toMatchObject({ withoutPictures: true })
    autosaveStepsAside()
    expect(slotKeeps(openDocument())).toBe(true)
  })
})

describe('the slot does not keep the drawing on the stage', () => {
  it('when the drawing was changed after its slim copy was written', () => {
    edit('Order desk')
    addImage(picture(40_000))
    slotIsWritten(20_000)
    autosaveStepsAside()
    edit('Drawn after the copy')
    expect(slotKeeps(openDocument())).toBe(false)
  })

  it('when a picture that its slim copy still has is another one on the stage', () => {
    edit('Order desk')
    addImage(picture(40_000))
    const small = addImage(picture(2000))
    slotIsWritten(20_000)
    autosaveStepsAside()
    givePicture(small, picture(2400))
    expect(slotKeeps(openDocument())).toBe(false)
  })

  it('when the slot holds a whole copy from before a picture came: only a copy that says it was written without pictures is read as one', () => {
    edit('Order desk')
    const shape = addImage()
    slotIsWritten()
    expect(autosaveMeta()).toMatchObject({ withoutPictures: false })
    autosaveStepsAside()
    givePicture(shape, picture(2000))
    expect(slotKeeps(openDocument())).toBe(false)
  })
})
