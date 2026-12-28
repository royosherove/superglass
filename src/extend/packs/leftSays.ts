import type { SaysPastFormat } from '../../art/hidesItself'
import { formatCount } from '../../factory/words'
import { fileEndWritten } from '../../model/fileEnds'
import { NAME } from '../../name.mjs'
import { AN_ICON_SET, EXTENSIONS_WRITTEN, PACK_FILE, PACK_LIMITS } from './manifest'
import { EXTENSIONS, ICON_SET, ICONS, SET_BYTES_MOST, SET_GRAMMAR, SHAPES } from './packPath'
import type { PictureLeft } from './writtenByInstall'

/**
 * What is said of the files a reader of a pack leaves, where two readers leave the same thing: the server,
 * which reads a folder of a workspace, the judge of a pack's entries, and the look at a folder before an
 * install. One sentence a reason, with how many it left and never the name of a stranger's file; a pack's small
 * file and a shape's file are said by the names the app gives them.
 */

/** "1 link", "2,003 pictures". */
export function counted(count: number, one: string): string {
  return `${formatCount(count)} ${one}${count === 1 ? '' : 's'}`
}

export const was = (count: number): string => (count === 1 ? 'was' : 'were')

/** The two ways to add so many files of extensions, or to change what is kept by them, as the end of a sentence: the one wording. */
export const addFromAFile = (count: number, does: 'add' | 'change' = 'add'): string => `${does} ${count === 1 ? 'it' : 'each'} with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>.`

/** What a look at a folder of packs says of the folders whose names no pack can have: how many it passed over. */
export const foldersPassedSaid = (count: number): string => `${formatCount(count)} ${count === 1 ? 'folder was' : 'folders were'} passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.`

const MB = 1024 * 1024

/** What a folder's name is not, where a drawing cannot keep a thing of the pack under it (`canNameShapes`). */
export const NOT_A_NAME_TO_KEEP = 'this folder\'s name is not one of lower-case letters, digits and hyphens, 30 at the most.'
const A_LINK_POINTS_AWAY = 'a pack brings its own files, and a link points at another place.'

/** How many of the pictures that an install leaves are named. */
const NAMED_OF_LEFT = 3

/**
 * The letters that a word in a picture takes, as the layer of the letters holds them (`LETTERS_LIMITS` of
 * src/art/lettersPath.ts). They stand here as numbers because a page reads this file, and that one brings the
 * table of the letters; a row holds the two equal.
 */
export const WORD_BOUNDS = { element: 40, picture: 200 } as const

/** Why an install writes nothing of a picture, as the words after the picture's file: one for each thing that the walk of a picture names (./writtenByInstall.ts). */
const PICTURE_LEFT: Readonly<Record<PictureLeft, string>> = {
  script: 'holds a script',
  style: 'holds a style element',
  foreign: 'holds a foreign object',
  frame: 'holds a frame',
  image: 'holds an image',
  anchor: 'holds a link',
  text: 'holds text outside a title',
  animation: 'holds an animation',
  second: 'holds a second svg element',
  event: 'holds an attribute that begins with "on"',
  reference: 'refers to something outside its own file',
  prefix: 'says xlink:href where its svg element has no xmlns:xlink',
  namespace: 'holds an element or an attribute of a drawing program\'s own',
  unknown: 'holds an element or an attribute that an install does not write',
  value: 'holds a value that is more than numbers, words and colours',
  entity: 'holds a reference between "&" and ";" where an install takes none',
  doctype: 'holds a DOCTYPE',
  instruction: 'holds an instruction other than the XML declaration',
  comment: 'holds a comment that is more than plain words',
  deep: 'refers to its own parts more deeply than an install follows',
  unread: 'cannot be read to its end as plain SVG',
  bare: 'has no xmlns="http://www.w3.org/2000/svg" on its svg element',
  heavy: `is more than ${formatCount(PACK_LIMITS.svgBytes)} bytes as it is written`,
  words: `holds a word that cannot be kept: one line of plain letters, in no group, ${WORD_BOUNDS.element} at most, ${WORD_BOUNDS.picture} a picture`,
}

/** Where a person sees what came of a picture that only a look in the app can judge. */
const SEE_IT = 'Open the pack in My shapes to see it.'

/** How a sentence of a picture that the app redraws ends: what the app does, and where a person sees what came of it. */
const REDRAWN_IF_IT_CAN = `the app redraws such a picture if it can. ${SEE_IT}`

