import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARCHIVE_LIMITS, readArchive } from '../../src/extend/packs/archive'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { judgeEntries } from '../../src/extend/packs/tree'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { MOST_BYTES } from '../outside'
import { entriesOfFolder } from './folder'
import { LOOK_LIMITS } from './look'
import { lay, SVG } from './testing/laid'

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-archive-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** One small pack with everything a stranger's folder may hold: laid on a disk and packed into a zip from this one description. */
const pack: Held = {
  [PACK_FILE]: '{}',
  'README.md': 'a page',
  'notes.txt': 'a file of another kind',
  'link.svg': { link: 'icons/a.svg' },
  icons: { 'a.svg': SVG, 'b.svg': `${SVG} `, 'Twin.svg': SVG, 'twin.svg': SVG, 'heavy.svg': PACK_LIMITS.svgBytes + 1, deeper: { 'c.svg': SVG } },
  shapes: { 'thing.json': '{"name":"Thing"}', 'thing.svg': SVG },
  more: { 'one.json': '{}' },
}

describe('one judge says what a pack is, however its files came', () => {
  it('a pack in a folder of this computer and the same pack in the zip of a repository hand the same entries in the same order, and the judge takes and leaves the same', async () => {
    const folder = lay(path.join(root, 'pack'), pack)
    const onDisk = entriesOfFolder(folder)
    const answer = await readArchive(await repositoryZip({ pack }), ['pack'])
    if (!answer.ok) throw new Error(answer.why)
    const [inZip] = answer.folders
    const named = (entries: readonly { path: string; kind: string }[]): unknown[] => entries.map((entry) => [entry.path, entry.kind])
    expect(named(inZip.entries)).toEqual(named(onDisk.entries))
    expect(inZip.folders).toEqual(onDisk.folders.map(({ name }) => name))

    const unpacked = inZip.entries.filter((entry) => entry.bytes !== null)
    expect(unpacked.map((entry) => entry.path)).toEqual([PACK_FILE, 'icons/Twin.svg', 'icons/a.svg', 'icons/b.svg', 'icons/heavy.svg', 'icons/twin.svg', 'shapes/thing.json', 'shapes/thing.svg'])
    for (const { path: inPack, bytes, data } of unpacked) {
      expect([inPack, bytes]).toEqual([inPack, onDisk.entries.find((entry) => entry.path === inPack)?.bytes])
      if (data) expect([inPack, Buffer.from(data).equals(fs.readFileSync(path.join(folder, inPack)))]).toEqual([inPack, true])
    }

    const [ofDisk, ofZip] = [judgeEntries(onDisk.entries), judgeEntries(inZip.entries)]
    if (!ofDisk.ok || !ofZip.ok) throw new Error('the pack was not judged')
    expect(ofZip.files.map((file) => file.as)).toEqual(ofDisk.files.map((file) => file.as))
    expect(ofZip.left).toEqual(ofDisk.left)
    expect(ofZip.left).toMatchObject({ links: 1, twins: 1, heavy: 1 })
    expect(ofZip.files.map((file) => file.as)).toEqual([PACK_FILE, 'icons/Twin.svg', 'icons/a.svg', 'icons/b.svg', 'shapes/thing.json', 'shapes/thing.svg'])
  })

  it('reads of a zip what one install reads: a zip as long as one answer of another computer may be, and unpacked what one look takes', () => {
    expect([ARCHIVE_LIMITS.zipBytes, ARCHIVE_LIMITS.unpackedBytes]).toEqual([MOST_BYTES, LOOK_LIMITS.bytes])
  })
})
