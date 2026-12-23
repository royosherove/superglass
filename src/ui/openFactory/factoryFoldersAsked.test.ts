import { afterEach, describe, expect, it, vi } from 'vitest'
import { askFactoryFolderDrawn, askFactoryFolders, FACTORY_FOLDERS_ADDRESS, FOLDERS_SHOWN } from './factoryFoldersAsked'
import type { FactoryFoldersListed } from './factoryFoldersAsked'

interface Asked {
  address: string
  method: string | undefined
}

/** The server stood in: every request is kept and answered with one status and one body; `body` as text where it is no JSON. */
function answering(status: number, body: unknown): Asked[] {
  const asked: Asked[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: string, init?: RequestInit) => {
      asked.push({ address, method: init?.method })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }),
  )
  return asked
}

afterEach(() => vi.unstubAllGlobals())

/** What no person sees, each made from its number: a mark that turns a line, a line feed, an escape. */
const TURN = String.fromCodePoint(0x202e)
const FEED = String.fromCodePoint(0x0a)
const ESCAPE = String.fromCodePoint(0x1b)

const LISTED = { path: '/srv/diagrams/open-factory', folders: [{ name: 'ticket-line', files: 11 }], said: ['1 factory folder is not listed: its name begins with a dot.'] }
const DRAWN = { name: 'ticket-line', file: '{"made":"up"}', shapes: 17, lines: 17, layers: 4, kept: 11, said: ['Kept in the drawing: 11 files, as they were read.'] }

/** The list as the server gave it; null where it refused or none came. */
async function listedNow(): Promise<FactoryFoldersListed | null> {
  const answer = await askFactoryFolders()
  return answer !== null && 'folders' in answer ? answer : null
}

describe('the list of factory folders, asked of the server', () => {
  it('is asked by GET at its one address and taken as it came: the path, a row a folder, the sentences', async () => {
    const asked = answering(200, LISTED)
    expect(await askFactoryFolders()).toEqual(LISTED)
    expect(asked).toEqual([{ address: FACTORY_FOLDERS_ADDRESS, method: 'GET' }])
  })

  it('takes a row only for what it must be: a name within its bound, with a count or with none', async () => {
    const tooLong = 'n'.repeat(FOLDERS_SHOWN.name + 1)
    answering(200, { ...LISTED, folders: [{ name: 'counted', files: 3 }, { name: 'uncounted', files: null }, { name: 'odd count', files: -1 }, { name: tooLong, files: 1 }, { name: '', files: 1 }, { name: 7, files: 1 }, 'no row', null] })
    expect((await listedNow())?.folders).toEqual([
      { name: 'counted', files: 3 },
      { name: 'uncounted', files: null },
      { name: 'odd count', files: null },
    ])
  })

  it('takes no more rows, sentences and letters than its bounds, whatever a server sends', async () => {
    const many = Array.from({ length: FOLDERS_SHOWN.rows + 5 }, (_, at) => ({ name: `mill-${at}`, files: 1 }))
    const long = 's'.repeat(FOLDERS_SHOWN.sentence * 2)
    answering(200, { path: 'p'.repeat(FOLDERS_SHOWN.path * 2), folders: many, said: Array.from({ length: FOLDERS_SHOWN.sentences + 5 }, (_, at) => `${at}${long}`) })
    const listed = await listedNow()
    expect(listed?.folders).toHaveLength(FOLDERS_SHOWN.rows)
    expect(listed?.said).toHaveLength(FOLDERS_SHOWN.sentences)
    expect(Math.max(...(listed?.said ?? []).map((sentence) => sentence.length))).toBeLessThanOrEqual(FOLDERS_SHOWN.sentence)
    expect(listed?.path.length).toBeLessThanOrEqual(FOLDERS_SHOWN.path)
  })

  it('shows the path and each sentence on one line, without controls and without the marks that turn a line, and each sentence once', async () => {
    const sentence = `one${FEED}two${ESCAPE}[2J${TURN} three`
    answering(200, { path: `/srv/dia${TURN}grams${FEED}`, folders: [], said: [sentence, 'said twice', 'said twice', TURN] })
    expect(await askFactoryFolders()).toEqual({ path: '/srv/diagrams ', folders: [], said: ['one two[2J three', 'said twice'] })
  })

  it('takes one row a name, and none for a name that it would not show as it is: with a control, a mark that turns a line or a blank at either end', async () => {
    const folders = [`mill${TURN}`, `mi${FEED}ll`, `${ESCAPE}mill`, 'mill ', ' mill', 'mill', 'mill', 'press'].map((name, at) => ({ name, files: at }))
    answering(200, { ...LISTED, folders })
    expect((await listedNow())?.folders).toEqual([
      { name: 'mill', files: 5 },
      { name: 'press', files: 7 },
    ])
  })

  it('is the sentence of the server where it refuses the list, on one line and cut at the bound of a sentence', async () => {
    answering(503, { error: `This server looks at${FEED}no factory folder.${TURN}` })
    expect(await askFactoryFolders()).toEqual({ refused: 'This server looks at no factory folder.' })
    answering(403, { error: 'e'.repeat(FOLDERS_SHOWN.sentence * 3) })
    const cut = await askFactoryFolders()
    expect(cut !== null && 'refused' in cut && cut.refused.length <= FOLDERS_SHOWN.sentence).toBe(true)
  })

  it.each([
    ['refuses with no sentence', 503, { error: '' }],
    ['answers what is no JSON', 200, '<!doctype html>'],
    ['answers a list of another form', 200, { folders: 'none' }],
  ])('is null where the server %s', async (_how, status, body) => {
    answering(status, body)
    expect(await askFactoryFolders()).toBeNull()
  })

  it('is null where no answer comes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no server')))
    expect(await askFactoryFolders()).toBeNull()
  })
})

describe('the drawing of a factory folder, asked of the server', () => {
  it('is asked by POST at the name as an address writes it, and taken as the text of a file with its sentences and no count', async () => {
    const asked = answering(200, DRAWN)
    expect(await askFactoryFolderDrawn('ticket line/1')).toEqual({ file: DRAWN.file, said: DRAWN.said })
    expect(asked).toEqual([{ address: `${FACTORY_FOLDERS_ADDRESS}/ticket%20line%2F1/open`, method: 'POST' }])
  })

  it('is the sentence of the server where it refuses, cut at the bound of a sentence', async () => {
    answering(422, { error: '"heavy" was not read whole.' })
    expect(await askFactoryFolderDrawn('heavy')).toEqual({ refused: '"heavy" was not read whole.' })
    answering(422, { error: 'e'.repeat(FOLDERS_SHOWN.sentence * 3) })
    const cut = await askFactoryFolderDrawn('heavy')
    expect(cut !== null && 'refused' in cut && cut.refused.length <= FOLDERS_SHOWN.sentence).toBe(true)
    answering(422, { error: `not${FEED}read${TURN}${ESCAPE}` })
    expect(await askFactoryFolderDrawn('heavy')).toEqual({ refused: 'not read' })
  })

  it.each([
    ['a drawing with no text of a file', 200, { ...DRAWN, file: 7 }],
    ['a refusal of marks that no person sees alone', 422, { error: TURN }],
    ['a refusal with no sentence', 404, { error: '' }],
    ['what is no JSON', 500, 'gone'],
  ])('is null for %s', async (_what, status, body) => {
    answering(status, body)
    expect(await askFactoryFolderDrawn('ticket-line')).toBeNull()
  })
})