/**
 * What a picture of the artwork format says past the format: `why` it may not show as it is written, and what the
 * app does `then`. The app redraws a picture whose root sets more. One with an svg element inside or a CDATA
 * section it keeps as the format reads it where the picture bears a mark of the format or is the size of a
 * shape, and redraws otherwise: the two readings part on what stands inside, and a section alone may leave nothing.
 */
const SAYS_PAST_FORMAT: Record<SaysPastFormat, { why: string; then: string }> = {
  root: { why: 'its svg element sets more than the artwork format reads', then: REDRAWN_IF_IT_CAN },
  inner: { why: 'it has an svg element inside its own', then: `the app reads such a picture its own way, and what that element holds may be drawn or left out. ${SEE_IT}` },
  cdata: { why: 'it has a CDATA section', then: `the app reads such a picture its own way. What the section holds may be drawn or left out, or no shape may come of it. ${SEE_IT}` },
}

export const LEFT_SAYS = {
  links: (many: number): string => `${counted(many, 'link')} ${was(many)} passed over: ${A_LINK_POINTS_AWAY}`,
  manyPictures: (many: number): string => `${counted(many, 'picture')} more ${was(many)} left: ${formatCount(PACK_LIMITS.icons)} is the most a pack brings.`,
  full: (many: number): string => `${counted(many, 'picture')} ${was(many)} left: the pictures of a pack may be ${PACK_LIMITS.packBytes / MB} MB in all.`,
  /** Of a pack that says that it brings extensions: how many files of its folder of them were counted, and how each is added. None of them is opened. */
  extensionsNotAdded: (count: number): string => `${counted(count, 'extension file')} in its folder "${EXTENSIONS}" ${was(count)} not added: ${addFromAFile(count)}`,
  manyExtensions: (many: number): string => `${counted(many, 'extension file')} more ${was(many)} left: ${PACK_LIMITS.extensionFiles} is the most a pack brings.`,
  heavyExtensions: (many: number): string => `${counted(many, 'extension file')} ${was(many)} left: an extension file of a pack may be ${formatCount(PACK_LIMITS.extensionBytes)} bytes.`,
  /** Of the names of a pack's folder of extensions that were not asked what they are, by their count alone: as many names before them as a pack brings files had no size to say. */
  unaskedExtensions: (many: number): string => `${counted(many, 'name')} in its folder "${EXTENSIONS}" ${was(many)} not looked at: ${PACK_LIMITS.extensionFiles} names before ${many === 1 ? 'it' : 'them'} could not be read as files, and no more are tried.`,
  manyShapes: (many: number): string => `${counted(many, 'shape')} more ${was(many)} left: ${PACK_LIMITS.shapes} is the most a pack brings.`,
  stray: (many: number): string => `${counted(many, 'picture')} in "${SHAPES}" ${was(many)} passed over: ${many === 1 ? 'it goes' : 'they go'} with no shape that was taken.`,
  smallFile: (file: string, link: boolean): string => `${file} is ${link ? 'a link' : 'no file'}: a pack's small file is a plain file of its own.`,
  smallHeavy: (file: string, bytes: number): string => `${file} is ${formatCount(bytes)} bytes; ${formatCount(PACK_LIMITS.manifestBytes)} is the most the small file may be.`,
  unread: (file: string): string => `${file} cannot be read.`,
  unlisted: 'This folder cannot be listed: give yourself the right to read it.',
  /** Of a pack that says it brings a kind and has no folder of that kind: `holds` says what lies in one. */
  noFolder: (kind: string, holds: string): string => `This pack says it brings ${kind} and has no folder "${kind}" of its own: ${holds}.`,
  cut: `This folder holds more than ${formatCount(PACK_LIMITS.names)} files: what is past them was not looked at.`,
  /** `where` is a shape's file, said in quotation marks. */
  shapeLeft: (where: string, fault: string): string => `${where} was left: ${fault}`,
  shapeNote: (where: string, note: string): string => `${where}: ${note}`,
  /** Of a text of a shape's file that is longer than a shape keeps: `key` is the property that says it. */
  textCut: (key: string, had: number, kept: number): string => `"${key}" has ${formatCount(had)} characters and was cut to the first ${formatCount(kept)}.`,
  /** Of a picture of which the app makes no shape, where a look without a browser is sure of it: `where` is its file, said in quotation marks, `why` a sentence of this table. */
  notDrawn: (where: string, why: string): string => `${where} is not drawn: ${why}`,
  /** Of a picture whose words are not kept as paths of their letters, so that it is drawn as it came, without them: `where` as above, `why` the fixed sentence about a word, or `withThosePaths`. */
  wordsNotKept: (where: string, why: string): string => `${where} is drawn without its words: a picture keeps a word only as paths of its letters. ${why}`,
  /** `past` ends a sentence about the picture with its words as paths: which bound it is past. */
  withThosePaths: (past: string): string => `With those paths ${past}.`,
  pastPictureBytes: `it is more than ${formatCount(PACK_LIMITS.svgBytes)} bytes, the most a picture may be`,
  /** `tags` are the elements that a shape is made of. */
  drawsNothing: (tags: readonly string[]): string => `It has no element that draws: no ${tags.slice(0, -1).join(', ')} or ${tags.at(-1)}.`,
  /** `bound` ends a sentence about the file: which bound of a picture's text it is past. */
  pastBound: (bound: string): string => `The app does not read it: ${bound}.`,
  /** Of a picture that the app redraws in a browser, so that only a look in the app shows what comes of it: `where` as above. */
  redrawn: (where: string): string => `${where} is not written in the artwork format: ${REDRAWN_IF_IT_CAN}`,
  /** Of a picture that is written in the artwork format and says something past it, so that it too is one to look at in the app: `where` as above. */
  saysMore: (where: string, what: SaysPastFormat): string => `${where} may not show as it is written, because ${SAYS_PAST_FORMAT[what].why}: ${SAYS_PAST_FORMAT[what].then}`,
  /**
   * Of the pictures that an install does not write (./writtenByInstall.ts): `files` are their files, each said in
   * quotation marks, with why. The first three are named, and what a person can do is said once.
   */
  notWritten: (files: readonly { file: string; why: PictureLeft }[]): string =>
    `${counted(files.length, 'picture')} ${was(files.length)} left: ${files.slice(0, NAMED_OF_LEFT).map(({ file, why }) => `${file} ${PICTURE_LEFT[why]}`).join(', ')}${files.length > NAMED_OF_LEFT ? `, and ${formatCount(files.length - NAMED_OF_LEFT)} more` : ''}. An install writes a picture of the artwork format as the app writes it out, and any other picture only where it is a drawing and nothing more. Save a picture that was left as plain SVG in a drawing program, or copy the folder of the pack into the folder "packs" of the workspace by hand.`,
  /** Of a pack that brings shapes in a folder whose name a drawing cannot keep them under (`canNameShapes`). */
  nameKeepsNoShape: `The shapes of this pack were left: a drawing keeps a shape under its pack's folder's name, and ${NOT_A_NAME_TO_KEEP}`,
  loose: (many: number, file: string = PACK_FILE): string => `${counted(many, '.svg file')} beside ${file} ${was(many)} passed over: a pack with the small file keeps its pictures in its folder "${ICONS}".`,
} as const

