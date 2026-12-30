/**
 * What to do with files dropped on the stage. Pure, so the rules can be tested without a browser:
 * an SVG becomes a shape made of that picture (or a flat picture, with Alt held), other images become image
 * shapes, a file of parts becomes a figure that stands, a 3D model that is read becomes a shape that stands (or
 * a file shape, with Alt held), a Superglass document is opened, anything else becomes a file shape that holds it
 * (an empty file, and one over the store's bound, is not added and is told why). What a file is, is told by what
 * is in it (src/drop/tell.ts) once it is let go. A file that only its type or its name call a diagram is asked
 * of its whole text before it is opened (`noDiagramsOf`): one that is no diagram is kept as a file as well.
 * One drop adds its first files, as many as the history keeps steps (`firstOfDrop`), and says how many it left out.
 */
import { keyWord } from '../../commands/registry'
import { heldHint } from '../../drop/held'
import { becomes, MOST_FILES_OF_A_DROP, SVG_TYPE } from '../../drop/plan'
import type { Becomes } from '../../drop/plan'
import { isOtherProgram, LISTS, toldByName } from '../../drop/tell'
import type { Lists, OtherProgramForm, Told } from '../../drop/tell'
import { saidName } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import type { ImportFormat } from '../../import/format'
import { namedAsDiagram } from '../../persistence/fileName'
import { fileWords } from '../../files/words'

export type DropKind = Becomes

/** The part of a File the rules read. */
export interface FileLike {
  name: string
  type: string
  /** How many bytes it has; not known where a rule is asked of a name alone. */
  size?: number
}

const DOCUMENT_NAME = /\.json$/i
/** A trace file as a collector writes it, one object a line: in AI factory it is told from what is in it, like any JSON file. */
const LINES_NAME = /\.(jsonl|ndjson)$/i

/**
 * `traces`: the AI factory interface, where a file of JSON lines is taken like a JSON file (what it is, a diagram
 * or a recorded run, is told from what is in it once it is let go). In Basic it is turned away as it always was.
 * `told`: what the file's first bytes say, once it is let go. It has the first word: a type or a name that lies
 * does not win.
 */
export function classifyFile(file: FileLike, traces = false, told?: Told): DropKind {
  const said = told && becomes(told)
  if (said) return said
  // Not read, or its bytes do not tell: its type, and its name, since some systems report no type for a dragged file.
  const named = toldByName(file.name)
  if (file.type === SVG_TYPE || (!file.type.startsWith('image/') && named === 'svg')) return 'artwork'
  if (file.type.startsWith('image/') || named === 'picture') return 'image'
  if (file.type === 'application/json' || DOCUMENT_NAME.test(file.name)) return 'document'
  if (traces && LINES_NAME.test(file.name)) return 'document'
  return becomes(named) === 'model' ? 'model' : 'other'
}

/** One dropped file and the shape it becomes: one made of the picture (an SVG), a flat image shape, a figure of parts, a 3D model that stands, or a file shape that holds the file. */
export interface DroppedPicture<F extends FileLike> {
  file: F
  as: 'artwork' | 'image' | 'figure' | 'model' | 'file'
  /** For a model that did not come alone: the files of its drop as they were given, itself among them. It may read another of them as a part of itself (the materials of an OBJ). One list for the whole drop. */
  beside?: readonly F[]
}

export interface DropPlan<F extends FileLike> {
  /** The diagram to open, if one was dropped. */
  document: F | null
  /** What is added as shapes, in the order it was dropped: pictures, figures of parts, and files as file shapes (`withFileShapes`). */
  pictures: Array<DroppedPicture<F>>
  /** Files that will not be used: until `withFileShapes` every file no shape is drawn from, after it an empty file and one the store cannot hold. */
  skipped: F[]
}

