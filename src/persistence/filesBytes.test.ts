// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS, mostFileBytes, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { openDocumentFromFile, saveDocumentToFile } from './files'
import { initPersistence, shutdownPersistence } from './index'
import { catchDownloads, edit, jsonFile, labels, openDocument, recordToasts, removePickers, showPage, visit } from './testing/app'
import type { Download } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * A drawing file in bytes. A drawing is held to a count of characters, and a letter beyond ASCII is two to four
 * bytes of its file: three bytes a character at the most. The app asks the size of a file before it reads it and
 * opens one of three bytes a character of that bound, so it opens every file that Save writes; a file of more
 * bytes holds more characters than a drawing may, whatever its letters. Most rows lower the bound to the
 * drawing, in memory; the last two save a drawing at the bound as it is.
 */

const NAME = 'A drawing near the bound'
const FILE = `${NAME}.superglass.json`
const REAL = LIMITS.text
/** What the row at the bound as it is leaves to the name of the drawing, in characters. */
const SPARE = 40
const bound = (most: number): void => {
  ;(LIMITS as { text: number }).text = most
}

/** A letter of so many bytes in a file, each written from its number. */
const LETTERS: ReadonlyArray<[bytes: number, letter: string]> = [
  [1, 'n'],
  [2, String.fromCodePoint(0xe9)],
  [3, String.fromCodePoint(0x4e2d)],
  [4, String.fromCodePoint(0x1f600)],
]
const THREE = LETTERS[2][1]

const TOO_MANY_CHARACTERS =
  /^This drawing is too long to be saved as one file: its file would be (more than )?[\d,]+ characters long, and a drawing file holds [\d,]+ at the most, so nothing was saved\. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing\.$/
const TOO_LARGE_TO_OPEN = `Could not open “${FILE}”. This is too large to be a Superglass diagram.`

/** The bytes of a text as a file holds it. */
const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** The one look at the first bytes of a file, which tell what it is before its size is asked. */
const HEAD = 1

/** How often a file was read since, by any of its ways. */
function readsOf(file: File): () => number {
  const ways = (['text', 'arrayBuffer', 'stream', 'slice', 'bytes'] as const).filter((way) => typeof (file as unknown as Record<string, unknown>)[way] === 'function')
  const asked = ways.map((way) => vi.spyOn(file as unknown as Record<string, () => unknown>, way))
  expect(ways).toContain('text')
  return () => asked.reduce((sum, way) => sum + way.mock.calls.length, 0)
}

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]

/** Puts a drawing on the stage under the name of these rows, and changes it, so that it is not saved. */
function open(doc: ArchDocument): ArchDocument {
  doc.name = NAME
  useDoc.getState().setDocument(doc)
  edit('One more')
  return openDocument()
}

