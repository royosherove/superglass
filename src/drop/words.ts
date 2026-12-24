/** The sentences of a drop that more than one place says, and the one rule for the name of a shape made from a file. Pure. */

import { cutTo, insideCurlyMarks, oneLine } from '../model/line.ts'
import { NAME } from '../name.mjs'

/**
 * The forms of a 3D model file that Superglass reads and stands as a shape, by their names: ONE FORM A LINE. The hand
 * that lays a reader for another form adds its line here: the command that adds a file is found by each of them.
 */
export const FORMS_READ: readonly string[] = [
  'STL',
  '3MF',
  'PLY',
  'AMF',
  'GLB',
  'glTF',
  'OBJ',
]

/** What is said of a 3D model that was let go with Alt held, after the sentence of its file shape. `alt` is that key's word on the person's keyboard. */
export const altKept = (alt: string): string => `${alt} was held: it is kept as a file.`

/** What is said wherever a CAD file is kept as a file: by the hint while one is held, and once it was added. */
export const CAD_NOT_DRAWN = `${NAME.display} does not draw CAD files (STEP, IGES) yet`

/**
 * The word that a sentence says of each form of a file of another 3D program, by the teller's word for it
 * (`OtherProgramForm` of tell.ts, which this file does not import: the stage hands the teller's word on, so the
 * type check holds the two lists equal), in the order a sentence names them: ONE FORM A LINE.
 */
const OTHER_PROGRAMS = {
  fbx: 'FBX',
  collada: 'Collada',
  usd: 'USD',
  blender: 'Blender',
} as const

/** A form of a file of another 3D program, as a sentence is handed it. */
export type OtherProgram = keyof typeof OTHER_PROGRAMS

/** What a file of another 3D program is exported as instead, each with its article: forms that are read (`FORMS_READ`). */
export const EXPORT_INSTEAD: readonly string[] = ['an STL', 'an OBJ', 'a GLB']

/**
 * What is said of dropped files of other 3D programs, of these forms: that they are not read, and what to export
 * instead. Of one form it has eighty letters at the most: a line that shows the beginning of a saying shows it whole.
 */
export function exportInstead(forms: readonly OtherProgram[]): string {
  const words = Object.entries(OTHER_PROGRAMS).flatMap(([form, word]) => (forms.includes(form as OtherProgram) ? [word] : []))
  return `${NAME.display} does not read ${inARow(words, 'or')} files: export ${inARow(EXPORT_INSTEAD, 'or')} instead.`
}

/**
 * What is said while files of other 3D programs are held over the stage: that letting go adds them as files, that
 * they are not read, and what to export instead. One file is said by its form, several by none: each has no more
 * letters than the longest hint of the stage (109).
 */
export function heldNotRead(form?: OtherProgram): string {
  if (form) return `Drop to add it as a file. ${exportInstead([form])}`
  return `Drop to add these as files. ${NAME.display} does not read them: export ${inARow(EXPORT_INSTEAD, 'or')} instead.`
}

/** What files are told while presenting, as they come over the page: nothing changes before a room. */
export const WHILE_PRESENTING = 'Leave presenting to add files'

/** What files are told that are let go while an export runs: nothing may change under a capture in progress. */
export const WHILE_EXPORTING = 'Nothing was added: an export is running. Drop the files again when it is done.'

/** What is told that is opened or let go while the file of this name is read into a diagram: one file is converted at a time. */
export const whileConverting = (fileName: string): string => `${saidAlone(fileName, 'A file')} is still being converted, so nothing else was opened or added. Try again when it is done.`

/** What files are told that are let go beside the stage, on a panel or a bar: where they would have become shapes. */
export const BESIDE_STAGE = 'Nothing was added. Let files go on the drawing itself, not on a panel or a bar.'

export const FOLDER = 'A folder cannot be dropped. Drop its files.'

/** The way out for an SVG that lost something on its way to a shape: the title of its command and the words on its button. */
export const AS_PICTURE = 'Add as a picture instead'

/** What is said beside that button, of the shape the SVG became. */
export const notAsDrawn = (shape: string): string => `${saidName(shape, 'This shape')} is not exactly as it was drawn.`

