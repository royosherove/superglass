import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { repositoryZip, zipOfEntries } from '../../solid/model/testing/repositoryZip'
import { ARCHIVE_LIMITS, readArchive } from './archive'
import type { ArchiveFolder } from './archive'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { bytesHanded, bytesOfPacks, countAnew, entriesOfPacks, nameOfPack, SAYS_EXTENSIONS, twelveFullPacks, unpackCalls } from './testing/roomOfReading'
import type { BesideFile, FullPack, UnpackCall } from './testing/roomOfReading'

/**
 * The bytes of one reading of the zip of a repository, with the files of the folders "extensions": however a
 * file says its size, one reading hands on what one install reads and no more. Held by counts of the calls of
 * the unpacker and of the bytes that it handed on, never by a clock.
 */

vi.mock('../../solid/model/zip', async (original) => (await import('./testing/roomOfReading')).countedZip(await original<typeof import('../../solid/model/zip')>()))

const [END] = fileEndsRead('extension')
const MB = 1024 * 1024
const ROOM = ARCHIVE_LIMITS.unpackedBytes
const BOUND = PACK_LIMITS.extensionBytes
const WEFT = '{ "made-up": "weft" }'

const namesOf = (packs: readonly FullPack[]): string[] => packs.map((_, at) => nameOfPack(at))
const filesOf = (packs: readonly FullPack[]): number => packs.reduce((sum, { pictures }) => sum + 1 + pictures.length, 0)

/** A call of the unpacker that was given what the reading had left, less than one file may be long, and passed it. */
const passedTheRoom = ({ most, ended }: UnpackCall): boolean => ended === 'too-large' && most !== undefined && most < BOUND

const whyOf = async (zip: Blob, folders: string[]): Promise<{ why: string; folders: ArchiveFolder[] }> => {
  const answer = await readArchive(zip, folders)
  return answer.ok ? { why: 'read', folders: answer.folders } : { why: answer.why, folders: [] }
}

/** Of each file of "extensions" that was handed: its size as it is said, and whether it holds bytes. */
const besideOf = (folders: readonly ArchiveFolder[]): Array<[number | null, boolean]> => folders.flatMap(({ extensions }) => extensions.map(({ bytes, data }): [number | null, boolean] => [bytes, data !== null]))

beforeEach(countAnew)

