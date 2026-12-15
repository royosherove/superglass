// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import type { WrittenTooLong } from '../model/validate'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { blockStorage, edit, fillStorage, recordToasts, showPage, visit } from './testing/app'

/*
 * A drawing that the browser cannot keep and that Save would refuse: the message advises no save, and says what
 * Save would say. The drawings are small: the question of how long a file would be is told what to answer, and
 * counts how often it is asked.
 */

const question = vi.hoisted(() => ({ answers: undefined as WrittenTooLong | undefined, asked: 0 }))

vi.mock('../model/validate', async (original) => {
  const real = await original<typeof import('../model/validate')>()
  const writtenTooLong = (doc: ArchDocument): WrittenTooLong | undefined => {
    question.asked++
    return question.answers ?? real.writtenTooLong(doc)
  }
  return { ...real, writtenTooLong }
})

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

const FOUND: WrittenTooLong = { characters: 106_485_905, moreThan: false }
const LARGEST: WrittenTooLong = { characters: Number.MAX_SAFE_INTEGER, moreThan: true }
const ALSO_TOO_LONG =
  'It is also too long to be saved as one file: its file would be 106,485,905 characters long, and a drawing file holds 104,857,600 at the most. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.'

/** Several changes, each written to the browser in its turn. */
function changes(): void {
  for (let i = 0; i < 4; i++) {
    edit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
  }
}

/** Each trouble of the browser by what brings it about, with the sentence that names it. */
const TROUBLES: Array<[first: string, brought: () => void]> = [
  ['This diagram is too large to keep in the browser.', () => void fillStorage()],
  ['This browser is not letting Superglass keep your work between visits.', () => blockStorage()],
  [
    'This diagram is too large to keep in the browser with its pictures.',
    () => {
      const { doc } = useDoc.getState()
      const image = createNode({ id: 'n_shot', kind: 'image', layerId: doc.layers[0].id, label: 'Screenshot', imageSrc: `data:image/png;base64,${'A'.repeat(40_000)}` })
      useDoc.getState().apply((d) => {
        d.nodes[image.id] = image
      })
      fillStorage((_key, value) => value.length > 20_000)
    },
  ],
]

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  toasts = recordToasts()
  question.answers = undefined
  question.asked = 0
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('a drawing that the browser cannot keep and that Save would refuse', () => {
  it.each(TROUBLES)('"%s" is followed by what Save would say and by no advice to save, once however many changes follow', (first, brought) => {
    initPersistence()
    question.answers = FOUND
    brought()
    changes()
    expect(toasts.all).toEqual([expect.objectContaining({ message: `${first} ${ALSO_TOO_LONG}`, tone: 'error' })])
  })

  it.each(TROUBLES)('"%s" and what follows it are 400 letters at the most at the largest figures', (_first, brought) => {
    initPersistence()
    question.answers = LARGEST
    brought()
    changes()
    expect(toasts.messages().map((message) => [message.length <= 400, message.includes('more than 9,007,199,254,740,991 characters long')])).toEqual([[true, true]])
  })

  it.each(TROUBLES)('"%s" advises a save where Save takes the drawing, and the length is asked once for the message', (first, brought) => {
    initPersistence()
    brought()
    changes()
    expect(toasts.messages().map((message) => [message.startsWith(`${first} Save it to a file`), message.includes('too long')])).toEqual([[true, false]])
    expect(question.asked).toBe(1)
  })

  it('is never asked how long its file would be while the browser keeps it', () => {
    initPersistence()
    question.answers = FOUND
    changes()
    expect([toasts.all, question.asked]).toEqual([[], 0])
  })
})