/** How much of a file's name a pattern is asked: its last units, where its ending and its last part lie. A file system gives a name 255. */
const NAME_UNITS = 1024
/** The end of a file's name that a pattern may be asked: a name is a stranger's words, and its length is bound before any is. */
export const lastOf = (fileName: string): string => fileName.slice(-NAME_UNITS)
/** The beginning of a file's name, bound in the same way: what a sentence that says the name is made of. */
export const firstOf = (fileName: string): string => cutTo(fileName, NAME_UNITS)

/** What a shape is called where its file's name leaves nothing to call it by: the word of its kind, by the file's ending. */
const kindWord = (fileName: string): string => (/\.svg$/i.test(lastOf(fileName)) ? 'Drawing' : 'Picture')

/**
 * The name of a shape made from a file: the file's name without its path and its ending, as words, 40 characters
 * at the most, with no control character. A file's shape has a name always: `unnamed` where nothing of the
 * file's name is left. What has no file name at all (a pasted drawing) is named after none.
 */
export function shapeNameOf(fileName: string, unnamed = kindWord(fileName)): string {
  const base = lastOf(fileName).replace(/^[\s\S]*[\\/]/, '').replace(ENDING, '')
  const words = base.replace(/[\p{Cc}\s_-]+/gu, ' ').trim()
  if (words === '') return fileName === '' ? '' : unnamed
  const label = cutName(words)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** The longest name that a file gives a shape or a sentence, in characters. */
const LONGEST_NAME = 40

/** What is said of a name within `longest` characters: all of it, or its beginning, with no half of a pair at the cut. */
const beginningOf = (name: string, longest: number): string => (name.length > longest ? cutTo(name, longest - 1).trimEnd() : name)

/**
 * A name within `longest` characters: cut where it is longer, with no half of a pair at the cut, and ended
 * with an ellipsis. A shape's name is cut so, and a file's name in a sentence.
 */
export function cutName(name: string, longest = LONGEST_NAME): string {
  const beginning = beginningOf(name, longest)
  return beginning === name ? name : `${beginning}…`
}

/** What a name shows: a letter, a digit, a mark of punctuation or a sign. Blanks, marks of direction and marks of no width show nothing. */
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u

/**
 * What shows nothing in a name and no script needs: every character that Unicode lets a page leave undrawn (the
 * marks of no width, the soft hyphen, the tag characters and the filler letters among them), the three marks of
 * an annotation, and the mark that stands for an object that is not there.
 */
const UNSEEN = String.raw`[\p{Default_Ignorable_Code_Point}\ufff9-\ufffc]`

/** One that shows, beside which an unseen mark may be needed: a letter, a mark that stands on one, a digit, a mark of punctuation or a sign. */
const SEEN = String.raw`(?!${UNSEEN}|\u2800)[\p{L}\p{M}\p{N}\p{P}\p{S}]`

/**
 * The unseen marks that a script, or a picture made of several, needs to read right, each only where it does: a
 * selector right behind the one whose form it chooses; a joiner between two that show (the letters of Persian
 * and of the Indic scripts, the parts of a joined picture), where a selector may stand before it.
 */
const NEEDED = String.raw`(?<=${SEEN})\p{Variation_Selector}|(?<=${SEEN}\p{Variation_Selector}?)\p{Join_Control}(?=${SEEN})`

/** Every unseen mark of a name: one that is needed where it stands is caught, and so stays. */
const UNSEEN_MARKS = new RegExp(`(${NEEDED})|${UNSEEN}`, 'gu')

/** A run of blanks of any width, the Braille blank among them: many of them would push the end of a name out of sight. */
const BLANKS = /[\p{Z}\u2800]+/gu

/**
 * A file's name as one line that a sentence can say: its beginning, with no control character, each run of
 * breaks of lines and of blanks of any width one blank, without the marks that turn the direction of the text
 * after them, and without what shows nothing and no script needs. A sentence that has its own cut and its own
 * quotation marks says this; every other says `saidName`.
 */
export const nameOnOneLine = (fileName: string): string => oneLine(firstOf(fileName)).replace(UNSEEN_MARKS, '$1').replace(BLANKS, ' ').trim()

/**
 * A file as a sentence names it: the beginning of its name in quotation marks that no mark of its own closes,
 * on one line, without the marks that turn the direction of the text after them, cut as a shape's name is. A
 * name is a stranger's words: a sentence that says it must still read as one sentence. `otherwise`: what the
 * sentence says of a file whose name shows nothing.
 */
export function saidName(fileName: string, otherwise: string, longest = LONGEST_NAME): string {
  const name = shownName(fileName, longest)
  return name === '' ? otherwise : `“${insideCurlyMarks(name)}”`
}

/**
 * The beginning of a file's name on one line, cut to `longest` characters: nothing where what is said of it shows
 * nothing. That is asked before the ellipsis of a cut, which shows whatever the name does.
 */
function shownName(fileName: string, longest: number): string {
  const name = nameOnOneLine(fileName)
  return SHOWS.test(beginningOf(name, longest)) ? cutName(name, longest) : ''
}

/** How much of its name a sentence says of the one file that it names: a saved diagram's name carries twelve characters of ending. */
const LONGEST_ALONE = 80

/** A file where it is the one file that its sentence names (the file that was opened or could not be, the file that Save wrote or could not write): as `saidName` says a file, by more of its name. */
export const saidAlone = (fileName: string, otherwise: string): string => saidName(fileName, otherwise, LONGEST_ALONE)

/** A file in a row of a list, which is a label and no sentence, and which a person chooses by: its name as `saidAlone` cuts it, on one line, with no marks around it. */
export const rowName = (fileName: string, otherwise: string): string => shownName(fileName, LONGEST_ALONE) || otherwise

/** How many files a sentence names one by one: it counts the ones past them, so that it stays a sentence whatever a drop holds. */
const MOST_NAMED = 3

/** The first of several things that a sentence names one by one, and how many more of them there are. */
export function firstFew<Thing>(all: readonly Thing[]): { named: readonly Thing[]; more: number } {
  return { named: all.slice(0, MOST_NAMED), more: Math.max(0, all.length - MOST_NAMED) }
}

/** The first few of several things in a row, each as `say` says it, and how many more there are: "a, b, c and 4 more". */
export function firstFewSaid<Thing>(all: readonly Thing[], say: (one: Thing) => string): string {
  const { named, more } = firstFew(all)
  return `${named.map(say).join(', ')}${more > 0 ? ` and ${more.toLocaleString('en-US')} more` : ''}`
}

/** A file name's ending: one to five letters and digits after its last full stop (pdf, blend). */
const ENDING = /\.([a-z0-9]{1,5})$/i

/** The word on a file shape's page: the ending of its name in capitals (PDF, BLEND), and FILE where it has none. */
export function markWord(fileName: string): string {
  return ENDING.exec(lastOf(fileName))?.[1].toUpperCase() ?? 'FILE'
}

/** The endings that say a file is of a kind the page writes a picture in; the first is the one it gives. */
const PICTURE_ENDINGS: Record<string, readonly string[]> = { 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg'], 'image/webp': ['webp'] }

/**
 * The name a dropped picture is stored under once the page has drawn it anew as `type`: the file's own name
 * where its ending says that kind already, else with the kind's ending in its place ("swatch.bmp" drawn as a
 * JPEG is "swatch.jpg"), so that the file "Download" gives back is what its name says.
 */
export function drawnPictureName(fileName: string, type: string): string {
  const endings = PICTURE_ENDINGS[type]
  const ending = ENDING.exec(lastOf(fileName))?.[1]
  if (!endings || (ending !== undefined && endings.includes(ending.toLowerCase()))) return fileName
  return `${ending === undefined ? fileName : fileName.slice(0, -ending.length - 1)}.${endings[0]}`
}

/** The title of the command that adds an SVG file as an artwork shape, with no pointer. */
export const ADD_ARTWORK = 'Add artwork from an SVG file'

/** The title of the command that adds files chosen with the keys, as a drop adds them. */
export const ADD_FILE = 'Any file from your computer…'

/** One dropped file that became a shape. */
export interface Taken {
  /** The file's name, and its shape's. */
  file: string
  shape: string
  /** What the shape is: one drawn from the file, a picture, a 3D model that stands, or a file shape that holds the file. */
  as: 'shape' | 'picture' | 'model' | 'file'
  /**
   * Where a store holds something of the file: on the Superglass server, or inside the drawing. What it holds follows
   * from what the shape is (`heldOf`): the page's own copy of a picture, the small form that the page made of a
   * 3D model, and of any other the file as it came.
   */
  kept?: 'server' | 'drawing'
  /** The file is a CAD file (STEP, IGES), which is kept as a file and not drawn. */
  cad?: boolean
  /** The file is of another 3D program, in this form: it is kept as a file and not read. */
  other?: OtherProgram
  /** The file was asked whether it is a diagram, since its type or its name call it one, and is none: it is kept as a file and not opened. */
  noDiagram?: boolean
  /** What else is said of this file, as a sentence about "it": how much coarser its model is drawn, or why it is kept as a file. */
  said?: string
  /** What the file is, where that is why it is kept as a file, as a sentence about "this file": of a file that came alone it is said before its name, in place of `said`. */
  what?: string
}

/** What a shape made from a file is called in its sentence. */
const AS = { shape: 'shape', picture: 'picture', model: '3D model', file: 'file' } as const

const WHERE = { server: `uploaded to the ${NAME.display} server`, drawing: 'kept inside this drawing' } as const
const KEPT = { server: ` and ${WHERE.server}`, drawing: `, ${WHERE.drawing}` } as const

/** What of a dropped file went to the server: the file as it came, a copy of a picture that the page drew, or the small form that the page made of a 3D model. */
export type Sent = 'file' | 'copy' | 'form'

/** What went to the server, as the sentence of an upload with no shape names it: nothing is said to be uploaded that did not leave the page. */
const SENT: Record<Sent, (fileName: string) => string> = {
  file: (fileName) => saidName(fileName, 'A file'),
  copy: (fileName) => `A copy of ${saidName(fileName, 'a picture')} that this page made`,
  form: (fileName) => `A small form of ${saidName(fileName, 'a 3D model')} that this page made`,
}

/**
 * Said where a file reached the server and its shape was not added after all: what was sent (`sent`) is there
 * and no shape names it, and no upload is silent. After the layer's own sentence where the layer stopped taking
 * shapes while the file was on its way, with when to add it again; after the table's sentence where the table
 * filled meanwhile (`tableFull`), which has said what to do.
 */
export const uploadedWithNoShape = (fileName: string, tableFull = false, sent: Sent = 'file'): string =>
  `${SENT[sent](fileName)} was already ${WHERE.server}, and no shape was added for it.${tableFull ? '' : ' Add the file again once the layer takes shapes.'}`

/** The kinds of thing that a store holds of a dropped file, in the order a sentence counts them. */
const KINDS_HELD: readonly Sent[] = ['file', 'copy', 'form']

/** What a store holds of a dropped file, by what its shape is: a sentence says "uploaded" and "kept" only of what was. */
const heldOf = (as: Taken['as']): Sent => (as === 'picture' ? 'copy' : as === 'model' ? 'form' : 'file')

/** What a store holds of one file where that is not the file itself, said of "it" after its shape. */
const HELD_OF_IT: Record<Exclude<Sent, 'file'>, string> = { copy: "the page's copy of it", form: 'a small form of it' }

/** What a store holds of so many of several files, by its kind. */
const HELD_OF: Record<Sent, (count: number) => string> = {
  file: (count) => (count === 1 ? '1 file as it came' : `${count} files as they came`),
  copy: (count) => `the page's copy of ${count === 1 ? '1 picture' : `${count} pictures`}`,
  form: (count) => `a small form of ${count === 1 ? '1 3D model' : `${count} 3D models`}`,
}

/** Several things in a row, as a sentence says them: "a", "a and b", "a, b and c"; with `last`, "a, b or c". */
function inARow(things: readonly string[], last = 'and'): string {
  return things.length <= 1 ? (things[0] ?? '') : `${things.slice(0, -1).join(', ')} ${last} ${things.at(-1)}`
}

/** Where a store holds something of one file, as the end of its sentence: the file as it came, or what the page made of it. */
function keptOf({ as, kept }: Taken): string {
  if (!kept) return ''
  const held = heldOf(as)
  return held === 'file' ? KEPT[kept] : `, and ${HELD_OF_IT[held]} ${kept === 'server' ? 'was' : 'is'} ${WHERE[kept]}`
}

/**
 * Where a store holds something of several files: in one clause where each went as it came (all or so many of
 * them uploaded, else all or so many kept inside the drawing); else in a sentence of its own that counts each
 * kind of thing that the store holds.
 */
function whereOf(taken: readonly Taken[]): string {
  const store = taken.some((one) => one.kept === 'server') ? 'server' : 'drawing'
  const held = taken.filter((one) => one.kept === store)
  if (held.length === 0) return ''
  const kinds = KINDS_HELD.map((kind) => ({ kind, count: held.filter((one) => heldOf(one.as) === kind).length })).filter(({ count }) => count > 0)
  if (kinds.every(({ kind }) => kind === 'file')) return held.length === taken.length ? KEPT[store] : `, ${held.length} of them ${WHERE[store]}`
  const where = WHERE[store]
  return `. ${where.charAt(0).toUpperCase()}${where.slice(1)}: ${inARow(kinds.map(({ kind, count }) => HELD_OF[kind](count)))}`
}

/**
 * The kinds of file a person may expect more of and that are kept as files (a CAD file drawn, a JSON file opened
 * as a diagram): why, and what one of them is called among several files.
 */
const KEPT_AS_A_FILE: ReadonlyArray<{ is(one: Taken): boolean; why: string; one: string }> = [
  { is: (one) => one.cad === true, why: CAD_NOT_DRAWN, one: 'a CAD file' },
  { is: (one) => one.noDiagram === true, why: `${NAME.display} found no diagram to open`, one: 'a JSON file that is no diagram' },
]

/** Why files among the taken are kept as files, and neither drawn nor opened: a sentence for each kind of them, and nothing where there is none. */
function notDrawnWords(taken: readonly Taken[]): string {
  const kinds = KEPT_AS_A_FILE.filter(({ is }) => taken.some(is))
  return kinds.map(({ why, one }) => ` ${why}: ${taken.length === 1 ? 'it' : one} is kept as a file.`).join('')
}

/** What to export in place of the files of other 3D programs among the taken: one sentence for all of them, and nothing where there is none. */
function exportWords(taken: readonly Taken[]): string {
  const forms = taken.flatMap(({ other }) => (other ? [other] : []))
  return forms.length > 0 ? exportInstead(forms) : ''
}

/** What stands in place of what is said about the files past the first few: how many of them there are. */
const moreSaidWords = (more: number): string =>
  ` And ${more.toLocaleString('en-US')} more ${more === 1 ? 'file has' : 'files have'} something said about ${more === 1 ? 'it' : 'them'} that is left out here.`

/**
 * The one sentence of a drop that says what was taken: each file's shape by its name, or how many; what was
 * uploaded or is kept inside the drawing, which of a picture is the page's copy and of a 3D model a small form
 * of it; that a CAD file, and a JSON file that is no diagram, is kept as a file; what to export in place of the
 * files of other 3D programs, once for all of them; and what else is said of
 * a file, which is named before it where several were taken: of the first few of them, and the others are
 * counted. A file's name, and the name that its shape took from it, is said as `saidName` says a name. What one
 * file is (`what`), or what to export in its place, stands before all of it, so that a line that shows only the
 * beginning of a sentence shows that.
 */
export function takenWords(taken: readonly Taken[]): string {
  if (taken.length === 1) {
    const [one] = taken
    const named = saidName(one.shape, '')
    const added = `${saidName(one.file, 'A file')} was added as the ${AS[one.as]}${named && ` ${named}`}${keptOf(one)}.${notDrawnWords(taken)}`
    const what = one.what ?? exportWords(taken)
    return what ? `${what} ${added}` : `${added}${one.said ? ` ${one.said}` : ''}`
  }
  const { named, more } = firstFew(taken.filter((one) => one.said))
  const each = named.map((one) => ` ${saidName(one.file, 'A file')}: ${one.said}`)
  const exported = exportWords(taken)
  return `${taken.length} files were added as shapes${whereOf(taken)}.${notDrawnWords(taken)}${exported && ` ${exported}`}${each.join('')}${more > 0 ? moreSaidWords(more) : ''}`
}