/** The drawing with more shapes of plain letters, so many that its file grows by exactly `room` characters, which are as many bytes. */
function filledBy(doc: ArchDocument, room: number): ArchDocument {
  const each = serializeDocument(shapesNamed(3, '')).length - serializeDocument(shapesNamed(2, '')).length
  const more = Math.ceil(room / (each + LIMITS.label))
  if (room < more * each) throw new Error(`No shapes fill ${room} characters: one takes ${each} with no name.`)
  const first = Object.keys(doc.nodes).length
  let left = room
  for (let at = 0; at < more; at++) {
    const letters = Math.min(LIMITS.label, left - (more - at) * each)
    left -= each + letters
    const place = first + at
    const node = createNode({ id: `s${10_000 + place}`, layerId: doc.layers[0].id, x: 100_000 + (place % 1_000) * 400, z: 100_000 + Math.floor(place / 1_000) * 400, label: 'n'.repeat(letters) })
    doc.nodes[node.id] = node
  }
  return doc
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
  bound(REAL)
  shutdownPersistence()
  toasts.stop()
  removePickers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('a drawing file in bytes', () => {
  it('holds a file to three bytes a character of the bound, and no text within the characters is more bytes', () => {
    expect(mostFileBytes(LIMITS.text)).toBe(314_572_800)
    const [first, second] = [LETTERS[3][1].charAt(0), LETTERS[3][1].charAt(1)]
    // Half of a pair that stands alone is written into a file as a mark of three bytes.
    for (const text of [...LETTERS.map(([, letter]) => letter.repeat(1_000)), first.repeat(1_000), second.repeat(1_000), `${second}${first}`.repeat(500)]) {
      expect(bytesOf(text)).toBeLessThanOrEqual(mostFileBytes(text.length))
    }
    expect(bytesOf(THREE.repeat(1_000))).toBe(mostFileBytes(1_000))
  })

  for (const [each, letter] of LETTERS) {
    it(`saves a drawing of letters of ${each} ${each === 1 ? 'byte' : 'bytes'} that fills the bound of characters, and opens its file again`, async () => {
      const doc = open(shapesNamed(3, letter.repeat(40)))
      const text = serializeDocument(doc)
      const bytes = bytesOf(text)

      // One character over the bound it is not saved, as before: the characters are what a drawing file is held to.
      bound(text.length - 1)
      expect(await saveDocumentToFile()).toBe('cancelled')
      expect(toasts.all).toEqual([expect.objectContaining({ message: expect.stringMatching(TOO_MANY_CHARACTERS), tone: 'error' })])
      expect(downloads).toEqual([])
      toasts.clear()

      bound(text.length)
      expect(await saveDocumentToFile()).toBe('downloaded')

      expect(toasts.all).toEqual([expect.objectContaining({ message: `Downloaded “${FILE}”.`, tone: 'success' })])
      expect(useDoc.getState().dirty).toBe(false)
      expect(downloads).toHaveLength(1)
      const file = jsonFile(FILE, await downloads[0].text())
      // The file is more bytes than the bound of characters wherever a letter is more than one.
      expect([file.size, file.size > LIMITS.text, file.size <= mostFileBytes(LIMITS.text)]).toEqual([bytes, each > 1, true])
      const reads = readsOf(file)
      useDoc.getState().setDocument(shapesNamed(0))
      expect(await openDocumentFromFile(file)).toBe(true)
      expect(reads()).toBe(HEAD + 1)
      expect(labels().sort()).toEqual([letter.repeat(40), letter.repeat(40), letter.repeat(40), 'One more'].sort())
    })
  }

  it('refuses a file of more than three bytes a character of the bound before more than its first bytes are read', async () => {
    bound(2_000)
    const file = jsonFile(FILE, THREE.repeat(2_001))
    expect(file.size).toBe(mostFileBytes(LIMITS.text) + 3)
    const reads = readsOf(file)

    expect(await openDocumentFromFile(file)).toBe(false)

    expect(reads()).toBe(HEAD)
    expect(toasts.messages()).toEqual([TOO_LARGE_TO_OPEN])
  })

  it('reads a file of exactly three bytes a character of the bound', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    bound(2_000)
    const file = jsonFile(FILE, THREE.repeat(2_000))
    expect(file.size).toBe(mostFileBytes(LIMITS.text))
    const reads = readsOf(file)

    // It is read, and is no drawing: it is not said to be too large.
    expect(await openDocumentFromFile(file)).toBe(false)

    expect(reads()).toBe(HEAD + 1)
    expect(toasts.messages()).toHaveLength(1)
    expect(toasts.messages()[0]).not.toMatch(/too large/)
  })

  it('refuses a file of more characters than the bound that is within three bytes a character once it is read, in the same words', async () => {
    for (const text of [' '.repeat(2_001), `${THREE.repeat(1_999)}  `]) {
      bound(2_000)
      const file = jsonFile(FILE, text)
      expect([file.size > LIMITS.text, file.size <= mostFileBytes(LIMITS.text)]).toEqual([true, true])
      const reads = readsOf(file)
      toasts.clear()

      expect(await openDocumentFromFile(file)).toBe(false)

      expect(reads()).toBe(HEAD + 1)
      expect(toasts.messages()).toEqual([TOO_LARGE_TO_OPEN])
    }
  })

  it('saves a drawing of 4,000 shapes named in 10,000 letters of three bytes at the bound as it is, a file of more bytes than the bound of characters, and opens it again', { timeout: 180_000 }, async () => {
    open(shapesNamed(4_000, THREE.repeat(LIMITS.label)))

    expect(await saveDocumentToFile()).toBe('downloaded')

    expect(useDoc.getState().dirty).toBe(false)
    const text = await downloads[0].text()
    expect(text.length).toBeLessThan(104_857_600)
    const file = jsonFile(FILE, text)
    expect(file.size).toBeGreaterThan(121_000_000)
    expect(file.size).toBe(text.length + 2 * 4_000 * LIMITS.label)
    useDoc.getState().setDocument(shapesNamed(0))
    expect(await openDocumentFromFile(file)).toBe(true)
    expect(Object.keys(openDocument().nodes)).toHaveLength(4_001)
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”.`, `Opened “${FILE}”.`])
  })

  it('saves a drawing of plain letters that fills the bound of characters as it is', { timeout: 180_000 }, async () => {
    const [none, one] = [serializeDocument(open(shapesNamed(0))).length, serializeDocument(open(shapesNamed(1))).length]
    const shapes = Math.floor((REAL - none) / (one - none)) - 1
    const doc = shapesNamed(shapes)
    filledBy(doc, REAL - none - shapes * (one - none) - SPARE)
    open(doc)
    const room = REAL - serializeDocument(openDocument()).length
    expect(room).toBeGreaterThan(0)
    expect(room).toBeLessThan(LIMITS.name - NAME.length)
    useDoc.getState().renameDocument(NAME + 'x'.repeat(room))

    expect(await saveDocumentToFile()).toBe('downloaded')

    const text = await downloads[0].text()
    expect([text.length, bytesOf(text)]).toEqual([104_857_600, 104_857_600])
    expect(toasts.all.at(-1)).toEqual(expect.objectContaining({ tone: 'success' }))
    expect(useDoc.getState().dirty).toBe(false)
  })
})
