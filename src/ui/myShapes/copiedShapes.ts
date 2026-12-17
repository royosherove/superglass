/**
 * The shapes of the workspace's packs, laid where the app finds a shape: each a concept of the model under an id
 * that names its pack (src/packs/id.ts), with what its file says of a run, and a command that adds it
 * (src/commands/defs/packs.ts). A shape is laid while its pack is read and taken away with it.
 *
 * WHAT A PACK'S FILE REACHES. The server hands a shape's file as text. That text is read here AGAIN by the app's
 * own reader of a copied shape (`readCopiedShape`): what is laid is what the reader wrote, and nothing of the
 * text is parsed or kept beside it. A shape's own picture goes through the importer, as a pack's icon does, and
 * only the artwork the importer wrote is ever placed. A shape is always called by its own name AND its pack's.
 *
 * A LAYING READS NO PICTURE. Reading a picture holds the page for as long as the picture takes, so none is read
 * until a person picks that very shape. A shape whose file has a picture is laid plain (its outline, colour and
 * size) and owes the picture; the picture's text is not even asked for. The pick asks for that one file with its
 * picture and reads that one picture (`readOwed`), and the pictures of `PICTURES_KEPT_MOST` shapes are kept, so that a second pick
 * reads nothing. A shape that stands on a drawing wears the look the drawing keeps: nothing is read for it.
 */
import { importSvgArtwork } from '../../art/importSvg'
import { readDrawingAnew } from '../../factory/runStore'
import { toast, untoast } from '../../commands/context'
import { layCopiedShapeCommands } from '../../commands/defs/packs'
import type { CopiedShape } from '../../commands/defs/packs'
import { describe } from '../../extend/format'
import { askShapes, PACKS_WITHIN, SHAPES_A_REQUEST } from '../../extend/packs/client'
import type { Pack, PackList } from '../../extend/packs/client'
import { COPIED_SHAPE_LISTS } from '../../extend/packs/lists'
import { conceptById, layCopiedConcepts } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { layCopiedRuns } from '../../model/factory'
import type { FactoryRow } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { readCopiedShape } from '../../packs/copied'
import { canNameShapes, copiedShapeId, packOfCopiedShape } from '../../packs/id'
import { useDoc } from '../../store/docStore'
import { MY_SHAPES } from './kept'
import { artworkOf, ownSentenceShown, packNameAmong } from './packs'
import { keepLaidPacks } from './packsLaid'
import { keepListedPacks, listedPack } from './packsListed'
import type { ListedPack } from './packsListed'

/** The two roads a shape takes from the server to the model. */
export interface ShapeRoads {
  ask: typeof askShapes
  picture: typeof importSvgArtwork
}

const ROADS: ShapeRoads = { ask: askShapes, picture: importSvgArtwork }

/**
 * How many shapes keep the picture a pick read, for as long as the page lives: as many as one question to the
 * server brings. A picture is as long as artwork may be at the most, so this bounds the text of pictures held.
 */
export const PICTURES_KEPT_MOST = SHAPES_A_REQUEST

/** A shape as it is laid: for its command, and what its file says of a run where it says anything. */
interface Laid extends CopiedShape {
  /** The shape's own name, as its file says it: the name it is laid under says its pack's after it. */
  own: string
  run?: FactoryRow
}

/** How many names of packs a sentence says before it counts the rest. */
const NAMED_MOST = 3

/** What was read of a pack, with the mark the pack had then and the name its shapes say: a pack that did not change is not asked for again. */
interface ReadPack {
  mark: string
  name: string
  /** The pack's own sentence as it is shown; empty where it says none. */
  about: string
  shapes: Laid[]
}

const read = new Map<string, ReadPack>()

/** A pack's shape under the name a person reads: its own and its pack's, so that whose it is always shows. */
export const copiedShapeName = (shape: string, pack: string): string => `${shape} · ${pack}`

/** Gives the shapes that were read of a pack the pack's name of now: nothing is asked of the server, and a picture that was read stays. */
function nameAnew(pack: ReadPack, name: string): void {
  pack.name = name
  for (const shape of pack.shapes) shape.concept = { ...shape.concept, name: copiedShapeName(shape.own, name) }
}