describe('the bytes of one reading of a zip, with the files of the folders "extensions"', () => {
  it('ends in the word of its bound at a file of "extensions" that holds more than its directory says and than the reading has left: nothing is handed, and no file is unpacked after it', { timeout: 120_000 }, async () => {
    const packs = twelveFullPacks({ holds: MB, says: 0 })
    const { why } = await whyOf(zipOfEntries(await entriesOfPacks(packs)), namesOf(packs))
    expect([why, unpackCalls.length, unpackCalls.findIndex(passedTheRoom)]).toEqual(['too-much', filesOf(packs) + 1, filesOf(packs)])
    expect([bytesHanded() >= bytesOfPacks(packs), bytesHanded() <= ROOM]).toEqual([true, true])
  })

  it('reads the same twelve packs where their files of "extensions" say their true sizes: each is handed with its size and without bytes, and the unpacker is asked for none', { timeout: 120_000 }, async () => {
    const packs = twelveFullPacks({ holds: BOUND })
    const { why, folders } = await whyOf(zipOfEntries(await entriesOfPacks(packs)), namesOf(packs))
    expect([why, unpackCalls.length, bytesHanded()]).toEqual(['read', filesOf(packs), bytesOfPacks(packs)])
    expect(besideOf(folders)).toEqual(Array.from({ length: 144 }, () => [BOUND, false]))
  })

  it('hands a file that holds more than 200,000 bytes, while the reading has more room than that, as one byte over without bytes, and counts it so: a true file after it finds no room', { timeout: 120_000 }, async () => {
    const pictures = [...Array.from({ length: 82 }, () => PACK_LIMITS.svgBytes), 77_000]
    const packs: FullPack[] = [{ pictures, beside: [{ holds: BOUND + 1, says: 900 }, { holds: 150_000 }, { holds: 90_000 }] }]
    const left = ROOM - bytesOfPacks(packs)
    expect([left > BOUND + 1 + 90_000, left < BOUND + 1 + 150_000]).toEqual([true, true])
    const { why, folders } = await whyOf(zipOfEntries(await entriesOfPacks(packs)), namesOf(packs))
    expect([why, besideOf(folders)]).toEqual(['read', [[BOUND + 1, false], [150_000, false], [90_000, true]]])
    expect([unpackCalls.length, bytesHanded() <= ROOM]).toEqual([filesOf(packs) + 2, true])
  })

  it('over forty zips of seeded packs, pictures and files of "extensions" that say 0 bytes to 4,294,967,295 and hold nothing to 1 MB, hands on 16 MB a reading at the most and unpacks no file after one that passed the room', { timeout: 900_000 }, async () => {
    let seed = 20261227
    const next = (below: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % below
    }
    const WITHIN = [0, 1, 900, BOUND - 1, BOUND]
    const PAST = [BOUND + 1, MB]
    const one = (): BesideFile => {
      const what = next(10)
      const within = WITHIN[next(WITHIN.length)]
      if (what < 4) return { holds: within }
      if (what < 8) return { holds: PAST[next(PAST.length)], says: WITHIN[next(WITHIN.length)] }
      if (what === 8) return { holds: [...WITHIN, ...PAST][next(7)], says: 4_294_967_295 }
      return { holds: within, says: WITHIN[next(WITHIN.length)] }
    }
    const ended: Record<string, number> = {}
    let most = 0
    let after = 0
    for (let zipAt = 0; zipAt < 40; zipAt += 1) {
      const packs: FullPack[] = Array.from({ length: 1 + next(12) }, () => ({ pictures: [], beside: Array.from({ length: 1 + next(12) }, one) }))
      // The pictures, all of true sizes, leave a room of the seed: under one file, a file or two, and some MB.
      const room = [next(BOUND), BOUND + 1 + next(2 * BOUND), MB + next(4 * MB)][next(3)]
      let pictures = ROOM - packs.length * SAYS_EXTENSIONS.length - room
      for (let at = 0; pictures > 0; at += 1) {
        const bytes = Math.min(pictures, PACK_LIMITS.svgBytes)
        packs[at % packs.length].pictures.push(bytes)
        pictures -= bytes
      }
      countAnew()
      const { why, folders } = await whyOf(zipOfEntries(await entriesOfPacks(packs)), namesOf(packs))
      ended[why] = (ended[why] ?? 0) + 1
      most = Math.max(most, bytesHanded())
      const passed = unpackCalls.findIndex(passedTheRoom)
      if (passed !== -1) after += unpackCalls.length - 1 - passed
      expect([zipAt, passed === -1 || why === 'too-much']).toEqual([zipAt, true])
      // A file holds bytes only where it says its true size; one that holds more than a file may be long never does.
      const held = packs.flatMap(({ beside }) => beside)
      const handed = folders.flatMap(({ extensions }) => extensions)
      for (const [at, { bytes, data }] of handed.entries()) {
        const { holds, says = holds } = held[at]
        expect([zipAt, at, data === null || (holds === says && data.length === holds)]).toEqual([zipAt, at, true])
        if (holds > BOUND) expect([zipAt, at, data, bytes === BOUND + 1 || bytes === says]).toEqual([zipAt, at, null, true])
      }
    }
    expect([most <= ROOM, after]).toEqual([true, 0])
    expect(ended).toEqual({ 'too-much': 31, read: 8, lies: 1 })
  })

  it('reads a pack that says the key and is asked beside its own folder "extensions" as a named folder: the files of that folder hold the same bytes, and under their own name they are left unread', async () => {
    const zip = await repositoryZip({ looms: { [PACK_FILE]: SAYS_EXTENSIONS, extensions: { [`x-weft${END}`]: WEFT } } })
    const alone = await whyOf(zip, ['looms'])
    countAnew()
    const both = await whyOf(zip, ['looms', 'looms/extensions'])
    expect([alone.why, both.why]).toEqual(['read', 'read'])
    expect(both.folders[0]).toEqual(alone.folders[0])
    expect(both.folders[0].extensions.map(({ name, data }) => [name, data && new TextDecoder().decode(data)])).toEqual([[`x-weft${END}`, WEFT]])
    expect(both.folders[1].entries.map(({ name, data }) => [name, data])).toEqual([[`x-weft${END}`, null]])
    expect(unpackCalls.length).toBe(2)
  })
})
