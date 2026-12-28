import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import type { ArchiveEntry } from '../../src/extend/packs/archive'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { sha256Of } from '../linkedCopies'
import { extensionsInHand } from './extensionsInHand'
import { lookAt, lookHeld } from './look'
import type { LookedPack } from './look'
import { foldersOpened, lay, seenIn, smallFile } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * A look hands each pack with views and rules a way to read one of them again (`memberAgain`). It reads through
 * the folder that the look holds: what stands under the name of that folder by then is not asked, and the
 * answer carries the SHA-256 of the bytes of the second reading.
 */

const [END] = fileEndsRead('extension')
const TAPERS = JSON.stringify(firings('x-tapers', 'Tapers dipped'))
const WICKS = JSON.stringify(checkedFirst('x-wicks-trimmed'))
const CANDLES: { [name: string]: Laid } = { [`x-tapers${END}`]: TAPERS, [`x-wicks-trimmed${END}`]: WICKS }

let root: string
let made = 0
const lets: (() => void)[] = []

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'candles-again-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  for (const close of lets) close()
  fs.rmSync(root, { recursive: true, force: true })
})

const MOULD = JSON.stringify({ name: 'Mould', hint: 'Holds the wax', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

const holds = (extensions: { [name: string]: Laid } = CANDLES): { [name: string]: Laid } => ({ [PACK_FILE]: smallFile('Candles', 'shapes', 'extensions'), shapes: { 'mould.json': MOULD }, extensions })

/** The pack "candles" in a folder of its own, looked at with its folders still held. `heldOpen` is null for a system that names nothing that a process holds open. */
function candles(heldOpen?: null): { folder: string; pack: LookedPack; close: () => void } {
  made += 1
  const folder = lay(path.join(root, `case-${made}`, 'candles'), holds())
  const { look, close } = lookHeld(folder, heldOpen)
  lets.push(close)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return { folder, pack: look.packs[0], close }
}

const said = (again: ReturnType<NonNullable<LookedPack['memberAgain']>> | undefined): unknown => again && { id: again.member.extension.id, sha256: again.sha256 }

describe('a member of a pack read again through the folder that its look holds', () => {
  it.each([['a system that names what a process holds open', undefined], ['a system that names nothing of it', null]] as const)('answers each member of the first reading with the same SHA-256: %s', (_what, heldOpen) => {
    const { pack } = candles(heldOpen)
    expect(pack.members).toHaveLength(2)
    expect(pack.members!.map(({ member }) => pack.memberAgain!(member.extension.id))).toEqual(pack.members)
    expect(said(pack.memberAgain!('x-tapers'))).toEqual({ id: 'x-tapers', sha256: sha256Of(Buffer.from(TAPERS)) })
  })

  it('opens the file of the one that is asked and no other, and closes what it opened', () => {
    const { pack } = candles()
    const seen = seenIn(() => pack.memberAgain!('x-wicks-trimmed'))
    expect(seen.opened.filter(({ file }) => file.endsWith(END)).map(({ file }) => path.basename(file))).toEqual([`x-wicks-trimmed${END}`])
    expect(foldersOpened(seen.opened).map(({ file }) => path.basename(file))).toEqual(['extensions'])
    expect(seen.opened.every(({ file }) => file.startsWith('/proc/self/fd/'))).toBe(true)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('a file that was written anew answers with the SHA-256 of its bytes now', () => {
    const { folder, pack } = candles()
    const now = JSON.stringify(firings('x-tapers', 'Pillars poured'))
    fs.writeFileSync(path.join(folder, 'extensions', `x-tapers${END}`), now)
    expect(said(pack.memberAgain!('x-tapers'))).toEqual({ id: 'x-tapers', sha256: sha256Of(Buffer.from(now)) })
    expect(pack.members!.find(({ member }) => member.extension.id === 'x-tapers')!.sha256).not.toBe(sha256Of(Buffer.from(now)))
  })

  it.each<[string, (file: string) => void]>([
    ['is gone', (file) => fs.renameSync(file, `${file}.away`)],
    ['is a link to the same bytes', (file) => (fs.renameSync(file, `${file}.away`), fs.symlinkSync(`${file}.away`, file))],
    ['is no JSON now', (file) => fs.writeFileSync(file, 'wax')],
    ['says another id now', (file) => fs.writeFileSync(file, JSON.stringify(firings('x-other', 'Other')))],
  ])('no member where its file %s', (_what, change) => {
    const { folder, pack } = candles()
    change(path.join(folder, 'extensions', `x-tapers${END}`))
    expect(pack.memberAgain!('x-tapers')).toBeNull()
    expect(said(pack.memberAgain!('x-wicks-trimmed'))).toMatchObject({ id: 'x-wicks-trimmed' })
  })

  it('no member under an id that is in no listing, whatever path it writes', () => {
    const { pack } = candles()
    for (const id of ['x-none', '', '..', `../extensions/x-tapers`, `x-tapers${END}`]) expect(pack.memberAgain!(id)).toBeNull()
  })

  /** Lays another pack under the name of the folder that is held; the one that was held stands beside it. */
  const exchanged = (folder: string): void => {
    fs.renameSync(folder, `${folder}-before`)
    lay(folder, holds({ [`x-tapers${END}`]: JSON.stringify(firings('x-tapers', 'Lanterns hung')), [`x-lanterns${END}`]: JSON.stringify(firings('x-lanterns', 'Lanterns')) }))
  }

  it('another folder under the name of the pack: nothing of it is answered', () => {
    const { folder, pack } = candles()
    exchanged(folder)
    expect(JSON.stringify([pack.memberAgain!('x-tapers'), pack.memberAgain!('x-wicks-trimmed')])).not.toMatch(/lantern/i)
    expect(pack.memberAgain!('x-lanterns')).toBeNull()
  })

  it('another folder under the name of the pack, where the folder is reached by its name: no member', () => {
    const { folder, pack } = candles(null)
    exchanged(folder)
    for (const id of ['x-tapers', 'x-lanterns']) expect(pack.memberAgain!(id)).toBeNull()
  })

  it('another folder under the name "extensions" of the pack: no answer bears the SHA-256 of the first reading', () => {
    const { folder, pack } = candles()
    const inside = path.join(folder, 'extensions')
    fs.renameSync(inside, `${inside}-before`)
    lay(inside, { [`x-tapers${END}`]: JSON.stringify(firings('x-tapers', 'Lanterns hung')) })
    expect(pack.memberAgain!('x-tapers')?.sha256).not.toBe(sha256Of(Buffer.from(TAPERS)))
  })

  it('no member once the look let its folders go', () => {
    const { folder, pack, close } = candles()
    close()
    const seen = seenIn(() => expect(pack.memberAgain!('x-tapers')).toBeNull())
    expect(seen.opened).toEqual([])
    const look = lookAt(folder)
    if ('refused' in look) throw new Error('refused')
    expect(look.packs[0].memberAgain!('x-tapers')).toBeNull()
  })

  it('a pack with no members has no way to read one', () => {
    made += 1
    const folder = lay(path.join(root, `case-${made}`, 'plain'), { [PACK_FILE]: smallFile('Plain', 'shapes'), shapes: { 'mould.json': MOULD } })
    const look = lookAt(folder)
    if ('refused' in look) throw new Error('refused')
    expect(look.packs[0].memberAgain).toBeUndefined()
  })
})

describe('a member of a pack in memory read again from the bytes in hand', () => {
  const entryOf = (name: string, text: string): ArchiveEntry => ({ name, path: `extensions/${name}`, kind: 'file', bytes: Buffer.byteLength(text), data: new Uint8Array(Buffer.from(text)) })

  it('answers each member with the SHA-256 of its bytes, for as often as it is asked, and nothing for an id that no file is named by', () => {
    const { held } = extensionsInHand([entryOf(`x-tapers${END}`, TAPERS), entryOf(`x-wicks-trimmed${END}`, WICKS), entryOf('notes.txt', TAPERS)])
    for (const time of [1, 2]) expect([time, said(held.again!('x-tapers')), said(held.again!('x-wicks-trimmed'))]).toEqual([time, { id: 'x-tapers', sha256: sha256Of(Buffer.from(TAPERS)) }, { id: 'x-wicks-trimmed', sha256: sha256Of(Buffer.from(WICKS)) }])
    for (const id of ['x-none', 'notes', '', '..']) expect(held.again!(id)).toBeNull()
  })
})
