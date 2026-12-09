// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { forgetRecent, initPersistence, openFromFile, pausePersistence, shutdownPersistence, startNewDocument } from './index'
import { noteWorkspaceDiagram, noteWorkspaceLeft } from './opened'
import { listOfOtherWords, removeListed } from './otherWords'
import { clearRecentList, openRecentRow, recentRows } from './recentList'
import type { RecentRow } from './recentList'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, browserKey, PREVIOUS_KEY, PREVIOUS_META_KEY, RECENT_KEY, recentKey } from './storage'
import { diagram, edit, jsonFile, labels, openDocument, recordToasts, showPage, storageContents, visit } from './testing/app'

/*
 * A browser that holds keys of two words of the declaration: the newer word is in use, and File, Recent diagrams
 * also lists the drawings that lie under the other word's keys. A person opens one by a press; the app carries,
 * rewrites and removes nothing of the other word but the one key of a row that a person clears. The two words
 * are taken from the declaration, so these rows hold whichever of them is written.
 */

/** The stand-in examples, and one whose document goes by the name the examples list it under, as the real ones do. */
vi.mock('../samples', async () => {
  const { diagram, fakeSamplesModule } = await import('./testing/app')
  const fake = fakeSamplesModule()
  return {
    ...fake,
    SAMPLES: [...fake.SAMPLES, { id: 'pipeline', name: 'Event pipeline', description: 'A third example.' }],
    loadSample: (id: string) => (id === 'pipeline' ? diagram('Event pipeline') : fake.loadSample(id)),
  }
})

/** The ids under which a reopened drawing asks for the pictures that its kept text is without: jsdom has no database to ask. */
const picturesAskedUnder = vi.hoisted((): string[] => [])
vi.mock('./pictures', async (original) => ({
  ...(await original<typeof import('./pictures')>()),
  restorePictures: (documentId: string, _whenMissing: () => void, keptUnder: string = documentId) => void picturesAskedUnder.push(keptUnder),
}))

/** What a key begins with under the word in use and under the other word: where keys of both lie, the first that is read is in use. */
const [IN_USE, OTHER] = TECH.browserPrefix.read
/** What a key begins with as it is declared. */
const DECLARED = TECH.browserPrefix.written
/** How the name of a drawing's file ends. */
const END = TECH.drawing.written

/** The key under which a word holds a key of the app. */
const under = (word: string, key: string): string => `${word}${key.slice(DECLARED.length)}`

/** A drawing with a shape of its own, by which a test tells which copy of it is on the stage. */
function drawing(name: string, id: string, shape = name): ArchDocument {
  const doc = { ...diagram(name), id }
  doc.nodes.n_api.label = shape
  return doc
}
const textOf = (doc: ArchDocument): string => serializeDocument(doc, { compact: true })

const KEPT = drawing('Earlier in hand', 'd_earlier_kept')
const NEVER_SAVED = drawing('Earlier unsaved', 'd_earlier_unsaved')
const SAVED = drawing('Earlier saved', 'd_earlier_saved')
const PREVIOUS = drawing('Earlier previous', 'd_earlier_previous')

/** A row of a word's recent diagrams, as a copy of the app on that word wrote it. */
interface Listed {
  doc: ArchDocument
  unsaved: boolean
  keptAt: number
  withoutPictures?: true
  picturesOf?: string
}

/** What a copy of the app keeps of drawings. */
interface Keeps {
  /** Its kept drawing, with the facts beside it. */
  slot?: { doc: ArchDocument; dirty: boolean; withoutPictures?: true }
  /** The rows of its recent diagrams, each with its text. */
  rows?: Listed[]
  /** Its previous drawing, never saved. */
  previous?: ArchDocument
}

