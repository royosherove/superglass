/** Every sentence said of a file a diagram uses, in one place: the page, the server and the command line read them here. */

import { isRecord, LONGEST_SHOWN, show, showSome } from '../api/fields'
import { variableWritten } from '../api/variables.mjs'
import { cutName, firstFewSaid, nameOnOneLine } from '../drop/words'
import { NAME } from '../name.mjs'
import type { FileType } from './kinds'
import { FILE_LIMITS } from './limits'

const KB = 1024
const MB = KB * KB
const GB = MB * KB

/** A number with one decimal place, and none where it is whole. */
const short = (value: number): string => String(Math.round(value * 10) / 10)

/** A size as a person says it: "41.2 MB", "48 kB", "2 GB". */
export function sizeWords(bytes: number): string {
  if (bytes >= GB) return `${short(bytes / GB)} GB`
  if (bytes >= MB) return `${short(bytes / MB)} MB`
  if (bytes >= KB) return `${Math.round(bytes / KB)} kB`
  return bytes === 1 ? '1 byte' : `${bytes} bytes`
}

/**
 * The size of a file that is over a bound, as its sentence says it before that bound: "larger than" the bound
 * where the size's own words are the bound's (a file a few bytes over 2 MB is "2 MB" too), and where the size
 * was never said.
 */
export function overWords(bytes: number | null, bound: number): string {
  const most = sizeWords(bound)
  const size = bytes === null ? most : sizeWords(bytes)
  return size === most ? `larger than ${most}` : size
}

/** Where the line that starts the server is typed: in any other folder npx asks its registry for a package of that name, which is not this app. */
export const IN_THE_FOLDER = `in the folder where ${NAME.display} is installed`
const START_THE_SERVER = `${NAME.npx} start, ${IN_THE_FOLDER}`

/** The option of megabytes of the commands that start the server, and the variable that sets the store's bound where no option does. */
const STORE_OPTION = '--max-files'
const STORE_VARIABLE = variableWritten('MAX_FILES')

/**
 * Where a full store gets more room, said to whoever runs the server and as no order to the reader: an agent of
 * the app's chat reads the server's answer too, and that server started it. The server's own answer to every
 * client names its option; the command line also stores with no server, where the variable alone sets the bound.
 */
const MORE_ROOM = {
  page: `Whoever runs the server can start it with more room: ${STORE_OPTION} <MB>.`,
  commandLine: `More room: ${STORE_VARIABLE} or the server's ${STORE_OPTION}, in MB.`,
} as const

/** Why a full table takes no file more: the clause that each of its sentences begins with. */
const TABLE_FULL = `This drawing already holds ${FILE_LIMITS.entries.toLocaleString('en-US')} files, the most one drawing can hold`

/** Why a drawing takes no bytes more inside itself: the clause that each of its sentences begins with. */
const INSIDE_MOST = `A drawing keeps at most ${sizeWords(FILE_LIMITS.insideAll)} of files inside itself`

/** The way on where the server would take the file. */
const START_FOR_MORE = `Start the server to add more: ${START_THE_SERVER}`

/** The files of one drop past the first that were said by their names, as a sentence counts them: "1 more file was", "4 more files were". */
const moreWere = (count: number): string => (count === 1 ? '1 more file was' : `${count.toLocaleString('en-US')} more files were`)

/** What a paste says of the `count` files that did not come along, after why: the shapes came, those files did not. */
const pastedWithout = (why: string, count: number): string =>
  `${why}, so ${count === 1 ? '1 file' : `${count} files`} of what was pasted did not come along. Paste into another drawing to keep ${count === 1 ? 'it' : 'them'}.`

/**
 * A file's name in a sentence that has its own quotation marks, or none: on one line and without the marks that
 * turn the direction of the text after them; "file", as the table names a file that has no name, where nothing
 * of it is left.
 */
const plain = (name: string): string => nameOnOneLine(name) || 'file'

/** That name between straight quotation marks that no mark of its own closes: a straight mark in it is said as the single one. */
const inStraightMarks = (name: string): string => `"${plain(name).replaceAll('"', "'")}"`

/**
 * That name between straight marks as a short sentence says it: sixty letters of it at the most, as the
 * sentences of the table say a name (`show`), counted once the marks that show nothing are out, and ended with
 * an ellipsis where it is cut.
 */
const shortInStraightMarks = (name: string): string => inStraightMarks(cutName(plain(name), LONGEST_SHOWN))