/** The shapes whose pictures are kept, the one read first at the head, each with the way to make it owe its picture again. */
let kept: { shape: Laid; owesAgain: () => void }[] = []

/** The one sentence where nothing came of a shape's picture: whether the server handed one that could not be read, or none. */
export function noPictureSays(shape: string, handed: boolean): string {
  const why = handed ? 'which could not be read as a drawing' : 'which the server did not hand over'
  return `${describe(shape)} is placed without its picture, ${why}: it stays plain until its pack changes or the page is loaded again.`
}

/**
 * How long a pick waits for its one picture, in ms. The largest picture the server hands (200,000 bytes) takes a
 * little over three seconds on a line of half a megabit a second, and an honest one is there in well under one:
 * past this a person no longer waits for what they picked, and the shape comes plain.
 */
const PICTURE_WAITS_MOST = 5_000

/** How long a picture may be on its way before the app says that it reads one, in ms: an honest one is there sooner. */
const SAYS_IT_READS_AFTER = 400

/** What the app says while a picked shape's picture is on its way for longer than a moment. */
const readingSays = (shape: string): string => `Reading the picture of ${describe(shape)}…`

/** What a request brings, said to be on its way while it is out for longer than a moment: the word goes when the request ends. */
async function saidWhileOut<Answer>(says: string, request: Promise<Answer>): Promise<Answer> {
  const out = setTimeout(() => toast(says), SAYS_IT_READS_AFTER)
  try {
    return await request
  } finally {
    clearTimeout(out)
    untoast(says)
  }
}

/**
 * Reads the picture a shape owes, for the person who picks the shape now: one request, which waits
 * `PICTURE_WAITS_MOST` at the longest, and one picture. Whatever comes of it, the shape owes nothing after: where
 * nothing comes it stays plain, and one sentence says why.
 */
async function readOwed(shape: Laid, pack: string, file: string, roads: ShapeRoads): Promise<void> {
  const files = await saidWhileOut(readingSays(shape.concept.name), roads.ask(pack, [file], PICTURE_WAITS_MOST, true))
  const svg = files?.[0]?.svg
  const artSvg = svg ? await artworkOf(svg, roads.picture) : null
  delete shape.owed
  if (artSvg === null) return toast(noPictureSays(shape.concept.name, !!svg))
  shape.artSvg = artSvg
  kept.push({ shape, owesAgain: () => owes(shape, pack, file, roads) })
  if (kept.length <= PICTURES_KEPT_MOST) return
  const first = kept.shift()
  delete first?.shape.artSvg
  first?.owesAgain()
}

/**
 * Makes a shape owe its picture. Its door keeps the two names it asks by, and nothing of the picture. Asked again
 * while a reading runs, the door hands out that reading: a shape picked twice is read once.
 */
function owes(shape: Laid, pack: string, file: string, roads: ShapeRoads): void {
  let running: Promise<void> | undefined
  shape.owed = () => (running ??= readOwed(shape, pack, file, roads).finally(() => (running = undefined)))
}

/**
 * The shapes of one pack, read anew, each named with `name`, the pack's: one request for `SHAPES_A_REQUEST` at
 * the most, one after another. No picture is asked for here: the server says of each shape whether it has one,
 * and that is all that is kept. Null where a request brought no answer, or none within `PACKS_WITHIN`.
 */
async function shapesOf(pack: Pack, name: string, roads: ShapeRoads): Promise<Laid[] | null> {
  const shapes: Laid[] = []
  for (let from = 0; from < pack.shapes.length; from += SHAPES_A_REQUEST) {
    const files = await roads.ask(pack.id, pack.shapes.slice(from, from + SHAPES_A_REQUEST), PACKS_WITHIN)
    if (!files) return null
    for (const file of files) {
      const id = copiedShapeId(pack.id, file.id)
      const taken = readCopiedShape(file.id, file.text, COPIED_SHAPE_LISTS)
      if (id === null || !taken.ok) continue
      const { run, ...said } = taken.shape
      // A size or a data flow may be the very object of the shape the file is like: the laid shape holds its own.
      const concept: ConceptSpec = { ...said, ...(said.size && { size: { ...said.size } }), ...(said.sim && { sim: { ...said.sim } }), id, name: copiedShapeName(said.name, name) }
      const shape: Laid = { concept, own: said.name, ...(run && { run }) }
      if (file.picture) owes(shape, pack.id, file.id, roads)
      shapes.push(shape)
    }
  }
  return shapes
}