/** Lays under a word what a copy of the app on that word keeps, and answers every key that it laid with what the key holds. */
function keeps(word: string, { slot, rows = [], previous }: Keeps): Record<string, string> {
  const laid: Record<string, string> = {}
  if (slot) {
    laid[under(word, AUTOSAVE_KEY)] = textOf(slot.doc)
    laid[under(word, AUTOSAVE_META_KEY)] = JSON.stringify({ dirty: slot.dirty, withoutPictures: slot.withoutPictures === true, id: slot.doc.id, rev: 'earlier-tab:1' })
  }
  if (rows.length > 0) laid[under(word, RECENT_KEY)] = JSON.stringify(rows.map(({ doc, ...facts }) => ({ id: doc.id, name: doc.name, ...facts, key: under(word, recentKey(doc.id)) })))
  for (const { doc } of rows) laid[under(word, recentKey(doc.id))] = textOf(doc)
  if (previous) {
    laid[under(word, PREVIOUS_KEY)] = textOf(previous)
    laid[under(word, PREVIOUS_META_KEY)] = '{"unsaved":true}'
  }
  for (const [key, value] of Object.entries(laid)) localStorage.setItem(key, value)
  return laid
}

/** A time of the day of these rows, for a row that says when its drawing was put away. */
const at = (hour: number, minute: number): number => new Date(2026, 10, 24, hour, minute).getTime()

/** What the other word keeps in most of these rows: a drawing in hand, two recent diagrams and a previous one. */
const EARLIER: Keeps = {
  slot: { doc: KEPT, dirty: true },
  rows: [
    { doc: NEVER_SAVED, unsaved: true, keptAt: at(11, 50) },
    { doc: SAVED, unsaved: false, keptAt: at(11, 40) },
  ],
  previous: PREVIOUS,
}

/** A page starts in a browser where the other word keeps these drawings. Answers every key of the other word with what it holds. */
function startBeside(earlier: Keeps): Record<string, string> {
  const laid = keeps(OTHER, earlier)
  initPersistence()
  return laid
}

/** The keys that begin with the other word, each with what it holds now. */
const underTheOtherWord = (): Record<string, string> => Object.fromEntries(Object.entries(storageContents()).filter(([key]) => key.startsWith(OTHER)))

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
  picturesAskedUnder.length = 0
  // What puts the browser on the newer word: one key of it.
  localStorage.setItem(under(IN_USE, browserKey('names')), 'on')
  visit()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  noteWorkspaceLeft()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** The list as a person reads it: each row's place among the commands, its name and its second line. */
const said = (): Array<[number | null, string, string]> => recentRows().map((row) => [row.slot, row.name, row.detail])

/** The second line of each row that goes by a name. */
const saidOf = (name: string): string[] => recentRows().filter((row) => row.name === name).map((row) => row.detail)

const rowOf = (name: string): RecentRow => {
  const row = recentRows().find((candidate) => candidate.name === name && candidate.slot !== null)
  if (!row) throw new Error(`No row that opens "${name}": ${JSON.stringify(said())}`)
  return row
}

/** No workspace is asked for in a test that has none. */
const noWorkspace = async (): Promise<boolean> => {
  throw new Error('No workspace diagram was to be opened.')
}

const choose = (name: string): Promise<void> => openRecentRow(rowOf(name), noWorkspace)

/** "Open diagram" of a file that holds `doc`, in a browser that hands out no handle. */
const openFileOf = (doc: ArchDocument): Promise<void> => openFromFile(jsonFile(`${doc.name}${END}`, serializeDocument(doc)))