export interface DropOptions<F extends FileLike = FileLike> {
  /** Alt was held: SVG files are added as flat pictures, like any other image. */
  flat?: boolean
  /** The AI factory interface: a file of JSON lines is taken like a JSON file (see `classifyFile`). */
  traces?: boolean
  /** What the first bytes of each file say (see `classifyFile`); a file that is not in it is told by its type and name. */
  told?: ReadonlyMap<F, Told>
  /** The whole drop, where only its first files are planned (`firstOfDrop`): a model may read a file past them as a part of itself. */
  beside?: readonly F[]
  /** The formats of other diagram tools and the files that are told and never read; the app's own where none are handed. */
  lists?: Lists
}

/** The format of another diagram tool that a file was told to be, among the formats of these lists. */
export const formatTold = (told: Told | undefined, { formats }: Lists = LISTS): ImportFormat | undefined => formats.find((row) => row.word === told)

/**
 * What a file of a drop becomes. A file of another diagram tool is opened as a diagram. With Alt held it is not:
 * it is kept as the file it is, as a model is; and so is one of a format that opens only where it came alone,
 * among other files. A file that is told and never read is kept as a file. `alone`: the drop is this one file.
 */
export function kindIn<F extends FileLike>(file: F, options: DropOptions<F>, alone: boolean): DropKind {
  const told = options.told?.get(file)
  const lists = options.lists ?? LISTS
  const format = formatTold(told, lists)
  if (format) return options.flat || (format.aloneInADrop && !alone) ? 'other' : 'document'
  return lists.neverRead.some((row) => row.word === told) ? 'other' : classifyFile(file, options.traces, told)
}

/** Whether a drop is one file: of its first files, and of the whole drop where that is handed. */
const cameAlone = <F extends FileLike>(files: readonly F[], options: DropOptions<F>): boolean => (options.beside ?? files).length === 1

/**
 * The plan of a drop with one diagram at the most: several are taken before a drop is planned (dropDiagrams.ts).
 * Opening a diagram replaces the whole document, so when one is among the dropped files it wins and the rest are
 * skipped: adding pictures to a document that is about to be replaced would only lose them.
 */
export function planDrop<F extends FileLike>(files: readonly F[], options: DropOptions<F> = {}): DropPlan<F> {
  const alone = cameAlone(files, options)
  const kindOf = (file: F): DropKind => kindIn(file, options, alone)
  const document = files.find((f) => kindOf(f) === 'document') ?? null
  if (document) return { document, pictures: [], skipped: files.filter((f) => f !== document) }
  const pictures: Array<DroppedPicture<F>> = []
  const skipped: F[] = []
  for (const file of files) {
    const kind = kindOf(file)
    if (kind === 'artwork') pictures.push({ file, as: options.flat ? 'image' : 'artwork' })
    else if (kind === 'image' || kind === 'figure') pictures.push({ file, as: kind })
    // With Alt held a model is kept as the file it is. Either way it is among the shapes, so nobody asks whether it is a recorded run.
    else if (kind === 'model') pictures.push(options.flat ? { file, as: 'file' } : modelAmong(file, options.beside ?? files))
    else skipped.push(file)
  }
  return { document: null, pictures, skipped }
}

/** A model that will be read, with the files of its drop where it did not come alone. */
function modelAmong<F extends FileLike>(file: F, files: readonly F[]): DroppedPicture<F> {
  return files.length > 1 ? { file, as: 'model', beside: files } : { file, as: 'model' }
}

const isEmpty = (file: FileLike): boolean => file.size === 0

/** Whether the store may hold a file that no shape is drawn from: it is not empty, and within the store's bound on one file. */
export function storable(file: FileLike): boolean {
  return !isEmpty(file) && (file.size ?? 0) <= FILE_LIMITS.file
}

/**
 * Whether a file that is planned as a diagram is the opener's to open or to refuse: a diagram by its bytes, a file
 * of another diagram tool, a diagram by the ending of its name (`namedAsDiagram`), one whose text is not told to be
 * none (`isNoDiagram`: src/drop/noDiagram.ts), or one past the bound of a kept file: no file past it could be
 * kept, and a diagram may be larger than a kept file is.
 */