/** The file of an extension in a pack, as a sentence names one that is not there: by its id and the ending that is written. */
const AN_EXTENSION_FILE = `<id>${fileEndWritten('extension')}`

/**
 * What a check says of the folder of extensions of a pack that says that it brings them, and of a file of it
 * that is left: each of a file as the end of the sentence that names the file (`LEFT_SAYS.shapeLeft`).
 */
export const MEMBER_LEFT = {
  /** What lies in such a folder, for the sentence of a pack that says it brings extensions and has no such folder. */
  holds: `an extension is a file ${AN_EXTENSION_FILE} in that folder`,
  /** Of a pack whose folder of extensions holds no file that counts. */
  none: `No file in the folder "${EXTENSIONS}" of this pack is an extension file: one is a plain file ${AN_EXTENSION_FILE}.`,
  /** Of the links in that folder, by their count alone: none is followed, and none is named. */
  links: (many: number): string => `${counted(many, 'link')} in its folder "${EXTENSIONS}" ${was(many)} passed over: ${A_LINK_POINTS_AWAY}`,
  /** Of the other names in that folder that are no plain file (a folder, a pipe, a socket), by their count alone: none is opened, and none is named. */
  notPlain: (many: number): string => `${counted(many, 'name')} in its folder "${EXTENSIONS}" that ${many === 1 ? 'is' : 'are'} no plain file ${was(many)} passed over: an extension is a plain file ${AN_EXTENSION_FILE}.`,
  /** Of the plain files in that folder whose name is no name of an extension's file, by their count alone. A name that begins with a dot is not counted. */
  misnamed: (many: number): string => `${counted(many, 'file')} in its folder "${EXTENSIONS}" ${was(many)} passed over: an extension is a plain file ${AN_EXTENSION_FILE}.`,
  /** Of the extension files of a pack whose small file does not say that it brings extensions. */
  notSaid: (many: number): string => `${counted(many, 'extension file')} in its folder "${EXTENSIONS}" ${was(many)} passed over: ${PACK_FILE} does not say that the pack brings ${many === 1 ? 'it' : 'them'}. Put ${EXTENSIONS_WRITTEN} under "brings".`,
  /** Of the extension files that lie beside the pack's small file or among its pictures or shapes, by their count alone; `said` is whether its small file says that the pack brings extensions. */
  misplaced: (many: number, said: boolean): string => `${counted(many, 'extension file')} outside its folder "${EXTENSIONS}" ${was(many)} passed over: put ${many === 1 ? 'it' : 'them'} in that folder${said ? '' : `, and ${EXTENSIONS_WRITTEN} under "brings" in ${PACK_FILE}`}.`,
  /** `id` is the id that the file says: the door checked it. */
  otherId: (id: string): string => `its "id" is "${id}", and an extension file of a pack is named by its id.`,
  secondOfId: (id: string): string => `another extension file of this pack has the id "${id}".`,
  /** Of a file of a kind that a pack brings in a folder of its own. */
  ownFolder: `a pack brings ${AN_ICON_SET} in its folder "${ICON_SET}", not as an extension file.`,
} as const

