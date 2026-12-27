import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { markWritten } from '../../model/formatMarks'
import { fileEntry, repositoryZip, TOP, zipOfEntries } from '../../solid/model/testing/repositoryZip'
import type { Held, Kept } from '../../solid/model/testing/repositoryZip'
import { readArchive } from './archive'
import type { ArchiveFolder } from './archive'
import { PACK_FILE, PACK_FILES_READ, PACK_LIMITS } from './manifest'
import { askedOf, countAnew, SAYS_EXTENSIONS, unpackCalls } from './testing/roomOfReading'

/**
 * Which packs of the zip of a repository have the files of their folder "extensions" unpacked: those whose
 * small file says that the pack brings them, as the look before an install reads that file. Held by the names
 * of the zip of which a byte was asked and by the calls of the unpacker.
 */

vi.mock('../../solid/model/zip', async (original) => (await import('./testing/roomOfReading')).countedZip(await original<typeof import('../../solid/model/zip')>()))

const [END] = fileEndsRead('extension')
const [, EARLIER] = PACK_FILES_READ
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>'
const WEFT = '{ "made-up": "weft" }'
const WEFT_FILE = `x-weft${END}`
const INSIDE = 'looms/extensions/'

const small = (brings: unknown, version = 1): string => JSON.stringify({ format: markWritten('pack'), version, name: 'Looms', brings })
const PICTURES_ALONE = small({ icons: { contract: 1 } })
const keyAs = (under: unknown): string => small({ icons: { contract: 1 }, extensions: under })

const pack = (smallFile: Held, extensions: Kept = { [WEFT_FILE]: WEFT }): Held => ({ ...smallFile, icons: { 'shuttle.svg': SVG }, extensions })

const loomsOf = async (zip: Blob): Promise<ArchiveFolder | string> => {
  const answer = await readArchive(zip, ['looms'])
  return answer.ok ? answer.folders[0] : answer.why
}

/** What was read of the folder "extensions" of the pack "looms": the names of that folder of which a byte was asked, the files that were handed, and the calls of the unpacker. */
async function besideRead(zip: Blob): Promise<{ asked: string[]; handed: Array<[string, boolean]>; calls: number }> {
  const { names } = await askedOf(zip, (file) => readArchive(file, ['looms']))
  countAnew()
  const looms = await loomsOf(zip)
  if (typeof looms === 'string') throw new Error(looms)
  return { asked: names.filter((name) => name.startsWith(INSIDE)), handed: looms.extensions.map(({ name, data }): [string, boolean] => [name, data !== null]), calls: unpackCalls.length }
}

const NOTHING = { asked: [], handed: [] }

beforeEach(countAnew)

