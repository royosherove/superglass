import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TAKE_MOST_MS } from '../src/record/take'
import { TAKE_MOST_BYTES } from '../src/record/takeWritten'
import { BOUNDS, HEAD_MOST_BYTES, NAME_MOST_LETTERS, RECORDINGS_FOLDER, forgetTake, isTakeName, keepTake, listTakes, noRoomFor, saidHeadOf, takeBytes } from './recordings'
import type { Bounds, ListedTake, SaidHead } from './recordings'

/**
 * The folder `.recordings` of a workspace (recordings.ts), on a throwaway workspace for each case: what is
 * written there, what the list says, what is read and forgotten, where the bounds stand, and what each answers
 * where something else lies in the place of the folder, of a file or of a name.
 */

/** What a case lets happen at a step of the server, and what the server asked of the kept folder. */
const disk = vi.hoisted(() => ({
  /** True where the server draws the same name every time. */
  sameName: false,
  /** True where a head cannot be written. */
  headFails: false,
  /** How often a file of the folder was opened to be read as bytes. */
  opened: 0,
  /** How often anything was asked of the kept folder. */
  asked: 0,
  /** What another hand does just before the kept folder is asked for the `nth` time; null once it is done, and where a case names none. */
  meanwhile: null as { nth: number; does: () => void } | null,
}))

vi.mock('node:crypto', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:crypto')>()
  return { ...real, randomBytes: (size: number): Buffer => (disk.sameName && size === 16 ? Buffer.alloc(size, 0xab) : real.randomBytes(size)) }
})

vi.mock('./keptFolder', async (importOriginal) => {
  const real = await importOriginal<typeof import('./keptFolder')>()
  const counted = <A extends unknown[], R>(does: (...args: A) => R) => (...args: A): R => {
    disk.asked += 1
    if (disk.meanwhile?.nth === disk.asked) {
      const { does: otherHand } = disk.meanwhile
      disk.meanwhile = null
      otherHand()
    }
    return does(...args)
  }
  return {
    ...Object.fromEntries(Object.entries(real).map(([name, does]) => [name, counted(does as (...args: unknown[]) => unknown)])),
    bytesOf: counted((...args: Parameters<typeof real.bytesOf>) => {
      disk.opened += 1
      return real.bytesOf(...args)
    }),
    layFile: counted((...args: Parameters<typeof real.layFile>) => {
      if (disk.headFails && args[1].endsWith('.head.json')) throw new Error('the disk is full')
      real.layFile(...args)
    }),
  }
})

const root = mkdtempSync(path.join(tmpdir(), 'recordings-'))
let dir: string
let folder: string
let elsewhere: string
let cases = 0

