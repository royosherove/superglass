import { serializeArtwork } from '../art/parse'
import { forgetTilesOf } from '../art/registry'
import { alreadyArtwork } from '../art/writtenForFormat'
import { lookAtPackSets } from '../extend/icons/packSetsHere'
import { counted } from '../extend/packs/leftSays'
import { layCopiedConcepts } from '../model/defaults'
import type { ConceptGroup } from '../model/defaults'
import { everyContent, layCopiedRuns } from '../model/factory'
import type { FactoryRow } from '../model/factory'
import { wasSort } from '../model/shapeWas'
import type { ArchDocument, ShapeKind } from '../model/types'
import { conceptOfReadShape } from '../packs/concept'
import type { CopiedConcept } from '../packs/concept'
import { isCopiedShapeId, packOfCopiedShape } from '../packs/id'
import type { PackStands } from '../packs/packStands'
import { keepsAShapeOf, packsNamedHere, pictureOfShapeHere } from '../packs/shapesHere'
import type { PackHanded } from '../packs/shapesHere'
import { OpError } from './fields'
import { ARTWORK_MAX } from './sentArtwork'

/**
 * A batch of operations run with the shapes of the workspace's installed packs laid, for the length of that
 * batch alone: in a process with no page nothing lays those shapes for good, so a drawing that stands is read
 * the same before and after.
 */

/** The longest id of a pack's shape: "x-", a folder's name of 30 letters, a dot, a file's name of 80 (src/packs/id.ts). */
const LONGEST_ID = 113

type Laid = CopiedConcept<ShapeKind, ConceptGroup>

/** A shape of a pack that a batch lays, and whether a picture of its own stands beside its file. */
interface Handed {
  laid: Laid
  picture: boolean
}

/** Takes any run but one whose answer is, or may be, a promise. */
type NotAwaited<T> = [Extract<T, PromiseLike<unknown>>] extends [never] ? unknown : never

/**
 * How many different ids of packs' shapes the operations of one batch may hold: as many as a batch holds
 * operations, each of which names one concept. A workspace keeps fewer shapes of packs than that.
 */
export const MOST_PACK_IDS = 10_000

/** The one sentence for a batch whose operations hold more such ids. It says the count and no word of the caller. */
const TOO_MANY_IDS = `The operations hold more than ${MOST_PACK_IDS} different texts of the form of the id of a pack's shape ("x-<folder>.<file>"), which is more than one batch may hold. Send them in several batches.`

/**
 * The longest list that is read place by place. A longer one may be all holes, which its keys leave out; none
 * that long comes in a request, whose body holds fewer values.
 */
const MOST_BY_PLACE = 2 ** 25

/** Plain data that is being read, one value at a time from its last to its first: a list by its places, an object by its keys. */
interface Opened {
  value: Record<string, unknown>
  /** The keys of an object or of a list longer than `MOST_BY_PLACE`; null for a list read by its places. */
  keys: string[] | null
  /** How many values are still to read. */
  left: number
}

/** Plain data opened for reading: a list, or an object written as one. Anything else holds nothing, and so does data that throws when it is opened. */
function opened(value: object): Opened {
  try {
    const made = Object.getPrototypeOf(value)
    const byPlace = Array.isArray(value) && value.length <= MOST_BY_PLACE
    const keys = byPlace ? null : Array.isArray(value) || made === Object.prototype || made === null ? Object.keys(value) : []
    return { value: value as Record<string, unknown>, keys, left: keys === null ? (value as unknown[]).length : keys.length }
  } catch {
    return { value: {}, keys: [], left: 0 }
  }
}

/** The next value of opened data, nothing where reading it throws. */
function nextOf(data: Opened): unknown {
  data.left -= 1
  try {
    return data.value[data.keys === null ? data.left : data.keys[data.left]]
  } catch {
    return undefined
  }
}

/**
 * The ids of packs' shapes that a batch can meet: every text of that form that the operations hold as a value,
 * at any depth, and what every shape of the drawing, and of the other drawings that the batch reads, is and was
 * before a turn of notation; `sent` holds those of the operations alone. One walk, with no call that nests: operations come from outside, as deep as they were sent and in a ring too. A
 * value is read only when its turn comes.
 *
 * The different ids of the operations are counted, beside those of the drawing, whose shapes have a bound of
 * their own: at the id that passes `MOST_PACK_IDS` the walk ends, no further value is read and the batch is
 * refused.
 */