describe('File, Recent diagrams in a browser that holds keys of two words', () => {
  it('File, Recent diagrams lists what the other word’s keys hold of drawings behind the stage’s row, each once and each said as a kept copy is: the rows of its recent diagrams with their times, then its kept drawing and its previous drawing, which have none', () => {
    startBeside(EARLIER)
    expect(said()).toEqual([
      [null, 'Welcome example', 'in this browser · open now'],
      [1, 'Earlier unsaved', 'not saved · 11:50'],
      [2, 'Earlier saved', 'in this browser · 11:40'],
      [3, 'Earlier in hand', 'not saved'],
      [4, 'Earlier previous', 'not saved'],
    ])
  })

  it('a press on a row of another word puts its drawing on the stage, read where it lies: every key of the other word holds what it held, and the next save lays the drawing under the word in use', async () => {
    const laid = startBeside(EARLIER)
    await choose('Earlier unsaved')
    expect(openDocument()).toMatchObject({ id: NEVER_SAVED.id, name: 'Earlier unsaved' })
    expect(toasts.messages().at(-1)).toMatch(/^Reopened "Earlier unsaved"\./)
    expect(underTheOtherWord()).toEqual(laid)
    pause()
    expect(localStorage.getItem(under(IN_USE, AUTOSAVE_KEY))).toContain(`"id":"${NEVER_SAVED.id}"`)
    expect(underTheOtherWord()).toEqual(laid)
  })

  it('one drawing has one row among the copies that this browser keeps: a row of another word is left out while its drawing is on the list’s own, on the stage with no file behind it or in the row of the browser’s one kept drawing, and stands again, as the other word’s key holds it, once none of them holds it', async () => {
    startBeside(EARLIER)
    expect(saidOf('Earlier unsaved')).toEqual(['not saved · 11:50'])

    // On the stage with no file behind it: the open row alone.
    await choose('Earlier unsaved')
    expect(saidOf('Earlier unsaved')).toEqual(['not saved · open now'])

    // On the list's own, with a change that the other word's key does not hold.
    edit('Added under the word in use')
    startNewDocument()
    expect(saidOf('Earlier unsaved')).toEqual(['not saved · just now'])

    // None of them holds it: the row is the other word's again, and opens the drawing as that key holds it.
    forgetRecent(NEVER_SAVED.id)
    expect(saidOf('Earlier unsaved')).toEqual(['not saved · 11:50'])
    await choose('Earlier unsaved')
    expect(labels()).not.toContain('Added under the word in use')

    // In the row of the browser's one kept drawing: the tab goes on to a diagram of the workspace.
    pause()
    const line = diagram('Line in the workspace')
    pausePersistence()
    noteWorkspaceDiagram(line.id, line.name, 'line', () => {})
    useDoc.getState().setDocument(line)
    expect(recentRows().filter((row) => row.name === 'Earlier unsaved').map((row) => row.key)).toEqual(['slot'])
  })

  it('work that was never saved under another word is a row beside the open row where the stage’s drawing lives in a file: the file and the work that was never saved to it are two things', async () => {
    startBeside(EARLIER)
    await openFileOf(NEVER_SAVED)
    expect(said().slice(0, 3)).toEqual([
      [null, 'Earlier unsaved', `Earlier unsaved${END} · open now`],
      [1, 'Welcome example', 'in this browser · just now'],
      [2, 'Earlier unsaved', 'not saved · 11:50'],
    ])
    // A copy with nothing of its own is no second row beside its file.
    await openFileOf(SAVED)
    expect(saidOf('Earlier saved')).toEqual([`Earlier saved${END} · open now`])
  })

  it.each<[which: string, slotIsDirty: boolean, detail: string, opens: string]>([
    ['the row of its recent diagrams, which alone was never saved', false, 'not saved · 11:50', 'Put away with work of its own'],
    ['its kept drawing, where both were never saved', true, 'not saved', 'In hand'],
  ])(
    'of two copies of one drawing under another word the one with work that was never saved is the row; of two alike, that word’s kept drawing: %s',
    async (_, slotIsDirty, detail, opens) => {
      startBeside({
        slot: { doc: drawing('Twice', 'd_twice', 'In hand'), dirty: slotIsDirty },
        rows: [{ doc: drawing('Twice', 'd_twice', 'Put away with work of its own'), unsaved: true, keptAt: at(11, 50) }],
      })
      expect(saidOf('Twice')).toEqual([detail])
      await choose('Twice')
      expect(labels()).toContain(opens)
    },
  )

  it('Clear this list takes a row of another word that can be had again off by the key that it names, and that key alone, also one that a row of the list’s own stood before: that word’s index, the facts beside its slot, its other texts and its work that was never saved are as they were, and so is a row that was never saved when it is asked to be removed by its id', async () => {
    const example = diagram('Event pipeline')
    const filed = drawing('Earlier in a file', 'd_earlier_filed')
    const laid = startBeside({ ...EARLIER, rows: [...(EARLIER.rows ?? []), { doc: example, unsaved: false, keptAt: at(11, 30) }, { doc: filed, unsaved: false, keptAt: at(11, 35) }] })
    // The file's drawing is put away: the list's own holds a copy of it, and the other word's row of it is left out.
    await openFileOf(filed)
    startNewDocument()
    expect(saidOf('Earlier in a file')).toEqual([`copy of Earlier in a file${END} · just now`])
    expect(saidOf('Event pipeline')).toEqual(['example · 11:30'])

    clearRecentList()

    expect(toasts.messages().at(-1)).toBe('The list of recent diagrams is cleared. Work that was never saved to a file stays.')
    const { [under(OTHER, recentKey(example.id))]: _example, [under(OTHER, recentKey(filed.id))]: _filed, ...stays } = laid
    expect(underTheOtherWord()).toEqual(stays)
    expect(said().map(([, name, detail]) => [name, detail])).toEqual([
      ['Welcome example', 'in this browser · just now'],
      ['Earlier unsaved', 'not saved · 11:50'],
      ['Earlier saved', 'in this browser · 11:40'],
      ['Earlier in hand', 'not saved'],
      ['Earlier previous', 'not saved'],
    ])

    for (const neverSaved of [NEVER_SAVED, KEPT, PREVIOUS]) removeListed(neverSaved.id)
    expect(underTheOtherWord()).toEqual(stays)
  })

  it('a row of another word whose text is gone is not listed, and a press on one whose text went meanwhile says that the diagram is no longer among the recent ones', async () => {
    const gone = drawing('Earlier and gone', 'd_earlier_gone')
    startBeside({ rows: [{ doc: gone, unsaved: true, keptAt: at(11, 55) }, ...(EARLIER.rows ?? [])] })
    localStorage.removeItem(under(OTHER, recentKey(gone.id)))
    expect(said().map(([, name]) => name)).toEqual(['Welcome example', 'Earlier unsaved', 'Earlier saved'])

    const row = rowOf('Earlier saved')
    localStorage.removeItem(under(OTHER, recentKey(SAVED.id)))
    await openRecentRow(row, noWorkspace)
    expect(toasts.messages()).toEqual(['That diagram is no longer among the recent ones.'])
    expect(openDocument().name).toBe('Welcome example')
  })

  it.each<[which: string, earlier: Keeps, asksUnder: string]>([
    ['a row of its recent diagrams that began as a version of another drawing', { rows: [{ doc: SAVED, unsaved: true, keptAt: at(11, 40), withoutPictures: true, picturesOf: 'd_first_version' }] }, 'd_first_version'],
    ['a row of its recent diagrams', { rows: [{ doc: SAVED, unsaved: true, keptAt: at(11, 40), withoutPictures: true }] }, SAVED.id],
    ['its kept drawing', { slot: { doc: SAVED, dirty: true, withoutPictures: true } }, SAVED.id],
  ])('a drawing of another word that was kept without its largest pictures asks for them under the id that its row names: %s', async (_, earlier, asksUnder) => {
    startBeside(earlier)
    await choose('Earlier saved')
    expect(picturesAskedUnder).toEqual([asksUnder])
  })

  it.each<[which: string, arrange: () => void]>([
    ['the word in use alone', () => initPersistence()],
    [
      'the other word alone',
      () => {
        localStorage.clear()
        startBeside(EARLIER)
      },
    ],
    [
      'two words, in a session that keeps nothing',
      () => {
        visit('?sample=tiny')
        startBeside(EARLIER)
      },
    ],
  ])('a browser that holds keys of one word, and a session that keeps nothing, list nothing of another word and read no value for the asking: %s', (_, arrange) => {
    arrange()
    const reads = vi.spyOn(Storage.prototype, 'getItem')
    expect(listOfOtherWords()).toEqual([])
    expect(reads).not.toHaveBeenCalled()
  })
})
