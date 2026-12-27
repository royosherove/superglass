import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { KIND_FOLDER_SAYS } from '../packs'
import { LOOK_LIMITS, lookAt } from './look'
import type { Looked, LookedPack } from './look'
import { foldersOpened, lay, seenIn, smallFile } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * One look opens the folder of a pack one time and reads its listing and every file of it through that opening:
 * the small file, the shapes, the pictures and the views and rules of one pack are of one folder, whatever
 * stands under the name of that folder at a later step. Every folder that is opened is closed.
 */

const [END] = fileEndsRead('extension')
const picture = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`
const shape = (name: string, hint: string): string => JSON.stringify({ name, hint, group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

/** A pack "Spinning" with a shape, a picture and a view. */
const SPINNING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Spinning', 'shapes', 'icons', 'extensions'),
  shapes: { 'wheel.json': shape('Wheel', 'Spins wool into yarn') },
  icons: { 'spindle.svg': picture('#2f6fde') },
  extensions: { [`x-skeins${END}`]: JSON.stringify(firings('x-skeins', 'Skeins')) },
}
/** Another pack under the same names of files, with other words in each: no word of it may be said of the first. */
const DYEING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Dyeing', 'shapes', 'icons', 'extensions'),
  shapes: { 'wheel.json': shape('Vat', 'Steeps yarn in madder') },
  icons: { 'spindle.svg': picture('#b3261e') },
  extensions: { [`x-skeins${END}`]: JSON.stringify(firings('x-mordants', 'Mordants')) },
}
const OF_THE_OTHER = /Dyeing|Vat|madder|b3261e|mordants/i
const NOT_STAYED = KIND_FOLDER_SAYS.moved('extensions')

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'spinning-once-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** The pack "spinning" in a folder of its own, with the other pack beside it. */
function spinning(holds: { [name: string]: Laid } = SPINNING): { folder: string; other: string } {
  made += 1
  const around = path.join(root, `case-${made}`)
  return { folder: lay(path.join(around, 'spinning'), holds), other: lay(path.join(around, 'beside'), DYEING) }
}

const looked = (folder: string): Looked => {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return look
}

/** Looks at `folder` and lays, one time, the other pack under its name before the first opening that `at` says. */
function lookedWithSwap(folder: string, other: string, at: (file: string, earlier: readonly string[]) => boolean): { pack: LookedPack; closedAll: boolean } {
  const earlier: string[] = []
  let done = false
  let packs: LookedPack[] = []
  const seen = seenIn(
    () => (packs = looked(folder).packs),
    (file) => {
      if (!done && at(file, earlier)) {
        done = true
        fs.renameSync(folder, `${folder}-first`)
        fs.renameSync(other, folder)
      }
      earlier.push(file)
    },
  )
  expect(done).toBe(true)
  expect(packs).toHaveLength(1)
  return { pack: packs[0], closedAll: seen.closed === seen.opened.length }
}

const isSmallFile = (file: string): boolean => path.basename(file) === PACK_FILE
const idsOf = ({ members }: LookedPack): string[] => (members ?? []).map(({ member }) => member.extension.id)
/** Everything that a look says of a pack and hands to the writer, but for where its files lie. */
const said = ({ row, card, members, files }: LookedPack): string => JSON.stringify({ row, card, members, files: files.map(({ as, sha256, writes }) => ({ as, sha256, writes })) })

describe('a look at a pack where another folder is laid under the name of its folder at a step', () => {
  it.each<[string, (file: string, earlier: readonly string[]) => boolean]>([
    ['between the listing and the small file', (file) => isSmallFile(file)],
    ['between the small file and its folder of extensions', (_file, earlier) => earlier.some(isSmallFile)],
    ['before its first shape', (file) => path.basename(file) === 'wheel.json'],
  ])('%s: says the pack that it first opened, with its shape and its picture, and nothing of the other folder', (_step, at) => {
    const { folder, other } = spinning()
    const { pack, closedAll } = lookedWithSwap(folder, other, at)
    expect(pack.row.name).toBe('Spinning')
    expect(pack.row.faults).toEqual([])
    expect(pack.files.map(({ as }) => as).sort()).toEqual(['icons/spindle.svg', PACK_FILE, 'shapes/wheel.json'].sort())
    expect(said(pack)).toMatch(/Wheel/)
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    // The name of the pack's folder did not stay: no view is said, as where a link is laid there.
    expect(idsOf(pack)).toEqual([])
    expect(pack.card.left[0]).toBe(NOT_STAYED)
    expect(closedAll).toBe(true)
  })

  it('between its last picture and its first file of extensions: says no view, and nothing of the other folder', () => {
    const { folder, other } = spinning()
    const { pack, closedAll } = lookedWithSwap(folder, other, (file) => file.endsWith(END))
    expect(pack.row.name).toBe('Spinning')
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    expect(idsOf(pack)).toEqual([])
    expect(pack.card.left[0]).toBe(NOT_STAYED)
    expect(closedAll).toBe(true)
  })

  it('says the same of a pack at rest as of that pack with the other folder laid under its name after the look', () => {
    const { folder, other } = spinning()
    const [pack] = looked(folder).packs
    expect(idsOf(pack)).toEqual(['x-skeins'])
    fs.renameSync(folder, `${folder}-first`)
    fs.renameSync(other, folder)
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    expect(looked(folder).packs[0].row.name).toBe('Dyeing')
  })
})

describe('what one look of one pack opens', () => {
  it('opens the folder of the pack as a folder one time by its name, and no file and no listing by a path under that name', () => {
    const { folder } = spinning()
    const seen = seenIn(() => looked(folder))
    expect(foldersOpened(seen.opened).filter(({ file }) => file === folder)).toHaveLength(1)
    expect(seen.opened.filter(({ file }) => file.startsWith(folder)).map(({ file }) => file)).toEqual([folder])
    expect(seen.listed.filter((file) => file.startsWith(folder))).toEqual([])
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('opens each folder of the pack that it enters one time, through the folder of the pack', () => {
    const { folder } = spinning()
    const seen = seenIn(() => looked(folder))
    const inside = foldersOpened(seen.opened).map(({ file }) => file).filter((file) => file !== folder)
    expect(inside.map((file) => path.basename(file)).sort()).toEqual(['extensions', 'icons', 'shapes'])
    expect(inside.every((file) => /^\/proc\/self\/fd\/\d+\/[a-z]+$/.test(file))).toBe(true)
  })

  it.each<[string, { [name: string]: Laid }]>([
    ['a pack with a fault', { ...SPINNING, [PACK_FILE]: '{ no pack' }],
    ['a pack that does not say that it brings extensions', { ...SPINNING, [PACK_FILE]: smallFile('Spinning', 'shapes', 'icons') }],
    ['a folder of pictures with no small file', { icons: { 'spindle.svg': picture('#2f6fde') } }],
    ['a folder with nothing in it', {}],
  ])('closes as many openings as it made, of %s', (_what, holds) => {
    const { folder } = spinning(holds)
    const seen = seenIn(() => looked(folder))
    expect(seen.threw).toBe(false)
    expect(foldersOpened(seen.opened).filter(({ file }) => file === folder)).toHaveLength(1)
    expect(seen.closed).toBe(seen.opened.length)
  })
})

describe('the folders that a look holds', () => {
  /** How many openings this process holds. */
  const held = (): number => fs.readdirSync('/proc/self/fd').length

  it('holds 38 folders at the most for a folder of twelve packs that each bring shapes, pictures and views, and lets all go', () => {
    made += 1
    const around = path.join(root, `case-${made}`, 'twelve')
    for (let at = 0; at < LOOK_LIMITS.packs; at += 1) lay(path.join(around, `spinning-${String(at).padStart(2, '0')}`), SPINNING)
    const before = held()
    let most = before
    let look: Looked | undefined
    const seen = seenIn(
      () => (look = looked(around)),
      () => (most = Math.max(most, held())),
    )
    expect(look?.several).toBe(true)
    expect(look?.packs.map(({ row }) => row.faults.length)).toEqual(Array.from({ length: LOOK_LIMITS.packs }, () => 0))
    expect(foldersOpened(seen.opened).filter(({ file }) => file.startsWith(around)).map(({ file }) => file)).toEqual([around])
    // The folder of packs, of each pack its own folder with its shapes and its pictures, and one folder of extensions at a time.
    expect(most - before).toBe(1 + LOOK_LIMITS.packs * 3 + 1)
    expect(seen.closed).toBe(seen.opened.length)
    expect(held()).toBe(before)
  })

  it('leaves as many openings after a thousand looks as stood before the first', () => {
    const { folder } = spinning()
    const before = held()
    for (let at = 0; at < 1000; at += 1) looked(folder)
    expect(held()).toBe(before)
  })
})

describe('a pack that is reached another way than by the plain name of its folder', () => {
  it.each<[string, (folder: string) => string]>([
    ['with a slash at its end', (folder) => `${folder}${path.sep}`],
    ['with a dot at its end', (folder) => path.join(folder, '.') + `${path.sep}.`],
    ['with two dots at its end', (folder) => `${folder}${path.sep}shapes${path.sep}..`],
    ['through a link higher in its path', (folder) => {
      const via = path.join(path.dirname(path.dirname(folder)), `via-${path.basename(path.dirname(folder))}`)
      fs.symlinkSync(path.dirname(folder), via)
      return path.join(via, path.basename(folder))
    }],
  ])('%s: says what the plain name says', (_way, typed) => {
    const { folder } = spinning()
    const plain = looked(folder).packs.map(said)
    expect(looked(typed(folder)).packs.map(said)).toEqual(plain)
    expect(plain[0]).toMatch(/x-skeins/)
  })

  it('inside a folder of packs: says what the look of its own folder says', () => {
    const { folder } = spinning()
    const around = looked(path.dirname(folder))
    expect(around.several).toBe(true)
    expect(around.packs.map(({ row }) => row.id)).toEqual(['beside', 'spinning'])
    expect(said(around.packs[1])).toBe(said(looked(folder).packs[0]))
  })
})
