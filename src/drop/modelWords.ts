/**
 * The sentences of a dropped 3D model that is read: while it is read, how much coarser it is drawn, and why it is
 * not drawn. Pure. Fetched with the reader of models, when the first model is let go.
 */
import { sizeWords } from '../files/words'
import { insideCurlyMarks, oneLine } from '../model/line'
import { NAME } from '../name.mjs'
import { MODEL_LIMITS, NAME_CUT } from '../solid/model/limits'
import type { ModelRefusal } from '../solid/model'
import { toldByName } from './tell'
import type { Told } from './tell'
import { firstFewSaid, lastOf } from './words'

const thousands = (n: number): string => n.toLocaleString('en-US')

/**
 * A dropped file's own name as a sentence says it: on one line, with no control character and no mark that turns
 * the direction of the text after it, and by its last units, where its ending is, after the sign of a cut where
 * it has more than a name is said in. The letters of every script stay.
 */
function nameSaid(file: string): string {
  const end = lastOf(file)
  const name = oneLine(end)
  if (end.length === file.length && name.length <= MODEL_LIMITS.nameLetters) return name
  const last = name.slice(-MODEL_LIMITS.nameLetters)
  // The second half of a letter of two units is not said without its first.
  const halved = last.charCodeAt(0) >= 0xdc00 && last.charCodeAt(0) <= 0xdfff
  return NAME_CUT + (halved ? last.slice(1) : last)
}

/** That name between quotation marks that no mark of its own closes. */
const quoted = (file: string): string => `“${insideCurlyMarks(nameSaid(file))}”`

/** What is said the moment a model is let go: its own sentence takes this one's place once it is read. */
export const readingWords = (file: string): string => `Reading ${quoted(file)}…`

/** What is said after the sentence of a model that had more triangles than a drawing keeps of one. */
export const coarserWords = (had: number, drawn: number): string => `It has ${thousands(had)} triangles: ${NAME.display} draws it with ${thousands(drawn)}.`

/**
 * What is said after the sentence of a model that was read with other files of its drop: each is a part of the
 * model, and no shape was made of it. A model may read any number of them: the first few are named, the others counted.
 */
export const readWithWords = (files: readonly string[]): string =>
  `It was read with ${firstFewSaid(files, quoted)}, which ${files.length === 1 ? 'is a part of it and no shape' : 'are parts of it and no shapes'} of ${files.length === 1 ? 'its' : 'their'} own.`

/** What is said after the sentence of a model that stands in the shape's one colour because the file of its colours did not come with it. `file`: the name the model asked for, a stranger's words: it is said as text, in quotation marks. */
export const oneColourWords = (file: string): string => `It is drawn in one colour: drop “${file}” with it for its colours.`

/** What is said after the sentence of a model that stands in the shape's one colour because two of the dropped files have the name of the file of its colours, so that neither was read. `file`: as in `oneColourWords`. */
export const coloursNamedTwiceWords = (file: string): string => `It is drawn in one colour: two of the dropped files are named “${file}”, capitals aside. Drop it again with the right one alone for its colours.`

/**
 * What is said of a model that was not read for want of the file that its shapes are in, by why it had none: the
 * file did not come with it, or two of the dropped files have its name. `file`: the name the model asked for, a
 * stranger's words: it is said as text, in quotation marks. `fate`: what became of the model's own file.
 */
const SHAPES_IN: Partial<Record<ModelRefusal, (file: string, fate: string) => string>> = {
  elsewhere: (file, fate) => `It keeps its shapes in “${file}”, which was not dropped with it: ${fate}. Drop the two together.`,
  'named-twice': (file, fate) => `It keeps its shapes in “${file}”, and two of the dropped files have that name, capitals aside: ${fate}. Drop it again with the right one alone.`,
}

const UNREAD = 'It could not be read as a 3D model'