/**
 * Why the icon set of a pack was left, each as the end of the one sentence that says so (`SET_LEFT.said`). A set
 * is whole or left: one reason leaves all of it, and the pack's shapes and pictures are taken all the same.
 */
export const SET_LEFT = {
  said: (why: string): string => `The icon set of this pack was left: ${why}`,
  /** What lies in the folder of a set, for the sentence of a pack that says it brings one and has no such folder. */
  holds: `an icon set is the files <concept id>.svg and ${SET_GRAMMAR} in that folder`,
  name: `an icon set goes by its pack's folder's name, and ${NOT_A_NAME_TO_KEEP}`,
  nameTaken: `this pack is named as an icon set that comes with ${NAME.display} is. Give the pack another name.`,
  /** Of a set whose id an icon set of the workspace's own extensions has, in whatever state: `id` is that id. */
  shared: (id: string): string => `File, Extensions keeps an icon set under the id "${id}" (added, offered or taken out), and two icon sets cannot share an id. Give this pack's folder another name to use its icon set.`,
  links: (many: number): string => `"${ICON_SET}" holds ${counted(many, 'link')}: ${A_LINK_POINTS_AWAY}`,
  others: (many: number): string => `"${ICON_SET}" holds ${counted(many, 'name')} that ${many === 1 ? 'is' : 'are'} no file of a set: a set is the plain files <concept id>.svg and ${SET_GRAMMAR}, and nothing else.`,
  /** `most` is how many files a set has at the most: a picture a concept, and the grammar. */
  many: (files: number, most: number): string => `"${ICON_SET}" holds ${formatCount(files)} files: a set has a picture for each of the ${formatCount(most - 1)} concepts that it can draw, and a grammar, at the most.`,
  heavy: (many: number): string => `${counted(many, 'picture')} of it ${many === 1 ? 'is' : 'are'} more than ${formatCount(SET_BYTES_MOST.picture)} bytes: that is the most a picture may be.`,
  grammarHeavy: (bytes: number): string => `"${ICON_SET}/${SET_GRAMMAR}" is ${formatCount(bytes)} bytes; ${formatCount(SET_BYTES_MOST.grammar)} is the most it may be.`,
  /** `characters` is how many a set may have in all: the check of an icon set holds that bound. */
  full: (bytes: number, characters: number): string => `its files are ${formatCount(bytes)} bytes in all: no set of ${formatCount(characters)} characters, the most a set may be, is that large.`,
  unread: (many: number): string => `${counted(many, 'file')} of it cannot be read.`,
  /**
   * Of a set that does not pass the check of an icon set: `faults` is how many sentences the check said, `said`
   * how many of them follow, a line each (`SET_LEFT.fault`). A picture of a pack's other folders is redrawn where
   * it is not in the artwork format; one of a set is not.
   */
  checked: (faults: number, said: number): string =>
    `a set is taken whole or not at all, and no picture of it is redrawn: each must be written in the artwork format. The check of an icon set found ${counted(faults, 'fault')}${faults > said ? `; the first ${formatCount(said)} follow` : ''}.`,
  /** One sentence of the check of an icon set, as a line of its own under the sentence that the set was left. */
  fault: (sentence: string): string => `Icon set: ${sentence}`,
} as const

/**
 * The other half of `SET_LEFT.shared`: what an icon set that is sent to be kept as an extension is told where
 * the icon set of a pack of the workspace stands under its id. `pack` is the pack's folder's name.
 */
export const SET_ID_TAKEN = (id: string, pack: string): string => `The pack "${pack}" of this workspace brings an icon set, and it goes by the id "${id}". Choose another id for this icon set.`