function idsMet(docs: readonly ArchDocument[], ops: unknown): { ids: Set<string>; sent: ReadonlySet<string> } {
  const ids = new Set<string>()
  const isId = (text: unknown): text is string => typeof text === 'string' && text.length <= LONGEST_ID && isCopiedShapeId(text)
  for (const content of docs.flatMap(everyContent)) {
    for (const node of Object.values(content.nodes)) {
      if (isId(node.concept)) ids.add(node.concept)
      const was = node.was === undefined ? undefined : wasSort(node.was)
      if (isId(was)) ids.add(was)
    }
  }
  const sent = new Set<string>()
  const seen = new Set<object>()
  const open: Opened[] = [{ value: { ops }, keys: ['ops'], left: 1 }]
  while (open.length > 0) {
    const data = open[open.length - 1]
    if (data.left === 0) {
      open.pop()
      continue
    }
    const value = nextOf(data)
    if (typeof value === 'object' && value !== null) {
      if (!seen.has(value)) {
        seen.add(value)
        open.push(opened(value))
      }
    } else if (isId(value) && !sent.has(value)) {
      if (sent.size === MOST_PACK_IDS) throw new OpError(0, 'batch', TOO_MANY_IDS)
      sent.add(value)
      ids.add(value)
    }
  }
  return { ids, sent }
}

/** The names of the files that these ids say, by the folder of their pack. */
function filesByFolder(ids: ReadonlySet<string>): Map<string, string[]> {
  const files = new Map<string, string[]>()
  for (const id of ids) {
    const folder = packOfCopiedShape(id)
    if (folder === null) continue
    const named = files.get(folder) ?? []
    named.push(id.slice(`x-${folder}.`.length))
    files.set(folder, named)
  }
  return files
}

/**
 * The concept of each of these files that a read pack handed, named with the pack's name as the look says it,
 * and whether the look saw a picture beside the file. Nothing for a pack that is away or unreadable and for a
 * name that no file answers.
 */
function conceptsHanded(files: ReadonlyMap<string, string[]>, packs: ReadonlyMap<string, PackHanded>): Handed[] {
  const made: Handed[] = []
  for (const [folder, named] of files) {
    const pack = packs.get(folder)
    if (pack?.stands !== 'read') continue
    const handed = new Map(pack.shapes.map((shape) => [shape.file, shape]))
    for (const file of named) {
      const found = handed.get(file)
      const laid = found && conceptOfReadShape(folder, file, found.shape, pack.name)
      if (laid) made.push({ laid, picture: found.picture })
    }
  }
  return made
}

/** No id of a shape: what a batch keeps that laid no shape with a picture of its own. */
const NO_IDS: ReadonlySet<string> = new Set()

/**
 * How many different pictures of packs one batch reads: as many as one pack brings shapes. A batch is not
 * awaited, and each picture is read while nothing else is answered.
 */
export const MOST_PICTURES_READ = 200

/**
 * How many letters of pictures one batch reads before it reads no further picture. Each picture is parsed once, by
 * the test of the page, some 20 thousandths of a second for the longest that a pack brings: twenty such pictures
 * keep a batch well under a second.
 */
export const MOST_LETTERS_READ = 4 * 1024 * 1024

/**
 * The pictures of packs that one batch read: each once, under the id of its shape, as the drawing keeps it, or
 * null where the shape stands as its outline; how many letters were read for them; and the ids that came after
 * the batch had read as much as one batch reads. It goes with the batch: nothing of a picture is kept after.
 */
interface PicturesRead {
  kept: Map<string, string | null>
  letters: number
  past: Set<string>
}

const noPictures = (): PicturesRead => ({ kept: new Map(), letters: 0, past: new Set() })

/**
 * What the asker of a batch was answered of the packs: the folder of the workspace that it works in, undefined
 * for a drawing that is a file alone, and how each pack that it asked for stands there, by its folder; null where
 * no pack is read for it. And `pictured`: the ids that its operations name and the batch laid, whose file has a
 * picture of its own beside it, with what the batch read of those pictures so far.
 */
interface Told {
  dir: string | undefined
  packs: ReadonlyMap<string, PackHanded['stands']> | null
  pictured: ReadonlySet<string>
  pictures: PicturesRead
}

/** What a batch was answered that laid no shape with a picture of its own. */
const toldNoPicture = (dir: string | undefined): Told => ({ dir, packs: null, pictured: NO_IDS, pictures: noPictures() })

