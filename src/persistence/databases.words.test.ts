// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ID } from '../model/types'
import { TECH } from '../name.mjs'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { dropHandle, handleOf, keepHandle } from './handles'
import { initPersistence, shutdownPersistence } from './index'
import { PICTURES_MISSING } from './pictures'
import { openRecentRow, recentRows } from './recentList'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, browserKey } from './storage'
import { edit, fillStorage, leavePage, openDocument, recordToasts, showPage, visit } from './testing/app'

/*
 * The two databases that a browser keeps for the app beside its storages: the pictures that did not fit a kept
 * drawing, and the handles of the files that diagrams were opened from. Each is opened under the word that the
 * browser is on, asked at every opening, so that a drawing's pictures lie under the word that its text lies
 * under. The words are taken from the declaration, so these rows hold whichever of them is written.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** What a key of the app begins with as it is declared, and under the first other word that is read. */
const WRITTEN = TECH.browserPrefix.written
const OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== WRITTEN) ?? WRITTEN
/** What a key begins with under today's word and under the word before it: where keys of both lie, today's is in use. */
const [NEWER, EARLIER] = TECH.browserPrefix.read

/** The key under which a browser of a word holds a key of the app. */
const under = (prefix: string, key: string): string => `${prefix}${key.slice(WRITTEN.length)}`
/** One key of a word: it puts the browser on that word, where no key of a newer word lies. */
const layKeyOf = (prefix: string): void => localStorage.setItem(under(prefix, browserKey('names')), 'on')

/** The name of the pictures' database of a word: the technical word that the prefix is made of. */
const picturesOf = (prefix: string): string => [TECH.word, ...TECH.earlier][TECH.browserPrefix.read.indexOf(prefix)]
/** The name of the handles' database of a word: the prefix of that word and the database's own part. */
const handlesOf = (prefix: string): string => `${prefix}handles`

/**
 * IndexedDB as far as the keepers of pictures and of handles ask it (./pictures.ts, ./handles.ts): one database
 * for each name that one is opened with, its values by key, every answer given in the next moment. A value is
 * handed back as it was given, so a kept handle is still the browser's handle.
 */
function standInDatabases() {
  const databases = new Map<string, Map<string, unknown>>()
  const opened: string[] = []
  const soon = (run: () => void): void => void Promise.resolve().then(run)
  const answer = (result: unknown) => {
    const request: { result: unknown; onsuccess?: () => void } = { result }
    soon(() => request.onsuccess?.())
    return request
  }
  const open = (name: string) => {
    opened.push(name)
    const values = databases.get(name) ?? new Map<string, unknown>()
    databases.set(name, values)
    const store = {
      put: (value: unknown, key: string) => answer(void values.set(key, value)),
      delete: (key: string) => answer(void values.delete(key)),
      get: (key: string) => answer(values.get(key)),
    }
    return answer({
      objectStoreNames: { contains: () => true },
      close: () => undefined,
      transaction: () => {
        const transaction: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store }
        soon(() => transaction.oncomplete?.())
        return transaction
      },
    })
  }
  vi.stubGlobal('indexedDB', { open })
  return {
    /** The names that a database was opened with, each once, in the order of their first opening. */
    opened: (): string[] => [...new Set(opened)],
    /** What each database holds, by its name and by a value's key. */
    holds: (): Record<string, Record<string, unknown>> => Object.fromEntries([...databases].map(([name, values]) => [name, Object.fromEntries(values)])),
  }
}

/** A picture that the storage of these rows has no room for, and the room that it has: a drawing fits without the picture. */
const PICTURE = `data:image/png;base64,${'A'.repeat(40_000)}`
const ROOM = 20_000
/** Which picture this is, in a few letters: a failure then names it and does not print its forty thousand. */
const told = (picture: unknown): unknown => (picture === PICTURE ? 'the picture' : picture)

/** The pictures that a database keeps for a drawing, whatever it names each by. */
const picturesIn = (database: Record<string, unknown> | undefined, id: ID): unknown[] => Object.values((database?.[id] ?? {}) as Record<string, unknown>).map(told)
/** The picture of a shape of the drawing on the stage. */
const pictureOf = (shape: ID): unknown => told(openDocument().nodes[shape].imageSrc)

/** The drawing on the stage gets a picture shape, and from then on the storage has no room for its picture. Answers the shape's id. */
function addPictureThatDoesNotFit(): ID {
  const { doc, addNode } = useDoc.getState()
  const shot = addNode({ layerId: doc.layers[0].id, kind: 'image', label: 'Screenshot', imageSrc: PICTURE, x: 0, z: 300 })
  fillStorage((_key, value) => value.length > ROOM)
  return shot
}

/** A handle as a browser hands one out: jsdom has no such class, so these rows lay one. */
class StandInHandle {}
function aHandle(): FileSystemFileHandle {
  vi.stubGlobal('FileSystemFileHandle', StandInHandle)
  return new StandInHandle() as unknown as FileSystemFileHandle
}

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** Lets what the stand-in databases answer "in the next moment" arrive. */
async function aMoment(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve()
}

/** The page is closed: what it kept stays in the browser, and the store starts over. */
function closePage(): void {
  leavePage()
  shutdownPersistence()
  useDoc.getState().setDocument(createDocument('Not loaded yet'))
}

/** Closes the app and opens it again, as a reload does. */
function reload(): void {
  closePage()
  initPersistence()
}