/** What a file that is no picture is called on the picture shape that names it; any other is a "file". */
const KIND: Partial<Record<FileType, string>> = {
  'application/pdf': 'PDF',
  'application/zip': 'zip',
  'font/ttf': 'font',
  'font/woff': 'font',
  'text/plain': 'text',
  'model/gltf-binary': '3D model',
}

/** What a file that is no picture is called: "PDF", "text"; any other is a "file". */
export const kindOf = (type: FileType): string => KIND[type] ?? 'file'

/** Why a picture that a drawing names for its canvas is not drawn, as the end of the sentence that says so. */
const CANVAS_NOT_DRAWN = {
  'not-here': 'its file is not here',
  'no-picture': 'its file is not a PNG, JPEG, GIF or WebP picture',
  unread: 'it cannot be read',
} as const

export const fileWords = {
  /** What the page says, once, of a picture that a drawing names for its canvas and that is not drawn. */
  canvasNotDrawn: (name: string, why: keyof typeof CANVAS_NOT_DRAWN): string => `The canvas picture ${inStraightMarks(name)} is not drawn: ${CANVAS_NOT_DRAWN[why]}. The canvas keeps its colour.`,

  /** On a picture shape whose file's bytes are not in this workspace's store, nor inside the document. */
  notHere: 'File not here',

  /** On a picture shape while its picture is on its way from the store. */
  loading: 'Loading picture…',

  /** On a picture shape that names a file that is no picture: "spec.pdf (PDF)". */
  shownAsFile: (name: string, type: FileType): string => `${plain(name)} (${kindOf(type)})`,

  /** `bytes` is null where the size was never said and the file was cut off at the bound. */
  tooLarge: (name: string, bytes: number | null): string =>
    `${show(name)} is ${overWords(bytes, FILE_LIMITS.file)}. ${NAME.display} takes files up to ${sizeWords(FILE_LIMITS.file)}.`,

  tooLargeInside: (name: string, bytes: number): string =>
    `${show(name)} is ${overWords(bytes, FILE_LIMITS.inside)}. Without the ${NAME.display} server a drawing keeps files up to ${sizeWords(FILE_LIMITS.inside)} inside itself. Start the server to add larger ones: ${START_THE_SERVER}`,

  /** A file whose bytes would be more than a drawing keeps inside itself, by its name, at a door where the server would take it: a drop, a chosen file, an operation's card. */
  insideFullNamed: (name: string): string => `${INSIDE_MOST}, so ${show(name)} was not added. ${START_FOR_MORE}`,

  /** Of one drop's files past the first that were refused so by their names: how many more were not added. */
  insideFullMore: (count: number): string => `${INSIDE_MOST}, so ${moreWere(count)} not added. ${START_FOR_MORE}`,

  /** The same of a file that comes with its bytes inside whatever the server: a shape of one's own that holds its file. */
  insideFullKept: (name: string): string => `${INSIDE_MOST}, so ${show(name)} was not added. Add it to another drawing.`,

  /**
   * A drawing's table takes no entry more, so the file of this name was not added: the file of an operation's
   * card, of a shape of one's own, and a dropped file by the name under which it was let go; a drop of several
   * says it of each file that was not added. A full table lets go of the entries that nothing of the drawing
   * names (src/files/refs.ts `withRoom`); this is said where every entry is named, so the way on is another
   * drawing.
   */
  tableFullNamed: (name: string): string => `${TABLE_FULL}, so ${show(name)} was not added. Add it to another drawing.`,

  /** Of one drop's files past the first that the full table refused by their names: how many more were not added. */
  tableFullMore: (count: number): string => `${TABLE_FULL}, so ${moreWere(count)} not added. Add ${count === 1 ? 'it' : 'them'} to another drawing.`,

  /** A paste whose shapes name `count` files that the full table could not take. */
  pastedWithoutFiles: (count: number): string => pastedWithout(TABLE_FULL, count),

  /** A paste whose shapes name `count` files whose bytes, inside their entries, would be more than the drawing keeps inside itself. */
  pastedPastInside: (count: number): string => pastedWithout(INSIDE_MOST, count),

  /** In the answer of an operation whose card took the room of `count` files that nothing of the drawing names: their count, and nothing else of them. */
  madeRoom: (count: number): string =>
    `To make room for this file, ${count === 1 ? '1 file' : `${count.toLocaleString('en-US')} files`} that no shape names any more left the drawing's files. Undo brings ${count === 1 ? 'it' : 'them'} back.`,

  storeFull: (limit: number, where: keyof typeof MORE_ROOM): string => `This workspace's files are full (${sizeWords(limit)}). ${MORE_ROOM[where]}`,

  /**
   * What an export says of the pictures it could not find: the first few by their names, and how many more.
   * `withSmall` is how many of them have a small picture, which then stands in; one that has none is drawn
   * without a picture.
   */
  notHereUsed: (names: readonly string[], withSmall: number): string => {
    const quoted = firstFewSaid(names, inStraightMarks)
    const one = names.length === 1
    const said = one ? `1 file is not here: ${quoted}.` : `${names.length.toLocaleString('en-US')} files are not here: ${quoted}.`
    if (withSmall === names.length) return `${said} ${one ? 'Its small picture was used' : 'Their small pictures were used'}.`
    if (withSmall === 0) return `${said} ${one ? 'Its shape is' : 'Their shapes are'} drawn without a picture.`
    return `${said} Their small pictures were used where they have one.`
  },

  /** What an export says, once, of a picture that fills the canvas or a shape, where its file leaves such a picture out. */
  fillLeftOut: 'A picture that fills the canvas or a shape is not in this file: the colour under it is drawn instead.',

  pictureTooWide: (name: string, pixels: number, side: 'wide' | 'tall'): string =>
    `${show(name)} is ${pixels} px ${side}. A picture is at most ${FILE_LIMITS.pictureSide} px on a side.`,

  pictureTooLarge: (name: string, bytes: number): string => `${show(name)} is ${overWords(bytes, FILE_LIMITS.pictureBytes)}. A picture is at most ${sizeWords(FILE_LIMITS.pictureBytes)}.`,

  tooMany: 'Too many files at once. Wait a moment and send it again.',

  /** Of one drop's files that the server did not take at its bound of uploads a minute: how many, and when to add them again. */
  tooManyOf: (count: number): string =>
    `${count === 1 ? '1 file was' : `${count.toLocaleString('en-US')} files were`} not added: the ${NAME.display} server takes only so many in a minute. Add ${count === 1 ? 'it' : 'them'} again in a minute.`,

  notSent: (name: string): string => `${inStraightMarks(name)} was not added: the ${NAME.display} server did not take it. Try again.`,

  noSuchFile: (hash: string): string => `This workspace has no file ${hash.slice(0, 8)}….`,

  notAHash: 'A file is named by its hash: 64 characters, each a digit or a letter from a to f.',

  /** What an operation is told of a `file` it sent, where the file cannot be the shape's. */
  sentForPicture: '"file" is shown by a picture shape: give "kind": "image" with it.',

  sentTwice: '"file" and "image" are two pictures for one shape: send one of them.',

  /** What an operation is told of a `file` it sent with "kind": "art", where a shape cannot stand by it as a 3D model. */
  sentTwoBodies: (field: string): string => `A shape of kind "art" stands as the 3D model that "file" names or by its "${field}", not both: leave one out.`,

  sentInPlaceOfConcept: '"file" stands a 3D model in place of a concept: leave "concept" out. To let the shape take part in a run, give it a role with "factory".',

  sentNoModelId: (id: string, name: string): string =>
    `"file" names ${show(id)} (${shortInStraightMarks(name)}), which is no 3D model, and a shape of kind "art" stands only as one: give "kind": "image" to show that file.`,

  sentNoModelCard: (name: string): string =>
    `"file" is the card of ${shortInStraightMarks(name)} and says no 3D model that can be read, and a shape of kind "art" stands only as one: give the card "solid": { "triangles": 1 to ${FILE_LIMITS.triangles.toLocaleString('en-US')}, "box": [width, depth, height] }, or give "kind": "image" to show the file.`,

  sentHeldAsNoModel: (id: string, name: string): string =>
    `"file" is the card of a 3D model, and this document already holds the same bytes as ${show(id)} (${shortInStraightMarks(name)}), which says none: a shape of kind "art" cannot stand by it. Give "kind": "image" to show the file.`,

  sentNoSuchEntry: (id: string, ids: readonly string[]): string =>
    `"file" names ${show(id)}, which is not among this document's files${ids.length > 0 ? ` (${ids.join(', ')})` : ' (it has none)'}. Send the card an upload answered instead: { "hash", "bytes", "type", "name" }.`,

  sentNoCard: '"file" must be an id of this document\'s files, or the card an upload answered: { "hash" (64 hex characters), "bytes", "type", "name" }.',

  /** What a document's reader says of a word that names no entry of the table: a shape's `file`, or the word of a picture fill by its path. */
  noSuchEntry: (id: string, word = 'file'): string => `"${word}" names ${JSON.stringify(id)}, which is not in the document's files; ignored.`,

  wrongKindForFile: '"file" is for picture shapes and for artwork shapes that stand as a model, and this is neither; ignored.',

  noPicture: (id: string, word = 'file'): string => `"${word}" names ${JSON.stringify(id)}, which is no picture (PNG, JPEG, GIF or WebP); ignored.`,

  noModel: (id: string): string => `"file" names ${JSON.stringify(id)}, which is no 3D model, and an artwork shape stands only as one; ignored.`,
} as const

