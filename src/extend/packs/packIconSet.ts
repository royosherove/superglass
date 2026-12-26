import { laidSentence, walkWordsOfFile, wordsAsPaths } from '../../api/sentArtwork'
import { pictureChecked, readIconSet, ROOT_SAYS_LISTED, SET_RULES } from '../../art/check'
import type { ReadIconSet } from '../../art/check'
import { drawableConcepts, ELSE_FRAME, familyNamed, grammarFamilies } from '../../art/grammar'
import type { IconGrammar } from '../../art/grammar'
import { isOutsideSet, shapeThemes } from '../../art/registry'
import { formatCount } from '../../factory/words'
import { jsonOf } from '../../model/line'
import { canNameShapes } from '../../packs/id'
import { breaksALine, describe, EXTENSION_LIMITS, inMarks, isRecord } from '../format'
import { sheetSaid } from '../icons/work'
import { lettersAlone } from './card'
import { atOnce } from './inSteps'
import type { InSteps } from './inSteps'
import { counted, LEFT_SAYS, SET_LEFT } from './leftSays'
import { PACK_LIMITS } from './manifest'
import type { PackSetFiles } from './manifest'
import { ICON_SET, SET_BYTES_MOST, SET_GRAMMAR } from './packPath'
import type { EntryKind } from './tree'

/**
 * The icon set of a pack: the files of its folder `iconSet/`, read as the content of an icon set.
 *
 * `iconSet/grammar.json` is the set's grammar and each `iconSet/<concept id>.svg` the picture of that concept:
 * what an icon set that is added as an extension says in one file. Both come through the ONE check of an icon
 * set (`readIconSet`, src/art/check.ts), so a set is the same content whichever way it came, and no bound of a
 * set stands here a second time. A sentence of the check that would name what a file of the pack says is said
 * here in the app's own words: the card of a pack says no word of a file.
 *
 * A picture of a pack may hold words. The artwork format keeps no text, so the words of its `<text>` elements
 * are laid out as paths of their letters before the check reads the picture, by the walk that lays the words of
 * a picture that is sent to a drawing (`src/api/sentArtwork.ts`), within its bounds. The check then holds the
 * picture with its paths to every bound of a set. A picture of which one word cannot be kept whole is left, in
 * the fixed sentence of the walk: nothing of an element is repeated. A picture without a `<text>` element goes
 * to the check as it came.
 *
 * Pure: it reads no folder. Whoever read the files, within the bounds of a pack, hands their text.
 */

/** What stands before a pack's folder's name in the id of its icon set, as before the name of every extension's id. */
const FROM_OUTSIDE = 'x-'

/**
 * The id that the icon set of a pack goes by, in a drawing and wherever sets are kept by their ids: `x-` and the
 * pack's folder's name, which is an id that an extension can have too (src/extend/id.ts). Null where the folder's
 * name cannot stand in an id.
 */
export function packSetId(folder: string): string | null {
  return canNameShapes(folder) ? `${FROM_OUTSIDE}${folder}` : null
}

/** The folder's name of the pack whose icon set goes by this id; null for an id that the set of no pack has. */
export function packOfSetId(id: string): string | null {
  const folder = id.startsWith(FROM_OUTSIDE) ? id.slice(FROM_OUTSIDE.length) : ''
  return canNameShapes(folder) ? folder : null
}

/** How many files the folder of a set holds at the most: a picture for each concept that a set can draw, and the grammar. */
export function setFilesMost(): number {
  return drawableConcepts().length + 1
}

/**
 * Whether an icon set that comes with the app, or Classic shapes, goes by this name: a chooser lists a set by
 * its name alone. The names are held by their letters and digits, as the app's own name is (`lettersAlone`).
 */
export function setNameTaken(name: string): boolean {
  const said = lettersAlone(name)
  return shapeThemes().some((theme) => !isOutsideSet(theme.id) && lettersAlone(theme.name) === said)
}

/** How a set keeps a picture: what the one check holds a picture to, in the app's words. */
const SET_KEEPS = `in the artwork format alone, its root saying ${ROOT_SAYS_LISTED} and nothing else, with a body, no transform, sides of ${SET_RULES.minSide} to ${SET_RULES.maxSide} units, and ${SET_RULES.maxElements} elements and ${formatCount(SET_RULES.picture)} characters at the most`

/**
 * A picture that the one check faults by itself. The check's sentences name what the picture says (an element,
 * an attribute); here the picture is said by its file, with how a set keeps one.
 */
const pictureNotKept = (name: string, worded: boolean): string =>
  `${inMarks(`${ICON_SET}/${name}.svg`)} is not written as a set keeps a picture${worded ? ' once its words are paths of the outlines of their letters' : ''}: ${SET_KEEPS}.`