/** What the facts beside a word's kept drawing say of it. */
const factsUnder = (prefix: string): unknown => JSON.parse(localStorage.getItem(under(prefix, AUTOSAVE_META_KEY)) ?? '{}')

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

describe('the two databases that a browser keeps for the app', () => {
  it('in a browser that keeps its work under the word that is not written the pictures that did not fit a kept drawing go into that word’s database and are back after a reload, and no other database is opened', async () => {
    layKeyOf(OTHER)
    const databases = standInDatabases()
    initPersistence()
    const shot = addPictureThatDoesNotFit()
    pause()
    await aMoment()

    const { id } = openDocument()
    expect(factsUnder(OTHER)).toMatchObject({ id, withoutPictures: true })
    expect(picturesIn(databases.holds()[picturesOf(OTHER)], id)).toEqual(['the picture'])

    reload()
    expect(openDocument().nodes[shot]).not.toHaveProperty('imageSrc')
    await aMoment()
    expect(pictureOf(shot)).toBe('the picture')
    expect(toasts.all).toEqual([])
    expect(databases.opened()).toEqual([picturesOf(OTHER)])
  })

  it('a file’s handle is kept, read and dropped in the database of the word in use: the prefix of that word and the database’s own part', async () => {
    layKeyOf(OTHER)
    const databases = standInDatabases()
    const handle = aHandle()

    expect(await keepHandle('d_a', handle)).toBe(true)
    expect(databases.holds()).toEqual({ [handlesOf(OTHER)]: { d_a: handle } })
    expect(await handleOf('d_a')).toBe(handle)
    await dropHandle('d_a')
    expect(await handleOf('d_a')).toBeNull()
    expect(databases.holds()).toEqual({ [handlesOf(OTHER)]: {} })
    expect(databases.opened()).toEqual([handlesOf(OTHER)])
  })

  it('asks for the name anew at every opening: once a key of a newer word lies in the browser the next opening is that word’s, and the pictures of the drawing in hand are written again there, beside its text', async () => {
    layKeyOf(EARLIER)
    const databases = standInDatabases()
    const handle = aHandle()
    initPersistence()
    addPictureThatDoesNotFit()
    pause()
    await aMoment()
    await keepHandle('d_a', handle)
    const { id } = openDocument()
    expect(databases.opened()).toEqual([picturesOf(EARLIER), handlesOf(EARLIER)])

    // Another copy of the app, which writes the newer word, keeps something in this browser; then the drawing is changed.
    layKeyOf(NEWER)
    edit('Changed under the newer word')
    pause()
    await aMoment()
    await keepHandle('d_b', handle)

    expect(localStorage.getItem(under(NEWER, AUTOSAVE_KEY))).toContain('Changed under the newer word')
    expect(factsUnder(NEWER)).toMatchObject({ id, withoutPictures: true })
    // The earlier word's databases hold what they held, beside the text that lies under that word.
    expect(factsUnder(EARLIER)).toMatchObject({ id, withoutPictures: true })
    const held = databases.holds()
    expect(Object.keys(held)).toEqual([picturesOf(EARLIER), handlesOf(EARLIER), picturesOf(NEWER), handlesOf(NEWER)])
    expect(picturesIn(held[picturesOf(EARLIER)], id)).toEqual(['the picture'])
    expect(picturesIn(held[picturesOf(NEWER)], id)).toEqual(['the picture'])
    expect(held[handlesOf(EARLIER)]).toEqual({ d_a: handle })
    expect(held[handlesOf(NEWER)]).toEqual({ d_b: handle })
  })

  it('a browser that holds no key keeps its pictures and its handles in the databases of the word that the declaration writes', async () => {
    const databases = standInDatabases()
    initPersistence()
    addPictureThatDoesNotFit()
    pause()
    await aMoment()
    await keepHandle('d_a', aHandle())

    expect(picturesIn(databases.holds()[picturesOf(WRITTEN)], openDocument().id)).toEqual(['the picture'])
    expect(databases.opened()).toEqual([picturesOf(WRITTEN), handlesOf(WRITTEN)])
  })

  it('reads the pictures of a row of the other word from that word’s database: reopened, the drawing has them back, it is not said that they are missing, and that database holds what it held', async () => {
    // A copy of the app on the earlier word kept a drawing whose picture did not fit: its text under that word's keys, its picture in that word's database.
    layKeyOf(EARLIER)
    const databases = standInDatabases()
    initPersistence()
    useDoc.getState().renameDocument('Kept under the earlier word')
    const shot = addPictureThatDoesNotFit()
    pause()
    await aMoment()
    const { id } = openDocument()
    closePage()
    const held = databases.holds()[picturesOf(EARLIER)]
    expect(picturesIn(held, id)).toEqual(['the picture'])

    // Then a copy on the newer word keeps something in this browser: a page starts as on a first visit, and lists that drawing.
    layKeyOf(NEWER)
    initPersistence()
    expect(openDocument().id).not.toBe(id)
    const row = recentRows().find((candidate) => candidate.name === 'Kept under the earlier word' && candidate.slot !== null)
    await openRecentRow(row!, async () => false)
    expect(openDocument().id).toBe(id)
    await aMoment()

    expect(pictureOf(shot)).toBe('the picture')
    expect(toasts.messages()).not.toContain(PICTURES_MISSING)
    expect(databases.holds()[picturesOf(EARLIER)]).toEqual(held)
  })
})