describe('the folder "extensions" of a pack whose small file does not say that it brings its files', () => {
  it.each<[string, Held]>([
    ['two files', { [WEFT_FILE]: WEFT, [`x-warp${END}`]: WEFT }],
    ['forty files', Object.fromEntries(Array.from({ length: 40 }, (_, n) => [`x-${String(n).padStart(2, '0')}${END}`, WEFT]))],
    ['twelve files of 200,000 bytes', Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`x-${String(n).padStart(2, '0')}${END}`, PACK_LIMITS.extensionBytes]))],
  ])('with %s is asked for no byte: the unpacker is called for the two files of the pack, and the folder stands among the folders by its name', async (_, extensions) => {
    const zip = await repositoryZip({ looms: pack({ [PACK_FILE]: PICTURES_ALONE }, extensions) })
    expect(await besideRead(zip)).toEqual({ ...NOTHING, calls: 2 })
    const looms = await loomsOf(zip)
    expect(typeof looms === 'string' ? looms : [looms.folders, looms.entries.map(({ path }) => path)]).toEqual([['extensions'], [PACK_FILE, 'icons/shuttle.svg']])
  })

  it.each<[string, object]>([
    ['says one byte more than it holds', { says: WEFT.length + 1 }],
    ['says one byte fewer than it holds', { says: WEFT.length - 1 }],
    ['bears another name in its own head', { headName: `${TOP}/${INSIDE}x-warp${END}` }],
  ])('reads the zip where a file of that folder %s; where the small file says the key, such a zip is refused whole', async (_, other) => {
    const zipOf = async (smallFile: string): Promise<Blob> => zipOfEntries([await fileEntry(`${TOP}/looms/${PACK_FILE}`, smallFile), { ...(await fileEntry(`${TOP}/${INSIDE}${WEFT_FILE}`, WEFT)), ...other }])
    expect(await besideRead(await zipOf(PICTURES_ALONE))).toEqual({ ...NOTHING, calls: 1 })
    expect(await loomsOf(await zipOf(SAYS_EXTENSIONS))).toBe('lies')
  })

  it.each<[string, Kept]>([
    ['a folder', { 'inside.txt': 'no small file' }],
    ['a link', { link: 'elsewhere' }],
    ['a file of 20,001 bytes', SAYS_EXTENSIONS.padEnd(PACK_LIMITS.manifestBytes + 1)],
    ['a text that is no JSON', `${SAYS_EXTENSIONS} and more`],
    ['a file of a later version', small({ extensions: { contract: 1 } }, 2)],
    ['a file that says 7 under the key', keyAs(7)],
    ['a file that says a text under the key', keyAs('one')],
    ['a file that says null under the key', keyAs(null)],
    ['a file that says a list under the key', keyAs([{ contract: 1 }])],
    ['a file that says an empty object under the key', keyAs({})],
    ['a file that says the contract 0', keyAs({ contract: 0 })],
    ['a file that says the contract 1.5', keyAs({ contract: 1.5 })],
    ['a file that says the contract 2', keyAs({ contract: 2 })],
  ])('is asked for no byte where %s stands under the name of the small file', async (_, under) => {
    const { asked, handed } = await besideRead(await repositoryZip({ looms: pack({ [PACK_FILE]: under }) }))
    expect({ asked, handed }).toEqual(NOTHING)
  })
})

describe('the folder "extensions" of a pack whose small file says that it brings its files', () => {
  const READ = { asked: [`${INSIDE}${WEFT_FILE}`], handed: [[WEFT_FILE, true]] }

  it.each<[string, Held]>([
    ['says it plainly', { [PACK_FILE]: SAYS_EXTENSIONS }],
    ['says it and more beside the contract', { [PACK_FILE]: keyAs({ contract: 1, more: true }) }],
    ['bears the earlier name', { [EARLIER]: SAYS_EXTENSIONS }],
    ['begins with a mark of byte order', { [PACK_FILE]: `${String.fromCharCode(65279)}${SAYS_EXTENSIONS}` }],
    ['stands beside one of the earlier name that does not say it', { [PACK_FILE]: SAYS_EXTENSIONS, [EARLIER]: PICTURES_ALONE }],
  ])('is unpacked where the small file %s', async (_, smallFile) => {
    const { asked, handed } = await besideRead(await repositoryZip({ looms: pack(smallFile) }))
    expect({ asked, handed }).toEqual(READ)
  })

  it('is unpacked of the top of a repository that is one pack and says it', async () => {
    const answer = await readArchive(await repositoryZip(pack({ [PACK_FILE]: SAYS_EXTENSIONS })), [''])
    expect(answer.ok && answer.folders[0].extensions.map(({ path, data }) => [path, data && new TextDecoder().decode(data)])).toEqual([[`extensions/${WEFT_FILE}`, WEFT]])
  })

  it('is asked for no byte where the small file of today does not say the key and one of the earlier name beside it does: the first name is the small file', async () => {
    const { asked, handed } = await besideRead(await repositoryZip({ looms: pack({ [PACK_FILE]: PICTURES_ALONE, [EARLIER]: SAYS_EXTENSIONS }) }))
    expect({ asked, handed }).toEqual(NOTHING)
  })
})
