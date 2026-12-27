import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { SAMPLE_LIMITS } from '../../src/extend/packs/sampleFiles'
import type { SampleFile } from '../../src/extend/packs/sampleFiles'
import { textIn } from '../packs'
import { bytesOfEntry } from './look'
import type { MemoryPack } from './look'
import type { Planned } from './write'

/**
 * The files of the samples of the packs of one look, for its answer: of each pack that an install would write,
 * the samples that its card names, each with the text of its shape's file and of its picture.
 *
 * - THE BYTES ARE THOSE THAT THE LOOK HOLDS IN MEMORY (`bytesOfEntry`): no file is opened, nothing more is asked
 *   of any host, and nothing is kept.
 * - EVERY BOUND IS ASKED BEFORE A TEXT IS LAID (`SAMPLE_LIMITS`): a picture of more bytes than one picture may
 *   have is not handed. The samples of one answer take so many bytes in it and no more, as JSON writes them: at
 *   the first picture that does not fit, that picture and every picture after it are left out, and at the first
 *   file of a shape that does not fit, so is every text after it. Such a sample comes with what is left of it,
 *   down to its id alone.
 * - A PICTURE WHOSE WORDS THE LOOK LAID AS PATHS IS HANDED AS AN INSTALL WRITES IT (`LookedFile.writes`), held to
 *   the same bounds as counted on what is handed: the page leaves the words of a picture out, so the sample
 *   shows them as the installed pack will.
 */

/** What the samples of one answer may still take: so many bytes, and whether a picture is still handed. */
interface Room {
  bytes: number
  pictures: boolean
}

type SampleEntry = MemoryPack['files'][number]

/** The bytes that a text takes in an answer. */
const inAnswer = (text: string): number => Buffer.byteLength(JSON.stringify(text))

/** The text of a file of a look; null where there is none of `most` bytes at the most. */
function textOf(file: SampleEntry | undefined, most: number): string | null {
  const bytes = file ? bytesOfEntry(file.entry, most) : null
  return bytes === null ? null : textIn(bytes)
}

/** The picture of a sample: what an install writes of it where the look laid its words as paths, else the bytes that the look holds; null where there is none within the bytes of a sample's picture. */
function pictureOf(file: SampleEntry | undefined): string | null {
  if (!file?.worded || file.writes === undefined) return textOf(file, SAMPLE_LIMITS.pictureBytes)
  return Buffer.byteLength(file.writes) <= SAMPLE_LIMITS.pictureBytes ? file.writes : null
}

/** Whether the answer has room for a text; the room is taken where it has. */
function fits(room: Room, text: string): boolean {
  const takes = inAnswer(text)
  if (takes > room.bytes) return false
  room.bytes -= takes
  return true
}

/** One sample of a pack: its shape's file and that shape's picture, or of a pack with no shape the picture of that name. */
function sampleOf(room: Room, id: string, { card, files }: MemoryPack): SampleFile {
  const named = (...kinds: SampleEntry['kind'][]): SampleEntry | undefined => files.find((file) => file.name === id && kinds.includes(file.kind))
  const ofShape = card.shapes > 0
  const sample: SampleFile = { id }
  const shape = ofShape ? textOf(named('shape'), PACK_LIMITS.shapeBytes) : null
  if (shape !== null) {
    if (fits(room, shape)) sample.shape = shape
    // A small text after one that did not fit stays out too: nothing more is handed in this answer.
    else Object.assign(room, { bytes: 0, pictures: false })
  }
  const picture = room.pictures ? pictureOf(ofShape ? named('shapePicture') : named('icon', 'loosePicture')) : null
  if (picture !== null) {
    if (fits(room, picture)) sample.picture = picture
    else room.pictures = false
  }
  return sample
}

/** For each pack of a look the files of its samples, in the order of its card; null for a pack that an install would not write. */
export function sampleFilesOf(packs: readonly MemoryPack[], plan: readonly Planned[]): (SampleFile[] | null)[] {
  const room: Room = { bytes: SAMPLE_LIMITS.answerBytes, pictures: true }
  return packs.map((pack, at) => (plan[at].does === 'install' || plan[at].does === 'replace' ? pack.card.samples.map(({ id }) => sampleOf(room, id, pack)) : null))
}