/** What the hand that chooses a picture for the canvas says. */
export const canvasPictureWords = {
  /** A chosen picture, where another drawing took the stage while the picture was on its way to the store: it was laid in neither. */
  otherDrawing: (name: string): string => `${shortInStraightMarks(name)} was not set as the canvas picture: another drawing was opened meanwhile. Choose the picture again.`,
} as const

/** What the hand that fills selected shapes with a picture says where it laid none: the chosen file by its name. */
export const shapePictureWords = {
  /** Another drawing took the stage while the picture was on its way to the store: it was laid in neither. */
  otherDrawing: (name: string): string => `${shortInStraightMarks(name)} did not fill the shapes: another drawing was opened meanwhile. Choose the picture again.`,
  /** Another diagram of the same drawing has the stage once the store has answered, whether the stage went inside a shape or came back out. */
  otherDiagram: (name: string): string => `${shortInStraightMarks(name)} did not fill the shapes: the view moved to another diagram of this drawing meanwhile. Choose the picture again.`,
  /** None of the shapes that were selected at the press stands, or draws a picture, once the store has answered. */
  shapesGone: (name: string): string => `${shortInStraightMarks(name)} did not fill a shape: the selected shapes were removed or changed meanwhile. Choose the picture again.`,
} as const

/** The card that an upload answers, as a refusal names it. */
const CARD_SAID = '{ "hash" (64 hex characters), "bytes", "type", "name" }'