/** The packs a sentence names, each in its marks: `NAMED_MOST` by name, the rest counted. */
function packsNamed(quoted: readonly string[]): string {
  const names = quoted.slice(0, NAMED_MOST)
  if (quoted.length > NAMED_MOST) names.push(`${quoted.length - NAMED_MOST} more`)
  return names.length === 1 ? `the copied pack ${names[0]}` : `the copied packs ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** The ways a pack stands of which a drawing says a sentence, in the order the sentences are said: no folder of its name is listed, it is read, or it is listed with a fault. */
const SAID_OF = ['away', 'read', 'unreadable'] as const
type SaidOf = (typeof SAID_OF)[number]

/** The sentences that were said, each by its drawing, the way the packs stand and the packs it named. */
const saidFor = new Set<string>()

/**
 * The packs that stand as `stands` says and whose shapes a drawing holds though they are not laid, by their
 * folders' names, each with how many of its shapes stand there. A pack is away where no folder of its name was
 * listed. A pack that the server did not answer for is none of the three: nothing is known of its shapes.
 */
export function notLaidIn(doc: ArchDocument, stands: SaidOf): Map<string, number> {
  const packs = new Map<string, number>()
  for (const node of Object.values(doc.nodes)) {
    const pack = node.concept !== undefined && !conceptById(node.concept) ? packOfCopiedShape(node.concept) : null
    if (pack !== null && (listedPack(pack) ?? 'away') === stands) packs.set(pack, (packs.get(pack) ?? 0) + 1)
  }
  return packs
}

/**
 * What is true of the packs that stand one way (`which`, said after their names), and how the sentence ends after
 * what their shapes do meanwhile (`ends`). A pack that is named alone is placed by its `folder`.
 */
const WORDS: Record<SaidOf, (packs: number, shapes: number, folder: string) => { which: string; ends: string }> = {
  // Where such a pack goes: the folder of its name, which the shapes' ids keep, in the workspace's "packs".
  away: (packs, _shapes, folder) =>
    packs === 1
      ? { which: 'is not read in this workspace', ends: ` until that pack is in "packs/${folder}".` }
      : { which: 'are not read in this workspace', ends: ' until those packs are in "packs" under their names.' },
  // The pack is there, so no folder is named: a newer copy of it, laid over the older one, no longer has the shape.
  read: (packs, shapes) => ({ which: `${packs === 1 ? 'has' : 'have'} no such shape${shapes === 1 ? '' : 's'} now`, ends: '.' }),
  // The pack is there too. Its row in the list of one's own shapes says why nothing of it is read, so no end is
  // named here: the shorter sentence stands whole in the simple interface's line for a longer folder's name.
  unreadable: (packs, _shapes, folder) => ({
    which: packs === 1 ? `is in "packs/${folder}" but cannot be read` : 'are in "packs" but cannot be read',
    ends: `. "${MY_SHAPES}" says why.`,
  }),
}

/**
 * The one sentence a drawing opens with of the packs that stand as `stands` says, while it holds shapes of
 * theirs that are not laid; null while it holds none.
 */
export function notLaidSays(stands: SaidOf, packs: ReadonlyMap<string, number>): string | null {
  if (packs.size === 0) return null
  const shapes = [...packs.values()].reduce((sum, count) => sum + count, 0)
  const [folder] = packs.keys()
  const { which, ends } = WORDS[stands](packs.size, shapes, folder)
  const from = `${packsNamed([...packs.keys()].map((name) => `"${name}"`))}, which ${which}`
  return shapes === 1
    ? `1 shape of this drawing comes from ${from}: it keeps its look and runs as a plain shape${ends}`
    : `${shapes.toLocaleString('en-US')} shapes of this drawing come from ${from}: they keep their look and run as plain shapes${ends}`
}

/** Says the sentences of the open drawing, each once for the drawing, the way its packs stand and the packs it names. */
function sayWhatIsNotLaid(): void {
  const { doc } = useDoc.getState()
  for (const stands of SAID_OF) {
    const packs = notLaidIn(doc, stands)
    const says = notLaidSays(stands, packs)
    const key = `${doc.id} ${stands} ${[...packs.keys()].join(' ')}`
    if (says === null || saidFor.has(key)) continue
    saidFor.add(key)
    toast(says)
  }
}

/** The name that a laid shape has in its own file, without its pack's, by the id of its concept; undefined for a shape that no laying read. */
export function ownNameOfCopiedShape(id: string): string | undefined {
  const pack = packOfCopiedShape(id)
  return pack === null ? undefined : read.get(pack)?.shapes.find((shape) => shape.concept.id === id)?.own
}

let watching = false

/** From the first laying on, a drawing that is opened is looked at for shapes of copied packs that are not laid. */
function watchDrawings(): void {
  if (watching) return
  watching = true
  let open = useDoc.getState().doc.id
  useDoc.subscribe((state) => {
    if (state.doc.id === open) return
    open = state.doc.id
    sayWhatIsNotLaid()
  })
}

/** The laying that runs, or the last that ran: the next one waits for it. */
let laying: Promise<void> = Promise.resolve()

/**
 * Lays the shapes of the packs in a list the server answered: the model's concepts, their run rows and their
 * commands, in place of what was laid before, wherever a pack came, went or changed. A pack whose mark did not
 * move keeps what was read of it and is not asked again; one a request failed for keeps what it had. A shape
 * says its pack as the list names it (`packNameAmong`), so a pack is named anew when another of the same name
 * comes or goes. The packs that brought shapes are kept for the Library. Then how each listed pack stands is kept, and the open drawing says which of its shapes are not
 * laid, and why. One laying at a time: one that begins while another runs waits for it, and then finds what that
 * one read.
 */
export function layCopiedShapes(list: PackList, roads: ShapeRoads = ROADS): Promise<void> {
  const mine = laying.then(() => lay(list, roads))
  // A laying that could not be made does not hold the next one.
  laying = mine.catch(() => undefined)
  return mine
}

/** How a listed pack stands once a laying has asked for it: read as the list names it now, or not. */
function standsNow(pack: Pack): ListedPack {
  if (read.get(pack.id)?.mark !== pack.mark) return 'unanswered'
  return pack.faults.length > 0 ? 'unreadable' : 'read'
}

/** One laying, with no other beside it. */
async function lay(list: PackList, roads: ShapeRoads): Promise<void> {
  const listed = new Set(list.packs.map((pack) => pack.id))
  let changed = false
  for (const id of [...read.keys()]) if (!listed.has(id)) changed = read.delete(id)
  for (const pack of list.packs) {
    const name = packNameAmong(pack, list.packs)
    const was = read.get(pack.id)
    if (was !== undefined && was.name !== name) {
      nameAnew(was, name)
      changed = true
    }
    if (was?.mark === pack.mark) continue
    // A pack whose folder's name can make no id brings no shape: nothing is asked of it.
    const shapes = pack.shapes.length === 0 || !canNameShapes(pack.id) ? [] : await shapesOf(pack, name, roads)
    if (shapes === null) continue
    read.set(pack.id, { mark: pack.mark, name, about: ownSentenceShown(pack.about), shapes })
    changed = true
  }
  if (changed) {
    const shapes = [...read.values()].flatMap((pack) => pack.shapes)
    // A picture that was kept of a shape that went, or whose pack was read anew, is let go.
    kept = kept.filter((one) => shapes.includes(one.shape))
    layCopiedConcepts(shapes.map((shape) => shape.concept))
    layCopiedRuns(new Map(shapes.flatMap((shape) => (shape.run ? [[shape.concept.id, shape.run] as const] : []))))
    layCopiedShapeCommands(shapes)
    keepLaidPacks([...read].map(([folder, pack]) => ({ folder, name: pack.name, shapes: pack.shapes.map((shape) => shape.concept), ...(pack.about ? { about: pack.about } : {}) })))
    // The open drawing was read with the shapes as they were: its graph and its run are looked at again.
    readDrawingAnew()
  }
  keepListedPacks(new Map(list.packs.map((pack) => [pack.id, standsNow(pack)])))
  watchDrawings()
  sayWhatIsNotLaid()
}
