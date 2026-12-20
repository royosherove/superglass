import { execFileSync } from 'node:child_process'
import { linkSync, renameSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PACK_LIMITS } from '../src/extend/packs/manifest'
import type { PackRow } from '../src/extend/packs/manifest'
import { bytesOf, listPacks, PACKS_FOLDER, readPack } from './packs'

/**
 * What is opened of the icon set of a pack is what the listing saw, file and folder, or the set is left; a
 * sentence of a set says a picture by its file's name and in the app's own words; a set that moves is read anew
 * alone; and a mark that is drawn as nothing stands by its number in every sentence of a row.
 */

const SLATE = fileURLToPath(new URL('../builtin/slate/iconSet', import.meta.url))
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const LEFT = 'The icon set of this pack was left: '
/** A word that only a file outside the pack holds, or a picture's own element and attributes. */
const WORD = 'strangerword'

let root: string
let agent: string
let queue: string
/** A picture with a root, an element and an attribute that the artwork format does not know, each named with the word. */
let strange: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-set-held-'))
  agent = await readFile(path.join(SLATE, 'agent.svg'), 'utf8')
  queue = await readFile(path.join(SLATE, 'queue.svg'), 'utf8')
  strange = agent.replace('<svg', `<svg ${WORD}root="1"`).replace('<path', `<${WORD}tag ${WORD}attr="1"/><path`)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Lays a pack that brings an icon set into `under`: its small file, then each file of the set. */
async function packWithSet(id: string, files: Record<string, string>, under = root): Promise<string> {
  const folder = path.join(under, id)
  await mkdir(path.join(folder, 'iconSet'), { recursive: true })
  await writeFile(path.join(folder, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { iconSet: { contract: 1 } } }))
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(folder, 'iconSet', file), text)
  return folder
}

/** A folder beside the packs with files of its own: what a link points at. */
async function outside(name: string, files: Record<string, string>): Promise<string> {
  const folder = path.join(root, name)
  await mkdir(folder, { recursive: true })
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(folder, file), text)
  return folder
}

type Reader = typeof readPack

/**
 * Reads a pack through a stand-in of the opening: `swap` runs once, after the set was listed and before its first
 * file is opened. `handed` is every byte that an opening gave.
 */
function readSwapped(folder: string, swap: () => void, reader: Reader = readPack): { row: PackRow; taken: boolean; handed: string } {
  let swapped = false
  const handed: Buffer[] = []
  const found = reader(folder, path.basename(folder), (file, most, seen) => {
    if (!swapped && path.dirname(file) === path.join(folder, 'iconSet')) {
      swapped = true
      swap()
    }
    const bytes = bytesOf(file, most, seen)
    if (bytes) handed.push(bytes)
    return bytes
  })
  return { row: found.row, taken: found.iconSet !== undefined, handed: Buffer.concat(handed).toString('latin1') }
}

const NOT_THE_FOLDER = '"iconSet" of this pack did not stay the folder that was looked at while it was read: it was passed over.'

describe('a file of a set that is swapped after the listing', () => {
  const swaps: [string, (other: string, laid: string) => void][] = [
    ['a link to a file outside the pack', (other, laid) => symlinkSync(other, laid)],
    ['another name of a file outside the pack', (other, laid) => linkSync(other, laid)],
    ['a larger file', (_other, laid) => writeFileSync(laid, strange)],
    ['a pipe', (_other, laid) => void execFileSync('mkfifo', [laid])],
  ]
  it.each(swaps)('for %s leaves the set with one sentence, and nothing of the other file is read', async (what, lay) => {
    const id = `file-${swaps.findIndex(([name]) => name === what)}`
    const folder = await packWithSet(id, { 'agent.svg': agent, 'queue.svg': queue, 'grammar.json': GRAMMAR })
    const beside = await outside(`beside-${id}`, { 'other.svg': strange })
    const { row, taken, handed } = readSwapped(folder, () => {
      const laid = path.join(beside, 'laid')
      lay(path.join(beside, 'other.svg'), laid)
      renameSync(laid, path.join(folder, 'iconSet', 'agent.svg'))
      // A name that is laid in a folder moves the folder's times. The row moves them by hand: no clock decides whether that is seen.
      utimesSync(path.join(folder, 'iconSet'), new Date(1_000_000), new Date(1_000_000))
    })
    expect(taken).toBe(false)
    expect(row.left).toEqual([NOT_THE_FOLDER])
    expect(handed).not.toContain(WORD)
  })

  it('for the same file written again, with another size, leaves the set with one sentence, and nothing of what was written is read', async () => {
    const folder = await packWithSet('file-in-place', { 'agent.svg': agent, 'queue.svg': queue, 'grammar.json': GRAMMAR })
    const { row, taken, handed } = readSwapped(folder, () => writeFileSync(path.join(folder, 'iconSet', 'agent.svg'), strange))
    expect(taken).toBe(false)
    expect(row.left).toEqual([`${LEFT}1 file of it cannot be read.`])
    expect(handed).not.toContain(WORD)
  })
})

/** Lays a link to a folder outside the pack where the folder of the set stood. */
async function folderSwap(id: string): Promise<{ folder: string; swap: () => void }> {
  const folder = await packWithSet(id, { 'agent.svg': agent, 'queue.svg': queue, 'grammar.json': GRAMMAR })
  const beside = await outside(`beside-${id}`, { 'agent.svg': strange, 'queue.svg': queue, 'grammar.json': GRAMMAR })
  const swap = (): void => {
    renameSync(path.join(folder, 'iconSet'), path.join(root, `away-${id}`))
    symlinkSync(beside, path.join(folder, 'iconSet'), 'dir')
  }
  return { folder, swap }
}