/**
 * What the operation that lays the picture of the canvas answers and refuses. `field` is the name of the field
 * that was sent and `tile` the name of the field of the width; whatever was sent stands in marks, cut short.
 */
export const canvasPictureSent = {
  /** The picture stands: the id of its entry, the name of its file and the width of one tile as it is written. */
  laid: (id: string, name: string, width: number): string => `The canvas picture is ${show(name)} (file ${show(id)}), one tile ${width} units wide.`,

  tileLaid: (width: number): string => `One tile of the canvas picture is now ${width} units wide.`,

  takenOff: 'The canvas picture is taken off: the canvas shows its colour.',

  noneStood: 'The canvas had no picture: nothing changed.',

  /** An id that the table has not: a few of the ids that it has, and how many more. */
  noSuchEntry: (field: string, id: string, ids: readonly string[]): string =>
    `"${field}" names ${show(id)}, which is not among this document's files${ids.length > 0 ? ` (${showSome(ids)})` : ' (it has none)'}. Send the id of a picture among them, or the card an upload answered: ${CARD_SAID}.`,

  noPictureId: (field: string, id: string, name: string): string => `"${field}" names ${show(id)} (${show(name)}), which is no picture. Send the id or the card of a PNG, JPEG, GIF or WebP picture.`,

  noPictureCard: (field: string, name: string): string => `"${field}" is the card of ${show(name)}, which is no picture. Send the id or the card of a PNG, JPEG, GIF or WebP picture.`,

  /** Whatever is neither an id nor a card. */
  noCard: (field: string, sent: unknown): string =>
    `"${field}" must be an id of this document's files, the card an upload answered: ${CARD_SAID}, or null, which takes the picture off; not ${isRecord(sent) ? 'an object that is no such card' : show(sent)}.`,

  tileNull: (tile: string, bounds: { least: number; most: number }): string =>
    `"${tile}" must be a number, not null: the canvas picture repeats, and one tile is ${bounds.least} to ${bounds.most.toLocaleString('en-US')} units wide. Leave "${tile}" out to keep the width that stands.`,

  tileBesideNone: (tile: string, width: number, field: string): string => `"${tile}" ${width} was sent beside "${field}" null: a width is kept only beside a picture. Send "${field}" null alone to take the picture off.`,

  tileAlone: (tile: string, width: number, field: string): string =>
    `"${tile}" ${width} has no picture to repeat: the canvas has none. Send "${field}" with it: the id of a picture among this document's files, or the card an upload answered.`,
} as const