/** What the batch that runs now was answered. Outside a batch nothing was asked. */
let told: Told = toldNoPicture(undefined)

/** Runs `run` as a batch that was answered this, and puts back what the batch around it was answered. */
function answered<T>(now: Told, run: () => T): T {
  const around = told
  told = now
  try {
    return run()
  } finally {
    told = around
  }
}

/**
 * How the pack in this folder stands for the asker of the batch that runs now, by the same ask that laid its
 * shapes: a word of `PACK_STANDS`, or `none` where no pack is read here: the asker works in no workspace, or
 * the process keeps no look at that workspace. `workspace` says which of the two.
 */
export function packForBatch(folder: string): { stands: PackStands | 'none'; workspace: boolean } {
  return { stands: told.packs === null ? 'none' : (told.packs.get(folder) ?? 'away'), workspace: told.dir !== undefined }
}

/**
 * Whether the workspace of the batch that runs now keeps a shape of an installed pack: the last look at its packs
 * handed one that is read with a shape or more. It asks what is kept and makes no look. No outside a batch, for a
 * drawing that is a file alone, in a process that was handed no look, and for another workspace than the kept one.
 */
export const batchKeepsAPackShape = (): boolean => keepsAShapeOf(told.dir)

/**
 * The picture of a pack as a drawing keeps it: only a picture that the test of the page reads as written in the
 * artwork format, and what that test read is what is written out, so a batch and the page keep one picture. It is
 * not handed to the judge of a sent picture, which may read a text as SVG and draw it. Null for every other text and
 * for one that is written out longer than a drawing keeps: no word of the file reaches an answer.
 */
function keptPictureOf(text: string): string | null {
  const written = alreadyArtwork(text)
  if (written?.authored !== true) return null
  const kept = serializeArtwork(written.artwork)
  return kept.length > ARTWORK_MAX ? null : kept
}

/**
 * The picture of its pack for a shape that the batch that runs now places by this id, as the drawing keeps it;
 * undefined where the shape stands as its outline. The picture is asked of the way to read that the look handed and
 * read once a batch for each id, however often the id is placed. Undefined for an id that this batch did not
 * lay with a picture beside its file, for a picture that cannot be read as the look listed it or that is not
 * written in the artwork format, outside a batch, and for every further id once the batch has read
 * `MOST_PICTURES_READ` pictures or `MOST_LETTERS_READ` letters of them.
 */
export function pictureForBatch(id: string): string | undefined {
  const { dir, pictured, pictures } = told
  if (!pictured.has(id)) return undefined
  if (!pictures.kept.has(id)) {
    if (pictures.kept.size >= MOST_PICTURES_READ || pictures.letters >= MOST_LETTERS_READ) {
      pictures.past.add(id)
      return undefined
    }
    const folder = packOfCopiedShape(id)
    const text = folder === null ? null : pictureOfShapeHere(folder, id.slice(`x-${folder}.`.length), dir)
    pictures.letters += text?.length ?? 0
    pictures.kept.set(id, text === null ? null : keptPictureOf(text))
  }
  return pictures.kept.get(id) ?? undefined
}

/**
 * How many shapes of `after` the batch that runs now left as their outline though their pack brings a picture for
 * them: each bears an id that the operations name and whose file has a picture beside it, did not bear that id
 * in `before`, and holds no picture of its own, in whichever diagram of the drawing it stands. Nothing is walked,
 * and the answer is 0, where the batch laid no such id and outside a batch.
 */
export function outlinedByBatch(before: ArchDocument, after: ArchDocument): number {
  const { pictured } = told
  if (pictured.size === 0) return 0
  const bore = new Map<string, string>()
  for (const content of everyContent(before)) {
    for (const node of Object.values(content.nodes)) {
      if (node.concept !== undefined && pictured.has(node.concept)) bore.set(node.id, node.concept)
    }
  }
  let outlined = 0
  for (const content of everyContent(after)) {
    for (const node of Object.values(content.nodes)) {
      if (node.concept !== undefined && pictured.has(node.concept) && node.artSvg === undefined && bore.get(node.id) !== node.concept) outlined += 1
    }
  }
  return outlined
}

/**
 * What a batch says once of the shapes that `outlinedByBatch` counts: one sentence with their count and no word
 * of a pack, or nothing where it counts none. A second sentence, with its counts alone, where the batch read as
 * many pictures as one batch reads and ids came after.
 */