export async function isTheOpeners<F extends FileLike>(file: F, options: DropOptions<F>, isNoDiagram: (file: F) => Promise<boolean>): Promise<boolean> {
  const told = options.told?.get(file)
  return told === 'diagram' || formatTold(told, options.lists) !== undefined || namedAsDiagram(file.name) || !storable(file) || !(await isNoDiagram(file))
}

/**
 * The files of a drop that only their type or their name call a diagram and that are none by their whole text,
 * asked before one of them is opened: in the order of the drop, up to the file that is opened (`isTheOpeners`). Told `no-diagram`, such a file is kept as a file, and what came
 * with it is added.
 */
export async function noDiagramsOf<F extends FileLike>(files: readonly F[], options: DropOptions<F>, isNoDiagram: (file: F) => Promise<boolean>): Promise<F[]> {
  const none: F[] = []
  const alone = cameAlone(files, options)
  for (const file of files) {
    if (kindIn(file, options, alone) !== 'document') continue
    if (await isTheOpeners(file, options, isNoDiagram)) break
    none.push(file)
  }
  return none
}

/**
 * The plan with every left-out file the store may hold added as a file shape, in the order of the drop. Asked
 * once a trace was asked for: in AI factory a left-out file may be a recorded run. What stays left out is an
 * empty file and one over the store's bound. A drop that opens a diagram adds nothing.
 *
 * Whether a model reads a file of its drop as a part of itself is known once the model is read, and such a file
 * is no shape of its own: so in a drop that holds a model the files that are kept as files come after every
 * other shape, in their own order.
 */
export function withFileShapes<F extends FileLike>(plan: DropPlan<F>, dropped: readonly F[]): DropPlan<F> {
  if (plan.document) return plan
  const shapes = new Map(plan.pictures.map((picture) => [picture.file, picture]))
  const held = new Set(plan.skipped.filter(storable))
  const shapeOf = (file: F): Array<DroppedPicture<F>> => {
    const drawn = shapes.get(file)
    return drawn ? [drawn] : held.has(file) ? [{ file, as: 'file' }] : []
  }
  const inOrder = dropped.flatMap(shapeOf)
  const waits = inOrder.some((picture) => picture.as === 'model')
  const isFile = (picture: DroppedPicture<F>): boolean => picture.as === 'file'
  return {
    document: null,
    pictures: waits ? [...inOrder.filter((picture) => !isFile(picture)), ...inOrder.filter(isFile)] : inOrder,
    skipped: plan.skipped.filter((file) => !held.has(file)),
  }
}

/** The files of a drop that are taken: its first, up to the most that one drop adds, and the files past them. */
export function firstOfDrop<F>(files: readonly F[]): { first: F[]; rest: F[] } {
  return { first: files.slice(0, MOST_FILES_OF_A_DROP), rest: files.slice(MOST_FILES_OF_A_DROP) }
}

/**
 * The plan of a drop's first files with the files past them (`rest`). A diagram that is opened leaves them out
 * with every other file, and its sentence counts all that came; where shapes are added, they are said apart
 * (`leftOutMessage`).
 */
export function withRest<F extends FileLike>(plan: DropPlan<F>, rest: readonly F[]): DropPlan<F> {
  return plan.document ? { ...plan, skipped: [...plan.skipped, ...rest] } : plan
}

/** What is being dragged over the stage, as far as the browser lets us know before the drop. */
export type DragContent = 'artwork' | 'images' | 'pictures' | 'document' | 'files'

/** The part of a DataTransferItem available while dragging (names are withheld until the drop). */
export interface DragItemLike {
  kind: string
  type: string
}

/** Whether a held file's type says it is JSON: in the AI factory interface (`traces`) JSON lines too, which a trace file is. */
function saysJson(type: string, traces: boolean): boolean {
  return type === 'application/json' || (traces && /json/i.test(type))
}