/** A picture with a word that the walk of the words does not keep whole: the picture by its file, and the sentence of the walk. */
const wordsNotKept = (name: string, sentence: string): string => `${inMarks(`${ICON_SET}/${name}.svg`)} is left, because a set keeps a picture only with all its words as paths. ${sentence}`

/** How many `<text>` elements of a set were laid as paths, of how many paths and letters. */
export type WordsLaid = ReturnType<typeof walkWordsOfFile>['laid']

/** The words that were laid of the pictures before and of one more. */
const laidOfBoth = (before: WordsLaid | undefined, more: WordsLaid): WordsLaid =>
  before ? { texts: before.texts + more.texts, paths: before.paths + more.paths, letters: before.letters + more.letters } : more

/** The content of a pack's icon set as the one check reads it, and what became of the words of its pictures, where it holds some. */
export interface ReadPackSet extends ReadIconSet {
  laid?: WordsLaid
}

/** The fields that a grammar has: the names that the app itself writes. */
const GRAMMAR_SAYS: Readonly<Record<keyof IconGrammar, true>> = { paper: true, ink: true, pen: true, dash: true, corner: true, frames: true, sign: true }
const GRAMMAR_FIELDS = Object.keys(GRAMMAR_SAYS)

/**
 * What `grammar.json` says as the one check is asked about it: without the keys that no grammar has, and with
 * no name in "frames" that is no family of concepts. The check names each such key; here they are counted in a
 * sentence of `problems`, and a key that the app knows is named as the check names it.
 */
function grammarKnown(said: unknown, problems: string[]): unknown {
  if (!isRecord(said)) return said
  const fields = Object.entries(said).filter(([key]) => GRAMMAR_FIELDS.includes(key))
  const unknown = Object.keys(said).length - fields.length
  if (unknown > 0) problems.push(`The grammar says ${counted(unknown, 'field')} that a grammar does not have. Its fields: ${GRAMMAR_FIELDS.join(', ')}.`)
  const known = Object.fromEntries(fields)
  if (!isRecord(known.frames)) return known
  const families = Object.entries(known.frames).filter(([key]) => key === ELSE_FRAME || familyNamed(key) !== undefined)
  const strange = Object.keys(known.frames).length - families.length
  if (strange > 0) problems.push(`The grammar's "frames" says ${counted(strange, 'name')} that ${strange === 1 ? 'is' : 'are'} no family of concepts. Families: ${grammarFamilies().join(', ')}; and "${ELSE_FRAME}" for the rest.`)
  return { ...known, frames: Object.fromEntries(families) }
}

/**
 * The content of a pack's icon set as the registry takes it: each picture as the app writes it out, the grammar
 * with every field. `content` is null where the set has a fault, with a sentence for each: a set is whole or left.
 * The check of the whole set is asked once every picture is one that a set keeps, and is handed each picture
 * as it was written out here: a picture is read once. A step is one picture, and then the whole set.
 */
export function* packIconSetInSteps({ grammar, pictures }: PackSetFiles): InSteps<ReadPackSet> {
  const problems: string[] = []
  const names = new Set<string>()
  for (const { name } of pictures) {
    if (names.has(name)) problems.push(`Two files of the set are named ${describe(name)}: a concept has one picture.`)
    names.add(name)
  }
  let said: unknown
  try {
    said = grammar === null ? undefined : jsonOf(grammar)
  } catch {
    problems.push(`"${ICON_SET}/${SET_GRAMMAR}" is not JSON.`)
  }
  const checked = new Map<string, string>()
  let laid: WordsLaid | undefined
  for (const { name, svg } of pictures) {
    const words = walkWordsOfFile(svg)
    const worded = words.laid.texts > 0
    if (words.notes.length > 0) problems.push(wordsNotKept(name, words.notes[0][0]))
    else {
      const picture = pictureChecked(name, worded ? wordsAsPaths(svg).text : svg)
      if (picture.problems.length > 0) problems.push(pictureNotKept(name, worded))
      else if (picture.written !== null) {
        checked.set(svg, picture.written)
        if (worded) laid = laidOfBoth(laid, words.laid)
      }
    }
    yield
  }
  if (problems.length > 0) return { content: null, problems }
  const input = { ...(pictures.length > 0 && { pictures: Object.fromEntries(pictures.map(({ name, svg }) => [name, svg])) }), ...(said !== undefined && { grammar: grammarKnown(said, problems) }) }
  const read = readIconSet(input, { checked })
  if (problems.length > 0) return { content: null, problems: [...problems, ...read.problems] }
  return laid ? { ...read, laid } : read
}

/** The same, in one go. */
export const packIconSet = (files: PackSetFiles): ReadPackSet => atOnce(packIconSetInSteps(files))

/** One name of the folder of a set, with what stands under it, itself: a link is a link. */
export interface SetName {
  name: string
  kind: EntryKind
}

/** A set that is left: why, and the sentences of the check of an icon set where it was the check that left it. */
export interface SetLeft {
  why: string
  faults?: string[]
}