/** How many shapes, as a sentence counts them. */
const shapesCounted = (count: number): string => `${count.toLocaleString('en-US')} ${count === 1 ? 'shape' : 'shapes'}`

/** What an answer says of the shapes that an operation passed over, and of those whose gradient is not drawn. */
const besideThePicture = (passedOver: number, lack: 'draw' | 'wear', gradients: number): string =>
  (passedOver > 0 ? ` ${shapesCounted(passedOver)} ${passedOver === 1 ? `was passed over: it ${lack}s` : `were passed over: they ${lack}`} no picture.` : '') +
  (gradients > 0 ? ` ${shapesCounted(gradients)} ${gradients === 1 ? 'keeps' : 'keep'} a gradient, which is not drawn under a picture.` : '')

/** What an operation counted while it laid a picture on its shapes: how many wear it now, how many of them it wrote, how many it passed over, and how many keep a gradient under it. */
export interface ShapePictureCounts {
  wear: number
  written: number
  passedOver: number
  gradients: number
}

/**
 * What an operation that fills shapes and zones with a picture answers and refuses. `field` is the name of the
 * field of the picture as it was sent and `tile` that of the width; whatever was sent stands in marks, cut short.
 * What it refuses of the picture itself is said by the sentences of `canvasPictureSent` that take a field.
 */
export const shapePictureSent = {
  /** A shape that the operation names and whose kind draws no picture. */
  drawsNone: (field: string, id: string, kind: string): string =>
    `"${field}" was sent for ${show(id)}, a shape of kind ${show(kind)}, which draws no picture: a plain shape or a zone wears one. Leave "${field}" out, or name plain shapes and zones alone.`,

  tileNull: (tile: string, bounds: { least: number; most: number }): string =>
    `"${tile}" must be a number, not null: a picture on a shape repeats, and one tile is ${bounds.least} to ${bounds.most.toLocaleString('en-US')} units wide. Leave "${tile}" out to keep the width that stands.`,

  /** A width alone for a shape that the operation names and that has no picture. */
  tileAlone: (tile: string, width: number, id: string, field: string): string =>
    `"${tile}" ${width} has no picture to repeat: ${show(id)} has none. Send "${field}" with it: the id of a picture among this document's files, or the card an upload answered.`,

  /** The picture stands on the shapes: `width` is the width of one tile where it is one for all of them. */
  laid: (id: string, name: string, width: number | undefined, { wear, written, passedOver, gradients }: ShapePictureCounts): string => {
    const tiles = width === undefined ? 'each at the tile width it had' : `one tile ${width} units wide`
    const beside = besideThePicture(passedOver, 'draw', gradients)
    if (wear === 0) return `Nothing changed: no shape took the picture ${show(name)} (file ${show(id)}).${beside}`
    const wears = `${shapesCounted(wear)} ${wear === 1 ? 'wears' : 'wear'} the picture ${show(name)} (file ${show(id)}), ${tiles}`
    return `${written === 0 ? `Nothing changed: ${wears} already` : wears}.${beside}`
  },

  /** A width that was sent alone, on the shapes that have a picture. */
  tileLaid: (width: number, { wear, written, passedOver }: ShapePictureCounts): string => {
    const beside = besideThePicture(passedOver, 'wear', 0)
    if (wear === 0) return `Nothing changed: no shape here has a picture to repeat.${beside}`
    const on = `on ${shapesCounted(wear)}`
    return `${written === 0 ? `Nothing changed: one tile of the picture is ${width} units wide ${on} already` : `One tile of the picture is now ${width} units wide ${on}`}.${beside}`
  },

  /** The picture was taken off `count` shapes. */
  takenOff: (count: number): string =>
    count === 0 ? 'No shape had a picture: nothing changed.' : `The picture is taken off ${shapesCounted(count)}: ${count === 1 ? 'it shows its fill' : 'they show their fill'}.`,
} as const