/**
 * Whether one of the held files may stand as a shape where it is let go. Not where each says it is JSON: a
 * diagram or a recorded run is opened and stands nowhere, and that a JSON file holds parts, or is kept as a
 * file, is known only once it is let go. `traces`: the AI factory interface.
 */
export function mayStand(types: readonly string[], traces = false): boolean {
  return types.some((type) => !saysJson(type, traces))
}

/**
 * `traces`: the AI factory interface, where a file that says it is JSON lines may be a diagram or a trace file,
 * also beside files whose kind the browser does not say: it is told from what is in it once it is let go. Files
 * that all say nothing of their kind may as well be 3D models, in both interfaces: they are 'files', and their
 * hint says all they may be (src/drop/held.ts).
 */
export function describeDrag(items: readonly DragItemLike[], traces = false): DragContent {
  const files = items.filter((i) => i.kind === 'file')
  if (files.length === 0) return 'files'
  if (files.some((i) => i.type === 'application/json')) return 'document'
  if (traces && files.some((i) => i.type !== '') && files.every((i) => i.type === '' || saysJson(i.type, true))) return 'document'
  if (!files.every((i) => i.type.startsWith('image/'))) return 'files'
  const vectors = files.filter((i) => i.type === SVG_TYPE).length
  // All SVG, no SVG at all, or some of each.
  return vectors === files.length ? 'artwork' : vectors === 0 ? 'images' : 'pictures'
}

/** What held files that say they are JSON may open, of one and of several. */
const DROP_DIAGRAM = 'Drop to open this diagram'
const DROP_DIAGRAMS = 'Drop to open diagrams'

/** What is said after it in the AI factory interface: such a file may be a trace file, which is known only once it is let go. */
const OR_RUN = ', or a recorded run'

/** What a held JSON file may be as well, in both interfaces: a shape written as parts, or a JSON of another kind, which is kept as a file. Which, is known only once it is let go. */
const OR_ADDED = ', or to add a shape written as parts, or any other JSON as a file'

/**
 * One line for the hint shown while files are held over the stage.
 * `flat` is true while Alt is held: letting go then adds SVG files as flat pictures instead of shapes.
 * `traces`: the AI factory interface, where a JSON file, and a file of no type, may be a recorded run.
 * `types`: the types of the held files: several that say JSON may be several diagrams, and files that are not all
 * pictures, SVG or JSON are said by their types (src/drop/held.ts).
 */
export function dragHint(content: DragContent, count: number, flat = false, traces = false, types: readonly string[] = []): string {
  if (content === 'document') {
    const several = types.filter((type) => saysJson(type, traces)).length > 1
    return `${several ? DROP_DIAGRAMS : DROP_DIAGRAM}${traces ? OR_RUN : ''}${OR_ADDED}`
  }
  if (content === 'images') return count > 1 ? `Drop to add ${count} images here` : 'Drop to add the image here'
  if (content === 'artwork') {
    if (flat) return count > 1 ? `Drop to add ${count} SVGs here as flat pictures` : 'Drop to add the SVG here as a flat picture'
    return count > 1 ? `Drop to make ${count} shapes from these SVGs, or hold ${keyWord('Alt')} for flat pictures` : `Drop to make a shape from this SVG, or hold ${keyWord('Alt')} for a flat picture`
  }
  if (content === 'pictures') {
    return flat ? `Drop to add ${count} pictures here, all of them flat` : `Drop to add ${count} pictures here. SVGs become shapes; hold ${keyWord('Alt')} to keep them flat`
  }
  return heldHint(types, traces)
}

function quoted(file: FileLike): string {
  return saidName(file.name, 'That file')
}

/** What the empty files of a drop are told, together. */
function emptyWords(files: readonly FileLike[]): string[] {
  if (files.length === 0) return []
  return [files.length === 1 ? `${quoted(files[0])} is empty, so nothing was added.` : `${files.length} files are empty, so nothing was added.`]
}

