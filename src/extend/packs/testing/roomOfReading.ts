/**
 * FOR TESTS ALONE: what one reading of the zip of a repository unpacks, by counts: a count laid around the
 * unpacker of zips, which changes no answer, the names of a zip of which a byte was asked, and the entries of
 * packs whose pictures fill the bytes of one reading. Every size is a row's own.
 */
import { fileEndsRead } from '../../../model/fileEnds'
import { markWritten } from '../../../model/formatMarks'
import { fileEntry, folderEntry, TOP } from '../../../solid/model/testing/repositoryZip'
import { watched } from '../../../solid/model/testing/zipFile'
import type { Packed } from '../../../solid/model/testing/zipFile'
import type * as Zip from '../../../solid/model/zip'
import { PACK_FILE, PACK_LIMITS } from '../manifest'

/** One call of the unpacker: the bound it was given, the bytes it handed to its taker, and how it ended. */
export interface UnpackCall {
  most: number | undefined
  handed: number
  ended: string
}

/** Every call of the unpacker since `countAnew`, in its order. */
export const unpackCalls: UnpackCall[] = []

export const countAnew = (): void => {
  unpackCalls.length = 0
}

export const bytesHanded = (): number => unpackCalls.reduce((sum, { handed }) => sum + handed, 0)

/** The module of the reader of zips with the count around `unpack`: a row lays it in the module's place. */
export function countedZip(real: typeof Zip): typeof Zip {
  const unpack: typeof real.unpack = async (file, directory, entry, take, most) => {
    const call: UnpackCall = { most, handed: 0, ended: '' }
    unpackCalls.push(call)
    const counted = (bytes: Uint8Array): boolean => {
      call.handed += bytes.length
      return take(bytes)
    }
    const ended = await real.unpack(file, directory, entry, counted, most)
    call.ended = ended
    return ended
  }
  return { ...real, unpack }
}

/**
 * The names under the top folder of which a byte was asked while `read` ran over the zip, how many bytes of the
 * zip were asked for in all, and in how many askings.
 */
export async function askedOf(zip: Blob, read: (file: Blob) => Promise<unknown>): Promise<{ names: string[]; bytes: number; times: number }> {
  // A row lays this file's count in the place of the reader of zips, so the reader is asked for here and not at the head.
  const { directoryOf } = await import('../../../solid/model/zip')
  const directory = await directoryOf(zip)
  if (!directory.ok) throw new Error(directory.why)
  const { file, asked } = watched(zip)
  await read(file)
  const names = new Set<string>()
  for (const [from] of asked.filter(([at]) => at < directory.at && at > 0)) {
    const entry = directory.entries.findLast((listed) => listed.at <= from)
    if (entry) names.add(new TextDecoder().decode(entry.name).slice(TOP.length + 1))
  }
  return { names: [...names].sort(), bytes: asked.reduce((sum, [from, to]) => sum + to - from, 0), times: asked.length }
}

const [END] = fileEndsRead('extension')

/** A small file that says that its pack brings pictures and files of extensions. */
export const SAYS_EXTENSIONS = JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Looms', brings: { icons: { contract: 1 }, extensions: { contract: 1 } } })

/** A file of the folder "extensions" of a pack: what it holds, and what the directory says of its size where that is another thing. */
export interface BesideFile {
  holds: number
  says?: number
}

/** One pack of a zip: the sizes of its pictures, each a true size, and the files of its folder "extensions" in the order of their names. */
export interface FullPack {
  pictures: number[]
  beside: BesideFile[]
}

export const nameOfPack = (at: number): string => `loom-${String(at).padStart(2, '0')}`
export const nameOfBeside = (at: number): string => `x-${String(at).padStart(2, '0')}${END}`

/** A file of so many bytes of nothing, packed once however many names bear it. */
const packedOnce = new Map<number, Promise<Packed>>()
const ofBytes = (bytes: number): Promise<Packed> => {
  const packed = packedOnce.get(bytes) ?? fileEntry('', bytes)
  packedOnce.set(bytes, packed)
  return packed
}

/** The entries of these packs, each in a folder of its own at the top of the repository or under `inside`. */
export async function entriesOfPacks(packs: readonly FullPack[], inside = ''): Promise<Packed[]> {
  const entries: Packed[] = inside === '' ? [] : [folderEntry(`${TOP}/${inside}`)]
  for (const [at, { pictures, beside }] of packs.entries()) {
    const folder = `${TOP}/${inside === '' ? '' : `${inside}/`}${nameOfPack(at)}`
    entries.push(await fileEntry(`${folder}/${PACK_FILE}`, SAYS_EXTENSIONS))
    for (const [nth, bytes] of pictures.entries()) entries.push({ ...(await ofBytes(bytes)), name: `${folder}/icons/p${String(nth).padStart(2, '0')}.svg` })
    for (const [nth, { holds, says }] of beside.entries()) entries.push({ ...(await ofBytes(holds)), name: `${folder}/extensions/${nameOfBeside(nth)}`, ...(says !== undefined && { says }) })
  }
  return entries
}

/** The bytes that the pictures and the small files of these packs unpack to. */
export const bytesOfPacks = (packs: readonly FullPack[]): number => packs.reduce((sum, { pictures }) => sum + SAYS_EXTENSIONS.length + pictures.reduce((of, bytes) => of + bytes, 0), 0)

const PICTURE = PACK_LIMITS.svgBytes

/**
 * Twelve packs whose pictures, all of true sizes, leave fewer bytes of one reading than one file of extensions
 * may be long: 82 pictures of 200,000 bytes and one of 180,000. Each pack holds twelve files in its folder
 * "extensions", as `beside` says them.
 */
export const twelveFullPacks = (beside: BesideFile): FullPack[] =>
  Array.from({ length: 12 }, (_, at) => ({
    pictures: at < 10 ? Array.from({ length: 7 }, () => PICTURE) : at === 10 ? Array.from({ length: 6 }, () => PICTURE) : [...Array.from({ length: 6 }, () => PICTURE), 180_000],
    beside: Array.from({ length: 12 }, () => ({ ...beside })),
  }))
