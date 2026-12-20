// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ExplanationBlock } from '../model/types'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { pictureHomes, PICTURES_MISSING } from './pictures'
import { autosaved, autosaveMeta, edit, fillStorage, leavePage, openDocument, recordToasts, showPage, visit } from './testing/app'

/*
 * The browser's copy of a drawing whose EXPLANATIONS hold pictures (the second home of a picture, beside a shape
 * of kind image): what does not fit is left out of the copy, the largest first, each block staying in its place;
 * what was left out is kept where there is room and given back after a reload. And, at the foot, of a drawing
 * whose STICKY NOTES hold pictures (the third home): each picture of a note is left out and given back in its
 * own place of the note's list.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** A browser's allowance for the copy, in characters: what `localStorage` holds for one site. */
const ROOM = 5_000_000
/** A picture of so many characters as it is embedded, filled with one letter so that each can be told from the others. */
const pictureOfSize = (characters: number, letter: string): string => `data:image/png;base64,iVBORw0KGgo${letter.repeat(characters - 33)}`
const picturesIn = (blocks: readonly ExplanationBlock[]): Array<string | undefined> => blocks.flatMap((block) => (block.block === 'picture' ? [block.src] : []))
/** Which pictures these are, in a few characters each: a failure then names the picture and does not print its megabyte. */
const told = (pictures: ReadonlyArray<string | undefined>): Array<string | undefined> => pictures.map((src) => (src === undefined ? undefined : `${src.at(-1)} of ${src.length}`))
/** The pictures of every explanation of a drawing, in their order; undefined where one is not there. */
const allPictures = (doc = openDocument()): Array<string | undefined> => Object.values(doc.explanations ?? {}).flatMap((one) => picturesIn(one.blocks))

/** Three shapes, each showing an explanation of its own with four pictures of about `characters`, every one a little longer than the last. */
function twelvePictures(characters: number): string[] {
  const made: string[] = []
  for (let shape = 0; shape < 3; shape++) {
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: `Shape ${shape + 1}` }] }]
    for (let n = 0; n < 4; n++) {
      const src = pictureOfSize(characters + made.length * 100, String.fromCharCode(66 + made.length))
      made.push(src)
      blocks.push({ block: 'picture', src, alt: `Picture ${made.length}` })
    }
    useDoc.getState().explain([edit(`Shape ${shape + 1}`)], [], { id: `x_${shape}`, blocks })
  }
  return made
}

/**
 * IndexedDB as far as the keeper of pictures asks it (./pictures.ts): values by key, answered in the next moment.
 * `stopKeeping` makes it take nothing more, as for a page that is left before what it wrote there has landed.
 */
function standInDatabase(): { stopKeeping: () => void } {
  const kept = new Map<string, unknown>()
  let keeping = true
  const soon = (run: () => void): void => void Promise.resolve().then(run)
  const answer = (result: unknown) => {
    const request: { result: unknown; onsuccess?: () => void } = { result }
    soon(() => request.onsuccess?.())
    return request
  }
  const store = {
    put: (value: unknown, key: string) => void (keeping && kept.set(key, structuredClone(value))),
    delete: (key: string) => void (keeping && kept.delete(key)),
    get: (key: string) => answer(kept.get(key)),
  }
  const database = {
    objectStoreNames: { contains: () => true },
    close: () => undefined,
    transaction: () => {
      const transaction: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store }
      soon(() => transaction.oncomplete?.())
      return transaction
    },
  }
  vi.stubGlobal('indexedDB', { open: () => answer(database) })
  return {
    stopKeeping: () => {
      keeping = false
    },
  }
}

/** Writes an explanation's blocks anew, as "Edit the explanation…" does for the shape that shows it. */
function rewrite(id: string, blocks: (was: ExplanationBlock[]) => ExplanationBlock[]): void {
  const doc = openDocument()
  const shape = Object.values(doc.nodes).find((node) => node.explainedBy === id)!
  useDoc.getState().explain([shape.id], [], { id, blocks: blocks(doc.explanations![id].blocks) })
}

/** Lets what the stand-in database answers "in the next moment" arrive. */
async function aMoment(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve()
}

/** Closes the app and opens it again, as a reload does: the store starts over and startup runs afresh. */
function reload(): void {
  leavePage()
  shutdownPersistence()
  useDoc.getState().setDocument(createDocument('Not loaded yet'))
  initPersistence()
}

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  showPage()
})