beforeEach(() => {
  cases += 1
  dir = path.join(root, `workspace-${cases}`)
  elsewhere = path.join(root, `elsewhere-${cases}`)
  mkdirSync(dir)
  mkdirSync(elsewhere)
  folder = path.join(dir, RECORDINGS_FOLDER)
  Object.assign(disk, { sameName: false, headFails: false, opened: 0, asked: 0, meanwhile: null })
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const HEAD: SaidHead = { name: 'Order flow', made: '2026-12-22T10:00:00.000Z', ms: 42_000 }
const TAKE = Buffer.from([0x7b, 0x22, 0xff, 0x00, 0xfe, 0x22, 0x7d])

/** Letters by their numbers: no hostile mark is typed into this file. */
const letters = (...codes: number[]): string => String.fromCodePoint(...codes)

const kept = (bytes: Uint8Array = TAKE, head: SaidHead = HEAD, bounds?: Bounds): ListedTake => {
  const answer = keepTake(dir, bytes, head, bounds)
  if (typeof answer === 'string') throw new Error(`not kept: ${answer}`)
  return answer
}

const namesIn = (where: string): string[] => readdirSync(where).sort()
const modeOf = (file: string): number => lstatSync(file).mode & 0o777
const headText = (take: ListedTake): string => `${JSON.stringify({ version: 1, name: take.name, made: take.made, ms: take.ms, bytes: take.bytes })}\n`

describe('a recording as it is kept', () => {
  it('is two files of this user alone under a name of 32 letters that the server drew', () => {
    const take = kept()
    expect(take.take).toMatch(/^[0-9a-f]{32}$/)
    expect(namesIn(folder)).toEqual(['.gitignore', `${take.take}.head.json`, `${take.take}.take`])
    expect(modeOf(folder)).toBe(0o700)
    expect(modeOf(path.join(folder, `${take.take}.take`))).toBe(0o600)
    expect(modeOf(path.join(folder, `${take.take}.head.json`))).toBe(0o600)
    expect(readFileSync(path.join(folder, '.gitignore'), 'utf8')).toBe('*\n')
  })

  it('lies byte for byte as it came, whether its bytes are text or not', () => {
    const take = kept()
    expect(readFileSync(path.join(folder, `${take.take}.take`)).equals(TAKE)).toBe(true)
  })

  it('has a head with the three fields that came and the count of bytes of the server itself', () => {
    const take = kept()
    expect(take).toEqual({ take: take.take, ...HEAD, bytes: TAKE.length })
    expect(readFileSync(path.join(folder, `${take.take}.head.json`), 'utf8')).toBe(headText(take))
  })

  it('gets another name each time', () => {
    expect(new Set([kept().take, kept().take, kept().take]).size).toBe(3)
  })

  it('is not kept, and writes over nothing, where a file already lies under the name that was drawn', () => {
    disk.sameName = true
    const first = kept()
    expect(keepTake(dir, Buffer.from('another'), { ...HEAD, name: 'Another' })).toBe('cannot-keep')
    expect(namesIn(folder)).toEqual(['.gitignore', `${first.take}.head.json`, `${first.take}.take`])
    expect(takeBytes(dir, first.take)?.equals(TAKE)).toBe(true)
  })

  it('leaves no file of it where its head cannot be written', () => {
    disk.headFails = true
    expect(keepTake(dir, TAKE, HEAD)).toBe('cannot-keep')
    expect(namesIn(folder)).toEqual(['.gitignore'])
  })

  it('is not kept where the workspace is not there', () => {
    expect(keepTake(path.join(dir, 'gone'), TAKE, HEAD)).toBe('cannot-keep')
  })
})

describe('the head that comes beside a recording', () => {
  const said = (head: unknown): string => JSON.stringify(head)

  it('is taken where it has the three fields in their forms', () => {
    expect(saidHeadOf(said(HEAD))).toEqual(HEAD)
    expect(saidHeadOf(said({ ms: 0, made: HEAD.made, name: '' }))).toEqual({ name: '', made: HEAD.made, ms: 0 })
    expect(saidHeadOf(said({ ...HEAD, ms: TAKE_MOST_MS }))).toEqual({ ...HEAD, ms: TAKE_MOST_MS })
  })

  it('keeps the bound of its length at ten minutes', () => {
    expect(TAKE_MOST_MS).toBe(10 * 60 * 1000)
  })

  it.each([
    ['a fourth field', { ...HEAD, bytes: 7 }],
    ['a field too few', { name: HEAD.name, made: HEAD.made }],
    ['a name that is no text', { ...HEAD, name: 7 }],
    ['a name that is a list', { ...HEAD, name: ['Order flow'] }],
    ['a time in other letters', { ...HEAD, made: '22 December 2026' }],
    ['a time without its thousandths', { ...HEAD, made: '2026-12-22T10:00:00Z' }],
    ['a day that no month has', { ...HEAD, made: '2026-13-45T10:00:00.000Z' }],
    ['a length past ten minutes', { ...HEAD, ms: TAKE_MOST_MS + 1 }],
    ['a length under nought', { ...HEAD, ms: -1 }],
    ['a length that is no whole number', { ...HEAD, ms: 1.5 }],
    ['a length written as text', { ...HEAD, ms: '42000' }],
    ['a list', [HEAD.name, HEAD.made, HEAD.ms]],
    ['nothing', null],
    ['a text', 'Order flow'],
  ])('is refused with %s', (_what, head) => {
    expect(saidHeadOf(said(head))).toBeNull()
  })

  it('is refused where it is no JSON', () => {
    expect(saidHeadOf('{"name":')).toBeNull()
    expect(saidHeadOf('')).toBeNull()
  })

  it('is refused by its weight before it is read: one byte past the bound, and a megabyte', () => {
    const reads = vi.spyOn(JSON, 'parse')
    const padded = (bytes: number): string => said({ ...HEAD, name: 'n'.repeat(bytes - Buffer.byteLength(said({ ...HEAD, name: '' }))) })
    expect(Buffer.byteLength(padded(HEAD_MOST_BYTES + 1))).toBe(HEAD_MOST_BYTES + 1)
    expect(saidHeadOf(padded(HEAD_MOST_BYTES + 1))).toBe('too-large')
    expect(saidHeadOf(padded(1024 * 1024))).toBe('too-large')
    expect(reads).not.toHaveBeenCalled()
    expect(saidHeadOf(padded(HEAD_MOST_BYTES))).not.toBe('too-large')
    reads.mockRestore()
  })

  it('cuts a long name to its bound and never refuses a name for its letters', () => {
    const long = letters(0x4e2d).repeat(NAME_MOST_LETTERS + 20)
    expect(saidHeadOf(said({ ...HEAD, name: long }))).toEqual({ ...HEAD, name: letters(0x4e2d).repeat(NAME_MOST_LETTERS) })
    // Letters of two halves count as one each, and none is cut in two.
    const faces = letters(0x1f600).repeat(NAME_MOST_LETTERS + 1)
    expect(saidHeadOf(said({ ...HEAD, name: faces }))).toEqual({ ...HEAD, name: letters(0x1f600).repeat(NAME_MOST_LETTERS) })
    const marks = `${letters(0x3c, 0x62, 0x3e)} ${letters(0x2e, 0x2e, 0x2f)} ${letters(0x202e)} ${letters(0x27, 0x22, 0x5c)}`
    expect(saidHeadOf(said({ ...HEAD, name: marks }))).toEqual({ ...HEAD, name: marks })
  })

  it('takes the control characters out of a name', () => {
    const name = `Order${letters(0x00, 0x0a, 0x0d, 0x1b, 0x7f, 0x85)} flow`
    expect(saidHeadOf(said({ ...HEAD, name }))).toEqual({ ...HEAD, name: 'Order flow' })
  })
})

describe('the list', () => {
  it('is empty where nothing was kept, and makes no folder', () => {
    expect(listTakes(dir)).toEqual({ takes: [], passedOver: 0, more: false })
    expect(namesIn(dir)).toEqual([])
  })

  it('says each recording by its head, the one made last first', () => {
    const middle = kept(TAKE, { ...HEAD, name: 'Middle', made: '2026-12-21T09:00:00.000Z' })
    const last = kept(Buffer.from('the last'), { ...HEAD, name: 'Last', made: '2026-12-22T23:59:59.999Z' })
    const first = kept(TAKE, { ...HEAD, name: 'First', made: '2025-01-01T00:00:00.000Z' })
    expect(listTakes(dir)).toEqual({ takes: [last, middle, first], passedOver: 0, more: false })
  })

  it('opens no recording: one that cannot be read is listed all the same', () => {
    const take = kept()
    chmodSync(path.join(folder, `${take.take}.take`), 0o000)
    expect(listTakes(dir).takes).toEqual([take])
    expect(disk.opened).toBe(0)
  })

  it.each([
    ['another version', (take: ListedTake) => headText(take).replace('"version":1', '"version":2')],
    ['a field more', (take: ListedTake) => headText(take).replace('}', ',"kind":"film"}')],
    ['its fields in another order', (take: ListedTake) => `${JSON.stringify({ name: take.name, version: 1, made: take.made, ms: take.ms, bytes: take.bytes })}\n`],
    ['a weight that the recording does not have', (take: ListedTake) => headText({ ...take, bytes: take.bytes + 1 })],
    ['a weight of nothing', (take: ListedTake) => headText({ ...take, bytes: 0 })],
    ['a weight past the most of a recording', (take: ListedTake) => headText({ ...take, bytes: TAKE_MOST_BYTES + 1 })],
    ['a name with a control character', (take: ListedTake) => headText({ ...take, name: `Order${letters(0x0a)}flow` })],
    ['a name past its bound', (take: ListedTake) => headText({ ...take, name: 'n'.repeat(NAME_MOST_LETTERS + 1) })],
    ['a length past ten minutes', (take: ListedTake) => headText({ ...take, ms: TAKE_MOST_MS + 1 })],
    ['no line end', (take: ListedTake) => headText(take).trimEnd()],
    ['two kilobytes of spaces', (take: ListedTake) => `${headText(take)}${' '.repeat(2048)}`],
    ['bytes that are no text', () => letters(0x7b) + Buffer.from([0xff, 0xfe]).toString('latin1')],
    ['no JSON', () => 'not a head'],
  ])('passes over a head with %s, counts it and never throws', (_what, written) => {
    const good = kept(TAKE, { ...HEAD, name: 'Good' })
    const bad = kept()
    writeFileSync(path.join(folder, `${bad.take}.head.json`), written(bad), 'latin1')
    expect(listTakes(dir)).toEqual({ takes: [good], passedOver: 1, more: false })
    expect(takeBytes(dir, bad.take)).toBeNull()
  })

  it('passes over a recording whose head is gone and a head whose recording is gone', () => {
    const good = kept()
    const headless = kept()
    const bodiless = kept()
    rmSync(path.join(folder, `${headless.take}.head.json`))
    rmSync(path.join(folder, `${bodiless.take}.take`))
    expect(listTakes(dir)).toEqual({ takes: [good], passedOver: 2, more: false })
    expect(takeBytes(dir, headless.take)).toBeNull()
    expect(takeBytes(dir, bodiless.take)).toBeNull()
  })

  it('passes over files that bear no name of a recording without counting them', () => {
    const good = kept()
    writeFileSync(path.join(folder, 'notes.txt'), 'mine')
    writeFileSync(path.join(folder, `${'a'.repeat(31)}.take`), 'short of a letter')
    writeFileSync(path.join(folder, `${'A'.repeat(32)}.take`), 'capital letters')
    expect(listTakes(dir)).toEqual({ takes: [good], passedOver: 0, more: false })
  })

  it('looks at no more names than ten times its bound and says that more lie there', () => {
    const bounds: Bounds = { ...BOUNDS, takes: 2 }
    const one = kept(TAKE, { ...HEAD, made: '2026-12-22T10:00:01.000Z' }, bounds)
    const two = kept(TAKE, HEAD, bounds)
    expect(listTakes(dir, bounds)).toEqual({ takes: [one, two], passedOver: 0, more: false })
    for (let n = 0; n < 20; n += 1) writeFileSync(path.join(folder, `stray-${n}.txt`), '')
    expect(listTakes(dir, bounds).more).toBe(true)
  })
})

describe('a recording as it is read', () => {
  it('is the bytes that were kept', () => {
    const take = kept()
    expect(takeBytes(dir, take.take)?.equals(TAKE)).toBe(true)
  })

  it('is nothing where no recording of the name is kept', () => {
    kept()
    expect(takeBytes(dir, 'ab'.repeat(16))).toBeNull()
  })

  it('is nothing where the recording weighs otherwise than its head says', () => {
    const take = kept()
    writeFileSync(path.join(folder, `${take.take}.take`), Buffer.concat([TAKE, TAKE]))
    expect(takeBytes(dir, take.take)).toBeNull()
  })
})

describe('a name that is not of the form that the server gives', () => {
  const NAMES: [string, string][] = [
    ['dots', letters(0x2e, 0x2e)],
    ['a way out of the folder', `${letters(0x2e, 0x2e, 0x2f)}${'ab'.repeat(16)}`],
    ['a slash', `${'ab'.repeat(8)}${letters(0x2f)}${'ab'.repeat(8)}`],
    ['a backslash', `${'ab'.repeat(8)}${letters(0x5c)}${'ab'.repeat(8)}`],
    ['a NUL', `${'ab'.repeat(16)}${letters(0x00)}`],
    ['a NUL in the middle', `${'ab'.repeat(8)}${letters(0x00)}${'ab'.repeat(7)}a`],
    ['a drive letter', `C${letters(0x3a, 0x5c)}${'ab'.repeat(16)}`],
    ['300 letters', 'a'.repeat(300)],
    ['31 letters', 'a'.repeat(31)],
    ['capital letters', 'AB'.repeat(16)],
    ['the ending of a file', `${'ab'.repeat(16)}.take`],
    ['a line end after it', `${'ab'.repeat(16)}${letters(0x0a)}`],
    ['nothing', ''],
  ]

  it.each(NAMES)('is no name of a recording: %s', (_what, name) => {
    expect(isTakeName(name)).toBe(false)
  })

  it.each(NAMES)('is neither read nor forgotten, and the disk is not asked: %s', (_what, name) => {
    kept()
    const lay = namesIn(folder)
    disk.asked = 0
    expect(takeBytes(dir, name)).toBeNull()
    expect(forgetTake(dir, name)).toBe('no-take')
    expect(disk.asked).toBe(0)
    expect(namesIn(folder)).toEqual(lay)
  })
})

describe('forgetting', () => {
  it('removes the two files of one recording and no other', () => {
    const stays = kept()
    const goes = kept()
    expect(forgetTake(dir, goes.take)).toBe('forgotten')
    expect(namesIn(folder)).toEqual(['.gitignore', `${stays.take}.head.json`, `${stays.take}.take`])
    expect(listTakes(dir).takes).toEqual([stays])
  })

  it('says so where nothing of that name is kept, and harms nothing', () => {
    const stays = kept()
    expect(forgetTake(dir, 'ab'.repeat(16))).toBe('no-take')
    expect(forgetTake(dir, stays.take)).toBe('forgotten')
    expect(forgetTake(dir, stays.take)).toBe('no-take')
    expect(namesIn(folder)).toEqual(['.gitignore'])
  })

  it('makes no folder where none is', () => {
    expect(forgetTake(dir, 'ab'.repeat(16))).toBe('no-take')
    expect(namesIn(dir)).toEqual([])
  })

  it('removes what is left of a recording that the list passes over', () => {
    const headless = kept()
    rmSync(path.join(folder, `${headless.take}.head.json`))
    expect(forgetTake(dir, headless.take)).toBe('forgotten')
    expect(namesIn(folder)).toEqual(['.gitignore'])
  })

  it('leaves a folder that lies in the place of a file, and says that something is left', () => {
    const take = kept()
    rmSync(path.join(folder, `${take.take}.take`))
    mkdirSync(path.join(folder, `${take.take}.take`))
    expect(forgetTake(dir, take.take)).toBe('not-removed')
    expect(namesIn(folder)).toEqual(['.gitignore', `${take.take}.take`])
  })
})

describe('the bounds of the folder', () => {
  it('are 100 recordings of 50 MB each and 500 MB together', () => {
    expect(BOUNDS).toEqual({ takes: 100, takeBytes: 50 * 1024 * 1024, folderBytes: 500 * 1024 * 1024 })
    expect(BOUNDS.takeBytes).toBe(TAKE_MOST_BYTES)
  })

  it('keep 100 recordings and not one more, and remove nothing to make room', () => {
    const all = Array.from({ length: BOUNDS.takes }, (_, n) => kept(TAKE, { ...HEAD, ms: n }))
    expect(keepTake(dir, TAKE, HEAD)).toBe('full')
    expect(noRoomFor(dir, 1)).toBe('full')
    const listed = listTakes(dir)
    expect(listed.takes).toHaveLength(BOUNDS.takes)
    expect(new Set(listed.takes.map(({ take }) => take))).toEqual(new Set(all.map(({ take }) => take)))
    expect(namesIn(folder)).toHaveLength(2 * BOUNDS.takes + 1)
  })

  it('have room again after one recording is forgotten', () => {
    const bounds: Bounds = { ...BOUNDS, takes: 2 }
    const first = kept(TAKE, HEAD, bounds)
    kept(TAKE, HEAD, bounds)
    expect(keepTake(dir, TAKE, HEAD, bounds)).toBe('full')
    expect(forgetTake(dir, first.take)).toBe('forgotten')
    expect(typeof keepTake(dir, TAKE, HEAD, bounds)).toBe('object')
  })

  it('count a recording without its head, and a head without its recording, as one each', () => {
    const bounds: Bounds = { ...BOUNDS, takes: 2 }
    const headless = kept(TAKE, HEAD, bounds)
    const bodiless = kept(TAKE, HEAD, bounds)
    rmSync(path.join(folder, `${headless.take}.head.json`))
    rmSync(path.join(folder, `${bodiless.take}.take`))
    expect(keepTake(dir, TAKE, HEAD, bounds)).toBe('full')
  })

  it('hold the weight of the whole folder, heads and every other file with it', () => {
    const bounds: Bounds = { takes: 100, takeBytes: 1000, folderBytes: 5000 }
    const weighs = (): number => namesIn(folder).reduce((sum, name) => sum + lstatSync(path.join(folder, name)).size, 0)
    const large = Buffer.alloc(1000, 0x61)
    let keeps = 0
    while (typeof keepTake(dir, large, HEAD, bounds) === 'object') keeps += 1
    // Four recordings of 1,000 bytes with their heads fit under 5,000 bytes; a fifth does not.
    expect(keeps).toBe(4)
    expect(weighs()).toBeLessThanOrEqual(bounds.folderBytes)
    expect(keepTake(dir, large, HEAD, bounds)).toBe('full')
    // What is left is room for a small one, to the byte.
    const headBytes = Buffer.byteLength(headText({ take: '', ...HEAD, bytes: 100 }))
    const left = bounds.folderBytes - weighs() - headBytes
    expect(left).toBeGreaterThan(100)
    expect(keepTake(dir, Buffer.alloc(left + 1, 0x61), { ...HEAD }, bounds)).toBe('full')
    expect(typeof keepTake(dir, Buffer.alloc(left, 0x61), { ...HEAD }, bounds)).toBe('object')
    expect(weighs()).toBe(bounds.folderBytes)
  })

  it('count as full a folder that holds more names than are looked at', () => {
    const bounds: Bounds = { ...BOUNDS, takes: 2 }
    kept(TAKE, HEAD, bounds)
    for (let n = 0; n < 20; n += 1) writeFileSync(path.join(folder, `stray-${n}.txt`), '')
    expect(keepTake(dir, TAKE, HEAD, bounds)).toBe('full')
  })
})

describe('a link that another hand laid', () => {
  it('in the place of a recording is neither listed nor read, and forgetting removes the link alone', () => {
    const take = kept()
    const outside = path.join(elsewhere, 'private.txt')
    writeFileSync(outside, Buffer.alloc(TAKE.length, 0x73))
    rmSync(path.join(folder, `${take.take}.take`))
    symlinkSync(outside, path.join(folder, `${take.take}.take`))
    expect(listTakes(dir)).toEqual({ takes: [], passedOver: 1, more: false })
    expect(takeBytes(dir, take.take)).toBeNull()
    expect(forgetTake(dir, take.take)).toBe('forgotten')
    expect(readFileSync(outside).equals(Buffer.alloc(TAKE.length, 0x73))).toBe(true)
  })

  it('in the place of a head is not read', () => {
    const take = kept()
    const outside = path.join(elsewhere, 'head.json')
    writeFileSync(outside, headText(take))
    rmSync(path.join(folder, `${take.take}.head.json`))
    symlinkSync(outside, path.join(folder, `${take.take}.head.json`))
    expect(listTakes(dir)).toEqual({ takes: [], passedOver: 1, more: false })
    expect(takeBytes(dir, take.take)).toBeNull()
  })

  it('in the place of the folder itself: nothing is kept, listed, read or forgotten through it', () => {
    const take = kept()
    const moved = path.join(elsewhere, 'recordings')
    mkdirSync(moved)
    for (const name of namesIn(folder)) writeFileSync(path.join(moved, name), readFileSync(path.join(folder, name)))
    rmSync(folder, { recursive: true })
    symlinkSync(moved, folder)
    const lay = namesIn(moved)
    expect(keepTake(dir, TAKE, HEAD)).toBe('cannot-keep')
    expect(noRoomFor(dir, 1)).toBe('cannot-keep')
    expect(listTakes(dir)).toEqual({ takes: [], passedOver: 0, more: false })
    expect(takeBytes(dir, take.take)).toBeNull()
    expect(forgetTake(dir, take.take)).toBe('no-take')
    expect(namesIn(moved)).toEqual(lay)
  })

  it('in the place of the folder, to a place that is not there: nothing is made there', () => {
    symlinkSync(path.join(elsewhere, 'not-there'), folder)
    expect(keepTake(dir, TAKE, HEAD)).toBe('cannot-keep')
    expect(namesIn(elsewhere)).toEqual([])
  })
})

describe('a link to another place that takes the place of the folder in the middle of one call', () => {
  const aside = (): string => `${folder}-aside`

  /** From now on: the folder is put aside and a link to the other place laid under its name, just before the kept folder is asked for the `nth` time. */
  const tradedBeforeAsking = (nth: number): void => {
    disk.asked = 0
    disk.meanwhile = {
      nth,
      does: () => {
        renameSync(folder, aside())
        symlinkSync(elsewhere, folder)
      },
    }
  }

  /** Lays in the other place a file under each name of the folder: a recording of the same weight and other bytes, and the rest as it is. */
  const samePairElsewhere = (): void => {
    for (const name of namesIn(folder)) writeFileSync(path.join(elsewhere, name), name.endsWith('.take') ? Buffer.alloc(TAKE.length, 0x73) : readFileSync(path.join(folder, name)))
  }

  it.each([1, 2, 3, 4, 5, 6, 7])('before asking %i of a keep: nothing is written in the other place, nothing is kept, and no file of it is left', (nth) => {
    kept()
    const lay = namesIn(folder)
    tradedBeforeAsking(nth)
    expect(keepTake(dir, Buffer.from('another'), { ...HEAD, name: 'Another' })).toBe('cannot-keep')
    expect(disk.meanwhile).toBeNull()
    expect(namesIn(elsewhere)).toEqual([])
    expect(namesIn(aside())).toEqual(lay)
  })

  it.each([1, 2, 3, 4, 5])('before asking %i of a read: no byte of the other place is handed out', (nth) => {
    const take = kept()
    samePairElsewhere()
    tradedBeforeAsking(nth)
    expect(takeBytes(dir, take.take)).toBeNull()
    expect(disk.meanwhile).toBeNull()
  })

  it.each([1, 2, 3, 4, 5])('before asking %i of a forget: no file of the other place is removed', (nth) => {
    const take = kept()
    samePairElsewhere()
    const lay = namesIn(elsewhere)
    tradedBeforeAsking(nth)
    forgetTake(dir, take.take)
    expect(disk.meanwhile).toBeNull()
    expect(namesIn(elsewhere)).toEqual(lay)
  })

  it('before the two files of a forget are removed: nothing is removed, and the answer says that nothing lay there', () => {
    const take = kept()
    const lay = namesIn(folder)
    tradedBeforeAsking(3)
    expect(forgetTake(dir, take.take)).toBe('no-take')
    expect(namesIn(aside())).toEqual(lay)
  })
})

describe('a recording whose file bears a second name', () => {
  it('is passed over by the list, and is not read', () => {
    const take = kept()
    linkSync(path.join(folder, `${take.take}.take`), path.join(elsewhere, 'second-name'))
    expect(listTakes(dir)).toEqual({ takes: [], passedOver: 1, more: false })
    expect(takeBytes(dir, take.take)).toBeNull()
  })
})

describe('asking whether there is room', () => {
  it('makes no folder: one that is not there has room', () => {
    expect(noRoomFor(dir, 1)).toBeNull()
    expect(namesIn(dir)).toEqual([])
  })

  it('says that nothing can be kept where the workspace is not there', () => {
    expect(noRoomFor(path.join(dir, 'gone'), 1)).toBe('cannot-keep')
  })
})