/** What is kept of a set that passed the check: its files as the app writes them out, and what it holds, in a sentence. */
export interface SetChecked {
  files: PackSetFiles
  says: string
  /** What became of the words of its pictures, in a sentence. It stands beside `says`, because `files` holds no word any more: read again, they say `says` alone. Not there where no picture held a word. */
  words?: string
}

/** The bytes that a text of so many characters has at the most, as a file holds it. */
const BYTES_A_CHARACTER = 3
const PICTURE_ENDING = /\.svg$/i

/** The bytes that a file of a set has at the most, by its name in the set's folder. */
export const setFileMost = (file: string): number => (file === SET_GRAMMAR ? SET_BYTES_MOST.grammar : SET_BYTES_MOST.picture)

/**
 * The files of a set by the listing of its folder, or why the set is left: asked before a file is opened, of a
 * folder that stands and of one that an install is about to write alike. A set is whole or left: its folder
 * holds plain files `<concept id>.svg` and the grammar and nothing else, no more of them than a set can have,
 * each within its bound and all of them no heavier than a set that passes can be. A name with a dot first is
 * passed over. `weighs` says the bytes of a plain file, or null where it is none after all: it is asked only
 * once the names are few enough.
 */
export function setListed<N extends SetName>(names: readonly N[], { cut, unlisted }: { cut: boolean; unlisted: boolean }, weighs: (name: N) => number | null): N[] | SetLeft {
  if (unlisted) return { why: LEFT_SAYS.unlisted }
  if (cut) return { why: LEFT_SAYS.cut }
  const listed = names.filter(({ name }) => !name.startsWith('.'))
  const most = setFilesMost()
  if (listed.length > most) return { why: SET_LEFT.many(listed.length, most) }
  const files: N[] = []
  let links = 0
  let others = 0
  let heavy = 0
  let grammarHeavy = 0
  let bytes = 0
  for (const file of listed) {
    const isGrammar = file.name === SET_GRAMMAR
    const name = file.name.replace(PICTURE_ENDING, '')
    const weight = file.kind === 'file' ? weighs(file) : null
    if (file.kind === 'link') links += 1
    else if (weight === null || (!isGrammar && (name === file.name || name.length > PACK_LIMITS.fileName || breaksALine(name)))) others += 1
    else if (weight > setFileMost(file.name)) {
      if (isGrammar) grammarHeavy = weight
      else heavy += 1
    } else {
      bytes += weight
      files.push(file)
    }
  }
  if (links > 0) return { why: SET_LEFT.links(links) }
  if (others > 0) return { why: SET_LEFT.others(others) }
  if (grammarHeavy > 0) return { why: SET_LEFT.grammarHeavy(grammarHeavy) }
  if (heavy > 0) return { why: SET_LEFT.heavy(heavy) }
  if (bytes > BYTES_A_CHARACTER * SET_RULES.set) return { why: SET_LEFT.full(bytes, SET_RULES.set) }
  return files
}

/**
 * The set of the files that a listing found good, each with its text, or null where it could not be read: as
 * the one check of an icon set reads it (`packIconSet`). What is kept is the set as the app writes it out. A set
 * may hold a fault a picture: twelve are said, and how many there were. The steps are those of the check.
 */
export function* setCheckedInSteps(texts: readonly { file: string; text: string | null }[]): InSteps<SetChecked | SetLeft> {
  const files: PackSetFiles = { grammar: null, pictures: [] }
  let unread = 0
  for (const { file, text } of texts) {
    if (text === null) unread += 1
    else if (file === SET_GRAMMAR) files.grammar = text
    else files.pictures.push({ name: file.replace(PICTURE_ENDING, ''), svg: text })
  }
  if (unread > 0) return { why: SET_LEFT.unread(unread) }
  const { content, problems, laid } = yield* packIconSetInSteps(files)
  const said = problems.slice(0, EXTENSION_LIMITS.problems)
  if (content === null) return { why: SET_LEFT.checked(problems.length, said.length), faults: said }
  const written: PackSetFiles = { grammar: content.grammar ? JSON.stringify(content.grammar) : null, pictures: Object.entries(content.pictures).map(([name, svg]) => ({ name, svg })) }
  return { files: written, says: sheetSaid(content), ...(laid && { words: laidSentence(laid.texts, laid.paths, laid.letters) }) }
}

/** The same, in one go: for the reader of a pack that stands. */
export const setChecked = (texts: readonly { file: string; text: string | null }[]): SetChecked | SetLeft => atOnce(setCheckedInSteps(texts))

/** What a row says of a set that was left: the one sentence, then the sentences of its check, a line each. */
export const setLeftSaid = ({ why, faults = [] }: SetLeft): string[] => [SET_LEFT.said(why), ...faults.map(SET_LEFT.fault)]