describe('the browser’s copy of a drawing whose explanations hold pictures', () => {
  it('twelve pictures of a megabyte each: the largest are left out of the copy, each block in its place, and after a reload all twelve are back whole', async () => {
    standInDatabase()
    initPersistence()
    const made = twelvePictures(1_000_000)
    fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    await aMoment()

    // Twelve megabytes do not fit in five: one, two, four, then eight of them are left out, the largest first.
    const stored = allPictures(autosaved()!)
    expect(stored).toHaveLength(12)
    expect(stored.map((src) => src !== undefined)).toEqual([true, true, true, true, false, false, false, false, false, false, false, false])
    expect(stored.slice(0, 4)).toEqual(made.slice(0, 4))
    expect(Object.values(autosaved()!.explanations ?? {}).map((one) => one.blocks.map((block) => block.block).join())).toEqual(Array.from({ length: 3 }, () => 'text,picture,picture,picture,picture'))
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: true })
    // The drawing on the stage keeps every picture, and nothing is said: what was left out is safely kept.
    expect(allPictures()).toEqual(made)
    expect(toasts.all).toEqual([])

    reload()
    // The drawing is back at once with the four that fitted; the eight follow a moment later, each in its own place.
    expect(allPictures().filter((src) => src !== undefined)).toHaveLength(4)
    await aMoment()
    expect(allPictures()).toEqual(made)
    expect(toasts.all).toEqual([])
    // Giving them back is no change of the drawing: nothing to undo, and it is as unsaved as it was.
    expect(useDoc.getState().past).toEqual([])
  })

  it('a page left the moment an edit moved an explanation’s blocks, before its pictures were kept anew: each picture is back in its own block', async () => {
    const database = standInDatabase()
    initPersistence()
    const made = twelvePictures(1_000_000)
    fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    await aMoment()

    // Two lines of words above the pictures of the last explanation, all four of which are kept outside the copy.
    const words: ExplanationBlock[] = [{ block: 'heading', runs: [{ text: 'Read this first' }] }, { block: 'text', runs: [{ text: 'A line of words.' }] }]
    rewrite('x_2', (was) => [...words, ...was])
    // The copy of the page that is left holds the edit; what it kept outside the copy is still the edit before.
    database.stopKeeping()
    reload()
    expect(openDocument().explanations?.x_2.blocks.slice(0, 2)).toEqual(words)
    await aMoment()
    expect(told(allPictures())).toEqual(told(made))
    expect(toasts.all).toEqual([])
  })

  it('a page left the moment an edit changed which pictures an explanation has: a picture is back in its own block or in none, and never under another’s words', async () => {
    const database = standInDatabase()
    initPersistence()
    const made = twelvePictures(1_000_000)
    fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    await aMoment()

    // The first picture of the last explanation goes: the three after it are each one block further up.
    rewrite('x_2', (was) => was.filter((block) => !(block.block === 'picture' && block.alt === 'Picture 9')))
    database.stopKeeping()
    reload()
    await aMoment()
    // The second explanation was not touched: its four are back. The edited one's are missing, and that is said.
    expect(told(picturesIn(openDocument().explanations!.x_1.blocks))).toEqual(told(made.slice(4, 8)))
    expect(told(picturesIn(openDocument().explanations!.x_2.blocks))).toEqual([undefined, undefined, undefined])
    expect(toasts.messages()).toEqual([PICTURES_MISSING])
  })

  it('a drawing whose pictures fit is stored whole', () => {
    initPersistence()
    const made = twelvePictures(10_000)
    fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(allPictures(autosaved()!)).toEqual(made)
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: false })
    expect(toasts.all).toEqual([])
  })

  it('says that pictures are missing where an explanation’s picture did not come back', () => {
    // A browser with nowhere else to keep them.
    initPersistence()
    twelvePictures(1_000_000)
    const full = fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(toasts.messages()).toEqual(['This diagram is too large to keep in the browser with its pictures. Save it to a file so you do not lose them.'])
    full.mockRestore()
    toasts.clear()

    reload()
    expect(allPictures().filter((src) => src === undefined)).toHaveLength(8)
    expect(toasts.messages()).toEqual([PICTURES_MISSING])
  })
})