describe('the folder of a set that is swapped for a link after it was looked at', () => {
  it('leaves the set with one sentence, and nothing of a file outside the pack is read', async () => {
    const { folder, swap } = await folderSwap('folder')
    const { row, taken, handed } = readSwapped(folder, swap)
    expect(taken).toBe(false)
    expect(row.left).toEqual([NOT_THE_FOLDER])
    expect(handed).not.toContain(WORD)
  })

  it('leaves the set of a folder whose times moved between the two looks at it, as they do when a folder is moved away and laid back', async () => {
    const folder = await packWithSet('folder-times', { 'agent.svg': agent, 'grammar.json': GRAMMAR })
    // The row moves the times by hand: no clock decides whether a move is seen.
    const { row, taken } = readSwapped(folder, () => utimesSync(path.join(folder, 'iconSet'), new Date(1_000_000), new Date(1_000_000)))
    expect(taken).toBe(false)
    expect(row.left).toEqual([NOT_THE_FOLDER])
  })

  it('does the same on a system that does not name what a program holds open', async () => {
    vi.resetModules()
    vi.doMock('node:fs', async (original) => {
      const fs = await original<typeof import('node:fs')>()
      return { ...fs, existsSync: (file: string) => !file.startsWith('/proc') && fs.existsSync(file) }
    })
    const byName = await import('./packs')
    vi.doUnmock('node:fs')
    const { folder, swap } = await folderSwap('folder-by-name')
    const { row, taken, handed } = readSwapped(folder, swap, byName.readPack)
    expect(taken).toBe(false)
    expect(row.left).toEqual([NOT_THE_FOLDER])
    expect(handed).not.toContain(WORD)
  })
})

describe('a picture of a set that is not written as a set keeps a picture', () => {
  const ways: [string, (file: string) => Promise<void>][] = [
    ['the pack\'s own file', (file) => writeFile(file, strange)],
    ['another name of a file outside the pack', async (file) => linkSync(path.join(await outside(`linked-${path.basename(path.dirname(path.dirname(file)))}`, { 'other.svg': strange }), 'other.svg'), file)],
  ]
  it.each(ways)('is said by its file\'s name and in the app\'s own words, with no name of a tag or an attribute: %s', async (what, lay) => {
    const folder = await packWithSet(`strange-${ways.findIndex(([name]) => name === what)}`, { 'queue.svg': queue, 'grammar.json': GRAMMAR })
    await lay(path.join(folder, 'iconSet', 'agent.svg'))
    const { row, iconSet } = readPack(folder, path.basename(folder))
    expect(iconSet).toBeUndefined()
    expect(row.left).toEqual([expect.stringMatching(/The check of an icon set found 1 fault\.$/), expect.stringMatching(/^Icon set: "iconSet\/agent\.svg" is not written as a set keeps a picture: /)])
    expect(JSON.stringify(row)).not.toContain(WORD)
  })
})

describe('the kept readings of sets', () => {
  it('lets go the reading of the one set that moved, where as many sets are kept as a workspace has packs', async () => {
    vi.resetModules()
    const fresh = await import('./packs')
    const folders: string[] = []
    for (let at = 0; at < PACK_LIMITS.packs; at += 1) folders.push(await packWithSet(`kept-${at}`, { 'grammar.json': GRAMMAR }))
    const setsOpened = (): string[] => {
      const opened: string[] = []
      for (const folder of folders) {
        fresh.readPack(folder, path.basename(folder), (file, most, seen) => {
          if (path.basename(path.dirname(file)) === 'iconSet') opened.push(path.basename(folder))
          return fresh.bytesOf(file, most, seen)
        })
      }
      return opened
    }
    expect(setsOpened()).toHaveLength(PACK_LIMITS.packs)
    expect(setsOpened()).toEqual([])
    await utimes(path.join(folders[0], 'iconSet', 'grammar.json'), new Date(3_000_000), new Date(3_000_000))
    expect(setsOpened()).toEqual(['kept-0'])
  })
})

describe('a mark that is drawn as nothing in the name of a file of a set', () => {
  // The joiner, the blank of braille and the selector of an emoji.
  const MARKS = [0x200d, 0x2800, 0xfe0f]
  const named = `a${MARKS.map((mark) => String.fromCodePoint(mark)).join('b')}c`
  const byNumber = 'a\\u200db\\u2800b\\ufe0fc'
  const raw = new RegExp(`[${MARKS.map((mark) => `\\u{${mark.toString(16)}}`).join('')}]`, 'u')

  it('stands by its number in the sentences of the pack\'s row', async () => {
    const folder = await packWithSet('marks', { [`${named}.svg`]: agent })
    const { row } = readPack(folder, 'marks')
    expect(row.left[1]).toContain(`There is no concept "${byNumber}"`)
    expect(JSON.stringify(row.left)).not.toMatch(raw)
  })

  it('stands by its number in the list of the packs of a workspace', async () => {
    const dir = path.join(root, 'workspace')
    await packWithSet('marks', { [`${named}.svg`]: agent }, path.join(dir, PACKS_FOLDER))
    const [row] = listPacks(dir).packs
    expect(row.left[1]).toContain(`There is no concept "${byNumber}"`)
    expect(JSON.stringify(row.left)).not.toMatch(raw)
  })
})