export function outlinesSaid(before: ArchDocument, after: ArchDocument): string[] {
  const outlined = outlinedByBatch(before, after)
  if (outlined === 0) return []
  const [these, though, such] =
    outlined === 1
      ? ['1 shape of an installed pack stands as its outline', 'its pack brings a picture for it', 'the shape']
      : [`${outlined.toLocaleString('en')} shapes of installed packs stand as their outline`, 'their packs bring pictures for them', 'such a shape']
  const said = [
    `${these}, with the size, the colours, the label and the data flow of the pack, though ${though}: an operation lays the picture of a pack only with addShape that sends no kind and no picture of its own, and only a picture that it reads as written in the artwork format. A person who adds ${such} in the app gets its picture.`,
  ]
  const { kept, past } = told.pictures
  if (past.size > 0) {
    said.push(`This batch read ${counted(kept.size, 'picture')} of installed packs, which is as much as one batch reads: the shapes of ${counted(past.size, 'other id')} stand as their outline and get their picture in a batch of their own.`)
  }
  return said
}

/** The run rows that stood, with those of the made shapes beside them: for an id that both say, what the made shape's file says, also where it says nothing. */
function rowsBeside(stood: ReadonlyMap<string, FactoryRow>, made: readonly Laid[]): Map<string, FactoryRow> {
  const rows = new Map(stood)
  for (const { concept, run } of made) {
    if (run) rows.set(concept.id, run)
    else rows.delete(concept.id)
  }
  return rows
}

/**
 * Runs `run` with the shapes of installed packs laid that the operations name or the drawing holds, and answers
 * what it answers. The packs are those of the workspace in the folder `dir`, the one that the asker works in: an
 * asker with no workspace, a drawing that is a file alone, hands none and its run is all that happens. `run` is not awaited: the shapes are put back the moment it returns, so its type refuses a
 * run that answers a promise.
 *
 * Only what the last look at the packs of that workspace handed is laid, beside what stood; for an id that both say, the shape of
 * the look stands for the run. Afterwards what stood is laid again, the very same objects, also when the run
 * throws, and the pictures made of the laid shapes are forgotten before the run and after it. Where no id is
 * met, nothing but the run happens. For the length of the run `packForBatch` answers how a pack stands for this
 * asker, `outlinedByBatch` counts by the ids that this batch laid and `pictureForBatch` reads the pictures of
 * those ids, and afterwards each answers what it answered before: what the batch read of pictures goes with it.
 *
 * @throws OpError for the batch, before the run and with nothing asked or laid, where the operations hold more
 *   than `MOST_PACK_IDS` different ids
 *
 * A look that throws passes on with nothing laid; the kept shapes are then those of the look before until the
 * next turn's look, and within the turn of a look they may differ from a list of packs that is asked afterwards.
 */
export function withPackShapesLaid<T>(dir: string | undefined, doc: ArchDocument, ops: unknown, run: (() => T) & NotAwaited<T>, alsoRead: readonly ArchDocument[] = []): T {
  if (dir === undefined) return answered(toldNoPicture(dir), run)
  const { ids, sent } = idsMet([doc, ...alsoRead], ops)
  if (ids.size === 0) return answered(toldNoPicture(dir), run)
  lookAtPackSets()
  const files = filesByFolder(ids)
  const here = packsNamedHere([...files.keys()], dir)
  const packs = here.look === 'made' ? here.packs : null
  const handed = packs ? conceptsHanded(files, packs) : []
  const made = handed.map(({ laid }) => laid)
  const pictured = new Set(handed.filter(({ laid, picture }) => picture && sent.has(laid.concept.id)).map(({ laid }) => laid.concept.id))
  const now: Told = { dir, packs: packs && new Map([...packs].map(([folder, pack]) => [folder, pack.stands])), pictured, pictures: noPictures() }
  if (made.length === 0) return answered(now, run)
  const laid = made.map(({ concept }) => concept.id)
  const stoodConcepts = layCopiedConcepts([])
  const stoodRuns = layCopiedRuns(new Map())
  try {
    layCopiedConcepts([...stoodConcepts, ...made.map(({ concept }) => concept)])
    layCopiedRuns(rowsBeside(stoodRuns, made))
    forgetTilesOf(laid)
    return answered(now, run)
  } finally {
    layCopiedConcepts(stoodConcepts)
    layCopiedRuns(stoodRuns)
    forgetTilesOf(laid)
  }
}