/** Why a file gave no model, as the head of a sentence that ends in what became of the file. `had`: its triangles, where the reader counted them. */
const WHY: Record<ModelRefusal, (had: number | undefined) => string> = {
  // The reader's word is older than its meaning: the file is no STL at all, neither binary nor text.
  'not-binary-stl': () => `${UNREAD} (it looked like an STL file and is not one)`,
  'cut-short': () => `${UNREAD} (it ends in the middle of a triangle)`,
  empty: () => `${UNREAD} (there is nothing in it to draw)`,
  'not-finite': () => `${UNREAD} (one of its corners is not a number)`,
  // A text file past the bound of bytes, or of corners while they are counted, has no count of its triangles.
  'too-many': (had) =>
    had === undefined
      ? `It is larger than a model ${NAME.display} reads (${sizeWords(MODEL_LIMITS.bytesRead)} and ${thousands(MODEL_LIMITS.trianglesRead)} triangles at the most)`
      : `It has ${thousands(had)} triangles. ${NAME.display} reads models up to ${thousands(MODEL_LIMITS.trianglesRead)}`,
  'too-fine': (had) => `It has ${had === undefined ? 'too many' : thousands(had)} triangles and could not be made coarse enough to draw`,
  'not-3mf': () => `${UNREAD} (it looked like a 3MF file and is not one that ${NAME.display} can read)`,
  'too-large': () => `It holds more than ${NAME.display} reads of one 3D model`,
  'no-faces': () => 'It is a cloud of points with no faces to draw',
  'not-ply': () => `${UNREAD} (it begins as a PLY file, but its header or its faces are damaged)`,
  packed: () => `It is packed with Draco or meshopt, which ${NAME.display} does not read`,
  elsewhere: () => `It keeps its shapes in a separate file, which ${NAME.display} does not read`,
  'named-twice': () => 'It keeps its shapes in a separate file, and two of the dropped files have the name of that file, capitals aside',
  'not-obj': () => `${UNREAD} (it looked like an OBJ file and is not one that ${NAME.display} can read)`,
  'not-amf': () => `${UNREAD} (it looked like an AMF file and is not one that ${NAME.display} can read)`,
  'too-slow': () => `Reading it took longer than ${MODEL_LIMITS.secondsToRead} seconds and was stopped`,
  // Also where a worker cannot close the roads it must not have: the reader's own answer for that is this one.
  'no-worker': () => 'This browser cannot read 3D models',
  stopped: () => UNREAD,
  failed: () => UNREAD,
}

/** What the STL reader answers for a file that is no STL. It is the last reader asked, so a file that no reader took reads one of the two. */
const NO_STL: readonly ModelRefusal[] = ['not-binary-stl', 'cut-short']
/**
 * What is true of a file by the form that its name says it is, and the words of other forms' readers that it is
 * said in place of: the STL reader's, for a file that no reader took; and for a file named as an AMF the 3MF
 * reader's too, which every zip gets that holds no AMF.
 */
const NOT_ITS_FORM: Partial<Record<Told, { says: ModelRefusal; inPlaceOf: readonly ModelRefusal[] }>> = {
  obj: { says: 'not-obj', inPlaceOf: NO_STL },
  amf: { says: 'not-amf', inPlaceOf: [...NO_STL, 'not-3mf'] },
}

/** The refusal that is true of a file of this name. The reader knows a file's bytes and not its name: one named as an OBJ that no reader took is no OBJ that can be read, and nothing of an STL is true of it. */
export function refusalNamed(file: string, refusal: ModelRefusal): ModelRefusal {
  const own = NOT_ITS_FORM[toldByName(file)]
  return own?.inPlaceOf.includes(refusal) ? own.says : refusal
}

const why = (refusal: ModelRefusal, had: number | undefined): string => WHY[refusal](had)

/** Why a file gave no model, and what became of the file. `asked`: the file that the model asked for and that no one file of the drop is: where its shapes are in it, the sentence names it and says what to do. */
function whyAnd(fate: string, refusal: ModelRefusal, had: number | undefined, asked: string | undefined): string {
  const shapesIn = SHAPES_IN[refusal]
  return shapesIn && asked !== undefined ? shapesIn(asked, fate) : `${why(refusal, had)}: ${fate}.`
}

/** What is said after the sentence of a file shape that holds a model which was not read. */
export const keptAsFileWords = (refusal: ModelRefusal, had?: number, asked?: string): string => whyAnd('it is kept as a file', refusal, had, asked)

/** The whole sentence for a model that was not read where the store cannot hold its file either. */
export const notAddedWords = (file: string, refusal: ModelRefusal, had?: number, asked?: string): string =>
  `${quoted(file)} was not added as a 3D model. ${whyAnd('nothing was added', refusal, had, asked)}`

/** What a command says of a 3D model file that it was handed with no diagram to stand in: nothing is kept of it. */
export const modelNeedsDiagramWords = (file: string): string => `${quoted(file)} is a 3D model, which is kept with a diagram and not by itself. Add --diagram <diagram> to stand it in one.`

/** What a command says of a 3D model file that does not lie under the folder of its diagram. `folder`: that folder, said on one line. */
export const modelOutsideWords = (file: string, folder: string): string =>
  `${quoted(file)} was not added as a 3D model. A model file is read only from the folder of its diagram (${oneLine(folder)}) or from a folder inside it: copy the file there, then add it again.`

/** What a command says of a model that it stood, after the lines of what the diagram keeps of it: its triangles, or both counts where it is drawn coarser than its file. */
export const modelStandsWords = (had: number, drawn: number): string =>
  had > drawn ? `It stands as a 3D model. ${coarserWords(had, drawn)}` : `It stands as a 3D model of ${thousands(drawn)} ${drawn === 1 ? 'triangle' : 'triangles'}.`
