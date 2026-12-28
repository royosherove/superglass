import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import { readPack } from '../packs'
import { LOOK_LIMITS } from './look'
import type { MemoryPack } from './look'
import { lookAtZip } from './lookZip'
import { HELLO } from './testing/laid'
import { asWritten, lies, liesWritten, treeOf, withoutPage } from './testing/trees'
import { planInstall, startInstall, WRITE_SAYS, writePack } from './write'

/** The writer of packs takes a pack that the look of a repository zip showed as it takes one of a folder. */

const NOW = new Date('2026-12-12T10:15:00.000Z')

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-write-zip-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A new empty workspace. */
function fresh(): string {
  made += 1
  const folder = path.join(root, `ws-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** The example pack as the look of a zip shows it, under an id; where a row says so, `over` is laid over what its small file says. */
async function fromZip(id = 'hello', over?: Record<string, unknown>): Promise<MemoryPack> {
  const tree = treeOf(HELLO)
  const small = over ? JSON.stringify({ ...(JSON.parse(String(tree[PACK_FILE])) as Record<string, unknown>), ...over }) : tree[PACK_FILE]
  const look = await lookAtZip(await repositoryZip({ [id]: { ...tree, [PACK_FILE]: small } }), [id], 'top')
  const folder = 'refused' in look ? null : look.folders[0]
  if (!folder || 'refused' in folder || folder.packs.length !== 1) throw new Error('the folder is not one pack')
  return folder.packs[0]
}

const shown = ({ id, name, about, release, icons, shapes, faults }: PackRow): Partial<PackRow> => ({ id, name, about, release, icons, shapes, faults })
const write = (workspace: string, pack: MemoryPack, replaces: string | null = null) => writePack(startInstall(workspace), pack, replaces, NOW)
const standing = (workspace: string, id = 'hello'): string => path.join(workspace, 'packs', id)

describe('a pack that was looked at in a repository zip is written into packs/ of a workspace', () => {
  it('lands whole: every file under the name the app made, a plain file of its user alone, a picture as the app writes it out, and the app lists the row that the look showed', async () => {
    const pack = await fromZip()
    const workspace = fresh()

    expect(planInstall(workspace, [pack])).toEqual([{ does: 'install' }])
    expect(lies(workspace)).toEqual([])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })

    const meant = Object.fromEntries(pack.files.map(({ as, entry }) => [as, asWritten(as, Buffer.from(entry.data ?? []))]))
    expect(lies(workspace)).toEqual(['packs/', 'packs/hello/', 'packs/hello/icons/', 'packs/hello/shapes/', ...pack.files.map(({ as }) => `packs/hello/${as} ${meant[as].length}`)].sort())
    for (const { as } of pack.files) {
      const written = path.join(standing(workspace), ...as.split('/'))
      expect([as, fs.readFileSync(written).equals(meant[as]), fs.statSync(written).mode & 0o777]).toEqual([as, true, 0o600])
    }
    expect(shown(readPack(standing(workspace), 'hello').row)).toEqual(shown(pack.row))
    expect(lies(standing(workspace))).toEqual(withoutPage(liesWritten(HELLO)))
  })

  it('leaves alone a pack whose files stand there byte for byte, and replaces one that differs in a byte: the pack that stood lies whole in packs/.removed', async () => {
    const workspace = fresh()
    expect((await write(workspace, await fromZip())).ok).toBe(true)
    const stood = lies(standing(workspace))
    expect(planInstall(workspace, [await fromZip()])).toEqual([{ does: 'same' }])

    const other = await fromZip('hello', { release: '1.0.1' })
    expect(planInstall(workspace, [other])).toEqual([{ does: 'replace', replaces: 'hello' }])
    const answer = await write(workspace, other, 'hello')
    const moved = answer.ok ? answer.moved : null
    expect(moved && path.relative(workspace, path.dirname(path.dirname(moved)))).toBe(path.join('packs', '.removed'))
    expect(moved && lies(moved)).toEqual(stood)
    expect(shown(readPack(standing(workspace), 'hello').row)).toEqual(shown(other.row))
  })

  it('leaves out the 21st pack of a workspace before a byte is written', async () => {
    const workspace = fresh()
    for (let at = 0; at < PACK_LIMITS.packs; at += 1) fs.cpSync(HELLO, standing(workspace, `p${at}`), { recursive: true })
    const stood = lies(workspace)
    expect(planInstall(workspace, [await fromZip('one-more')])).toEqual([{ does: 'left-out', why: WRITE_SAYS.full }])
    expect(lies(workspace)).toEqual(stood)
  })

  it('counts the bytes that it writes toward the bytes of one look, over all packs of an install', async () => {
    const [first, second] = [await fromZip('first'), await fromZip('second')]
    const workspace = fresh()
    const install = startInstall(workspace)
    expect((await writePack(install, first, null, NOW)).ok).toBe(true)
    expect(install.bytes).toBe(first.files.reduce((sum, { writes, entry }) => sum + (writes === undefined ? (entry.data?.length ?? 0) : Buffer.byteLength(writes)), 0))

    install.bytes = LOOK_LIMITS.bytes - 100
    expect(await writePack(install, second, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.noRoom })
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['first'])
  })

  it.each<[string, (pack: MemoryPack) => MemoryPack]>([
    ['a byte of a file in hand was turned after the look', (pack) => {
      const data = pack.files[1].entry.data
      if (data) data[0] ^= 1
      return pack
    }],
    ['the bytes of a file are gone', (pack) => ({ ...pack, files: pack.files.map((file, at) => (at === 1 ? { ...file, entry: { ...file.entry, data: null } } : file)) })],
    ['the written folder says another card than the one that was shown', (pack) => ({ ...pack, card: { ...pack.card, author: 'Somebody else' } })],
  ])('writes nothing where %s: the pack that stood is whole, and no folder is left half written', async (_, turned) => {
    const workspace = fresh()
    expect((await write(workspace, await fromZip())).ok).toBe(true)
    const stood = lies(workspace)

    expect(await write(workspace, turned(await fromZip('hello', { release: '1.0.1' })), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(stood)
  })

  it('a byte that is turned in hand before a new pack is written leaves packs/ empty', async () => {
    const pack = await fromZip()
    const data = pack.files.at(-1)?.entry.data
    if (data) data[data.length - 1] ^= 1
    const workspace = fresh()
    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(['packs/'])
  })
})