/**
 * The toast for the files a plan leaves out once its files have their shapes (`withFileShapes`), or null when
 * every file was used. For a drop that opened a diagram, call it only once the diagram really is open (opening
 * reports its own success or failure).
 * `first`: what is said of a file before its size, where something is.
 */
export function skippedMessage<F extends FileLike>(plan: DropPlan<F>, first: (file: F) => string | undefined = () => undefined): string | null {
  const { skipped } = plan
  if (skipped.length === 0) return null
  if (plan.document) {
    // Not a rule being broken: the other files may well be pictures, they just have nowhere to go.
    return skipped.length === 1
      ? `Only the diagram was opened. ${quoted(skipped[0])} was left out.`
      : `Only the diagram was opened. The other ${skipped.length} files were left out.`
  }
  // A file over the store's bound says its size, in the store's own sentence; the empty ones are said together.
  const tooLarge = skipped
    .filter((file) => !isEmpty(file))
    .map((file) => {
      const what = first(file)
      const size = fileWords.tooLarge(file.name, file.size ?? null)
      return what ? `${what} ${size}` : size
    })
  return [...tooLarge, ...emptyWords(skipped.filter(isEmpty))].join(' ')
}

/**
 * The forms of the files of other 3D programs of a drop in which one of them is larger than the store takes: what
 * to export instead is then said once for all of them, added and left out, at the head of the error. None in every
 * other drop. `told`: the teller's word of a file, where what to export is said of it.
 */
export function formsSaidOnce<F extends FileLike>(plan: DropPlan<F>, told: (file: F) => Told | undefined): OtherProgramForm[] {
  const forms = (files: readonly F[]): OtherProgramForm[] => files.map(told).filter(isOtherProgram)
  const large = plan.skipped.filter((file) => !isEmpty(file))
  if (plan.document || forms(large).length === 0) return []
  return forms([...plan.pictures.map(({ file }) => file), ...large])
}

/**
 * What is said of the files past the most that one drop adds, once its first files were taken: how many were
 * left out, and to add those again. Null where none was. It says nothing of how the first fared: each says so itself.
 */
export function leftOutMessage(left: number): string | null {
  if (left === 0) return null
  const those = left === 1 ? '1 was left out: add it again.' : `${left.toLocaleString('en-US')} were left out: add those again.`
  return `Only the first ${MOST_FILES_OF_A_DROP} files are taken at once. ${those}`
}

/** What is said of a drop that Esc ended before its last file: how many of the files that came were added. */
export const stoppedMessage = (added: number, of: number): string => `Stopped: ${added} of ${of.toLocaleString('en-US')} files ${added === 1 ? 'was' : 'were'} added.`

/** A drop of so many files, or fewer, is over before a line could say how to end it. */
const SOON_OVER = 10

/** The line that stands while the diagrams of a drop are opened: null where they stand before it could be read. `reads`: one of them is a file of another diagram tool, which takes a while to read. */
export function openingWords(diagrams: number, reads: boolean): string | null {
  return reads || diagrams > SOON_OVER ? `Opening ${diagrams} diagram files. Esc stops.` : null
}

/** The line that stands while the files of a drop of many are added: what is under way, and the key that ends it. Null for a drop that is soon over. */
export function addingWords(files: number): string | null {
  return files > SOON_OVER ? `Adding ${files} files. Esc stops.` : null
}

/** The toast for an SVG that could not become a shape and was added as a flat picture instead. */
export function flatFallbackMessage(file: FileLike, why: 'empty' | 'too-big'): string {
  const cause = why === 'empty' ? 'has no shapes to build from' : 'is too big to turn into a shape'
  return `${quoted(file)} ${cause}, so it was added as a flat picture.`
}

/** Where the n-th of several dropped pictures goes, so they fan out instead of piling up on one spot. */
export function cascade(at: { x: number; z: number }, index: number, step: number): { x: number; z: number } {
  return { x: at.x + index * step, z: at.z + index * step }
}