describe('the places of a drawing where a picture lives', () => {
  it('are its image shapes and the pictures of its explanations, each under a name no other can have', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    doc.nodes.n_shot = createNode({ id: 'n_shot', kind: 'image', layerId, imageSrc: pictureOfSize(100, 'A') })
    doc.nodes.n_bare = createNode({ id: 'n_bare', kind: 'image', layerId })
    doc.nodes.n_box = { ...createNode({ id: 'n_box', layerId }), explainedBy: 'x_1' }
    doc.explanations = { x_1: { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Words' }] }, { block: 'picture', src: pictureOfSize(200, 'B'), alt: 'One' }, { block: 'picture', alt: 'Gone' }] } }
    const homes = [...pictureHomes(doc)]
    expect(homes.map(({ key, empty, picture }) => ({ key, empty, characters: picture?.length }))).toEqual([
      { key: '\nn_shot', empty: false, characters: 100 },
      { key: '\nn_bare', empty: true, characters: undefined },
      // The explanation, which of its pictures it is, and what it shows: three line breaks, where a shape's key has one.
      { key: '\nx_1\n1 of 2\nOne', empty: false, characters: 200 },
      { key: '\nx_1\n2 of 2\nGone', empty: true, characters: undefined },
    ])
    // Whoever reads such a key as a shape's (the diagram before the first break, the shape after it) finds no shape.
    for (const { key } of homes.slice(2)) expect(Object.hasOwn(doc.nodes, key.slice(key.indexOf('\n') + 1))).toBe(false)
  })

  it('a picture of an explanation keeps its name whatever words are written around it, and has another once the explanation’s pictures are others', () => {
    const one = pictureOfSize(200, 'B')
    const words: ExplanationBlock = { block: 'text', runs: [{ text: 'Words' }] }
    /** The name of the picture an explanation of these blocks came without. */
    const leftOut = (blocks: ExplanationBlock[]): string[] => {
      const doc = createDocument()
      doc.explanations = { x_1: { id: 'x_1', blocks } }
      return [...pictureHomes(doc)].filter((home) => home.empty).map((home) => home.key)
    }
    const kept = leftOut([words, { block: 'picture', src: one, alt: 'One' }, { block: 'picture', alt: 'Two' }])
    expect(kept).toEqual(['\nx_1\n2 of 2\nTwo'])
    // Words above, between and below, and none at all: the picture is the second of two that shows "Two".
    const sameWithOtherWords: ExplanationBlock[][] = [
      [{ block: 'heading', runs: [{ text: 'A heading' }] }, words, { block: 'picture', src: one, alt: 'One' }, { block: 'picture', alt: 'Two' }],
      [{ block: 'picture', src: one, alt: 'One' }, words, { block: 'picture', alt: 'Two' }, words],
      [{ block: 'picture', src: one, alt: 'One' }, { block: 'picture', alt: 'Two' }],
    ]
    for (const blocks of sameWithOtherWords) expect(leftOut(blocks), JSON.stringify(blocks).slice(0, 80)).toEqual(kept)
    // Moved before the other, alone, one of three, or showing something else: what was kept as "Two" is not asked for.
    const otherPictures: ExplanationBlock[][] = [
      [words, { block: 'picture', alt: 'Two' }, { block: 'picture', src: one, alt: 'One' }],
      [words, { block: 'picture', alt: 'Two' }],
      [words, { block: 'picture', src: one, alt: 'One' }, { block: 'picture', alt: 'Two' }, { block: 'picture', src: one, alt: 'Three' }],
      [words, { block: 'picture', src: one, alt: 'One' }, { block: 'picture', alt: 'Two, as it is now' }],
    ]
    for (const blocks of otherPictures) expect(leftOut(blocks), JSON.stringify(blocks).slice(0, 80)).not.toEqual(kept)
  })

  it('take what a file may hold in that place, and nothing else', () => {
    const doc = createDocument()
    doc.nodes.n_bare = createNode({ id: 'n_bare', kind: 'image', layerId: doc.layers[0].id })
    doc.explanations = { x_1: { id: 'x_1', blocks: [{ block: 'picture', alt: 'Gone' }] } }
    const [shape, block] = [...pictureHomes(doc)]
    const svg = 'data:image/svg+xml;base64,PHN2Zy8+'
    expect(shape.accepts(svg)).toBe(true)
    expect(block.accepts(svg)).toBe(false)
    for (const home of [shape, block]) {
      expect(home.accepts('https://tracker.example/pixel.png')).toBe(false)
      expect(home.accepts(7)).toBe(false)
      expect(home.accepts(pictureOfSize(100, 'A'))).toBe(true)
    }
    block.put(pictureOfSize(100, 'A'))
    expect(doc.explanations.x_1.blocks).toEqual([{ block: 'picture', alt: 'Gone', src: pictureOfSize(100, 'A') }])
    block.clear()
    expect(doc.explanations.x_1.blocks).toEqual([{ block: 'picture', alt: 'Gone' }])
  })
})

describe('the browser’s copy of a drawing whose sticky notes hold pictures', () => {
  /** A sticky note that reads as Markdown on the stage, with these pictures, each named by a line unless `named` says which. */
  function noteWith(pictures: string[], named: number[] = pictures.map((_, n) => n + 1)): string {
    const id = edit('Gate')
    useDoc.getState().apply((d) => {
      Object.assign(d.nodes[id], { kind: 'note', labelAs: 'markdown', pictures, label: ['# Gate', ...named.map((n) => `![view ${n}](picture ${n})`)].join('\n\n') })
      delete d.nodes[id].concept
    })
    return id
  }
  const fourOf = (characters: number): string[] => [0, 1, 2, 3].map((n) => pictureOfSize(characters + n * 100, String.fromCharCode(66 + n)))
  /** Which pictures a note's list holds, in a few characters each. */
  const listed = (id: string, doc = openDocument()): string[] => doc.nodes[id].pictures!.map((src) => (src === '' ? 'gone' : `${src.at(-1)} of ${src.length}`))
  const WHOLE = ['B of 1490000', 'C of 1490100', 'D of 1490200', 'E of 1490300']
  const WITHOUT_THE_LARGEST = [...WHOLE.slice(0, 3), 'gone']

  it('four pictures of a megabyte and a half on one note: the largest are left out of the copy, each place kept, and after a reload all four are back whole', async () => {
    standInDatabase()
    initPersistence()
    const made = fourOf(1_490_000)
    const id = noteWith(made)
    fillStorage((_key, value) => value.length > ROOM)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    await aMoment()

    // Six megabytes do not fit in five: one is left out, the largest, and its place in the list stays.
    expect(listed(id, autosaved()!)).toEqual(WITHOUT_THE_LARGEST)
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: true })
    expect(listed(id)).toEqual(WHOLE)
    expect(toasts.all).toEqual([])

    reload()
    expect(listed(id)).toEqual(WITHOUT_THE_LARGEST)
    await aMoment()
    expect(openDocument().nodes[id].pictures).toEqual(made)
    expect(toasts.all).toEqual([])
    expect(useDoc.getState().past).toEqual([])
  })

  it('a note whose picture is gone while a line still names it misses that picture; one that no line names misses none', () => {
    const doc = createDocument()
    const note = (id: string, label: string) => ({ ...createNode({ id, kind: 'note', layerId: doc.layers[0].id, label }), labelAs: 'markdown' as const, pictures: [pictureOfSize(100, 'A'), ''] })
    doc.nodes.n_named = note('n_named', '![one](picture 1)\n\n![two](picture 2)')
    doc.nodes.n_taken = note('n_taken', '![one](picture 1)')
    doc.nodes.n_plain = { ...createNode({ id: 'n_plain', kind: 'note', layerId: doc.layers[0].id, label: 'Plain' }), pictures: [pictureOfSize(100, 'A')] }
    const homes = [...pictureHomes(doc)]
    expect(homes.map((home) => [home.key, home.empty])).toEqual([
      ['\nn_named\n1', false],
      ['\nn_named\n2', true],
      ['\nn_taken\n1', false],
    ])
  })

  it('take what a file may hold in that place, and nothing else, and leave a picture that is taken out in its place', () => {
    const doc = createDocument()
    doc.nodes.n_note = { ...createNode({ id: 'n_note', kind: 'note', layerId: doc.layers[0].id, label: '![one](picture 1)\n\n![two](picture 2)' }), labelAs: 'markdown', pictures: ['', pictureOfSize(120, 'B')] }
    const [first, second] = [...pictureHomes(doc)]
    for (const refused of ['data:image/svg+xml;base64,PHN2Zy8+', 'https://tracker.example/pixel.png', 7, pictureOfSize(1_500_001, 'A')]) expect(first.accepts(refused)).toBe(false)
    expect(first.accepts(pictureOfSize(100, 'A'))).toBe(true)
    first.put(pictureOfSize(100, 'A'))
    second.clear()
    expect(doc.nodes.n_note.pictures).toEqual([pictureOfSize(100, 'A'), ''])
  })
})
