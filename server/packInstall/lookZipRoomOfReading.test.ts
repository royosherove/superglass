import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_LIMITS } from '../../src/extend/packs/archive'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { bytesHanded, bytesOfPacks, countAnew, entriesOfPacks, nameOfPack, SAYS_EXTENSIONS, twelveFullPacks, unpackCalls } from '../../src/extend/packs/testing/roomOfReading'
import type { FullPack } from '../../src/extend/packs/testing/roomOfReading'
import { zipOfEntries } from '../../src/solid/model/testing/repositoryZip'
import { lookAtZip } from './lookZip'

/**
 * The bytes that a look at the zip of a repository unpacks, with the files of the folders "extensions": by
 * counts of the calls of the unpacker and of the bytes that it handed on.
 */

vi.mock('../../src/solid/model/zip', async (original) => (await import('../../src/extend/packs/testing/roomOfReading')).countedZip(await original<typeof import('../../src/solid/model/zip')>()))

const MB = 1024 * 1024
const ROOM = ARCHIVE_LIMITS.unpackedBytes
const PICTURE = PACK_LIMITS.svgBytes
const filesOf = (packs: readonly FullPack[]): number => packs.reduce((sum, { pictures }) => sum + 1 + pictures.length, 0)

beforeEach(countAnew)

describe('the bytes that a look at a zip unpacks, with the files of the folders "extensions"', () => {
  it('is refused by the word of the bound of one reading at a file of "extensions" that holds more than its directory says and than the reading has left: one such file is unpacked', { timeout: 120_000 }, async () => {
    const packs = twelveFullPacks({ holds: MB, says: 0 })
    const look = await lookAtZip(zipOfEntries(await entriesOfPacks(packs)), packs.map((_, at) => nameOfPack(at)), 'top')
    expect([look, unpackCalls.length]).toEqual([{ refused: 'too-much' }, filesOf(packs) + 1])
    expect([bytesHanded() >= bytesOfPacks(packs), bytesHanded() <= ROOM]).toEqual([true, true])
  })

  it('reads the zip twice for a named pack beside a named folder of packs, and each reading counts its own bytes', { timeout: 120_000 }, async () => {
    const alone: FullPack[] = [{ pictures: [...Array.from({ length: 82 }, () => PICTURE), 180_000], beside: [] }]
    const shelf: FullPack[] = Array.from({ length: 11 }, (_, at) => ({ pictures: Array.from({ length: at < 6 ? 8 : 7 }, (_, nth) => (at === 10 && nth === 6 ? 180_000 : PICTURE)), beside: [] }))
    const zip = zipOfEntries([...(await entriesOfPacks(alone)), ...(await entriesOfPacks(shelf, 'shelf'))])
    const look = await lookAtZip(zip, [nameOfPack(0), 'shelf'], 'top')
    expect('refused' in look).toBe(false)
    const [first, second] = [bytesOfPacks(alone), bytesOfPacks(shelf)]
    expect([first <= ROOM, second <= ROOM, unpackCalls.length, bytesHanded()]).toEqual([true, true, filesOf(alone) + filesOf(shelf), first + second])
    expect(bytesHanded() - 12 * SAYS_EXTENSIONS.length).toBe(33_160_000)
  })
})
