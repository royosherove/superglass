import { isShapeId } from '../../packs/shape'
import { breaksALine } from '../format'
import { PACK_FILES_READ, PACK_LIMITS } from './manifest'

/**
 * A file of a pack, by its path inside the pack's folder: which of the forms below it is, and whether the app
 * may write a file under that name.
 *
 *     superglass-pack.json    the small file
 *     icons/<name>.svg        a picture
 *     shapes/<id>.json        a shape
 *     shapes/<name>.svg       a shape's own picture
 *     iconSet/<name>.svg      a picture of the pack's icon set
 *     iconSet/grammar.json    the grammar of the pack's icon set
 *     <name>.svg              a picture of a folder that has no small file
 *
 * A path is a stranger's text: the name of a file in somebody's repository, or a row of a note that came with a
 * workspace. Whatever is deeper, lies elsewhere or ends otherwise is no file of a pack. A name is held to what
 * the reader of a pack's folder takes (80 characters, no dot in front, no character that is not seen) and to
 * what every disk can hold, so that a pack is the same files on every computer: none of the signs a disk of
 * Windows or a Mac refuses, no dot or blank at its end, and no name of a device of Windows.
 *
 * Pure: nothing is listed, read or written here.
 */

export type PackFileKind = 'manifest' | 'icon' | 'shape' | 'shapePicture' | 'setPicture' | 'setGrammar' | 'loosePicture'

/** Why a path is no file that the app writes into a pack, in the order the rules are asked. */
export type PathLeft = 'elsewhere' | 'deeper' | 'hidden' | 'long' | 'unseen' | 'signs' | 'ending' | 'device' | 'shape-id'

/** The bytes a file of each kind has at the most. */
export const BYTES_MOST: Record<PackFileKind, number> = {
  manifest: PACK_LIMITS.manifestBytes,
  icon: PACK_LIMITS.svgBytes,
  loosePicture: PACK_LIMITS.svgBytes,
  shape: PACK_LIMITS.shapeBytes,
  shapePicture: PACK_LIMITS.svgBytes,
  setPicture: PACK_LIMITS.svgBytes,
  setGrammar: PACK_LIMITS.shapeBytes,
}

export interface PackPath {
  kind: PackFileKind
  /** The file's name without its ending: a picture's name, a shape's id; empty for the small file. */
  name: string
  /** The path the app writes it under: the ending in lower case. */
  as: string
}

/** A kind's own word: its folder in a pack with the small file, and its place in an address of the server. */
export const ICONS = 'icons'
export const SHAPES = 'shapes'
/** The folder of a pack's icon set: a picture `<concept id>.svg` for each concept that the set draws, and its grammar. Which names are concepts is the word of the check of an icon set: a path names a file that can be written. */
export const ICON_SET = 'iconSet'
export const SET_GRAMMAR = 'grammar.json'
/** The folder of a pack that holds the files of its extensions. No path into it is a file that the app writes into a pack. */
export const EXTENSIONS = 'extensions'
/** The bytes a file of an icon set has at the most: a picture as any picture of a pack, the grammar as a shape's file. */
export const SET_BYTES_MOST = { picture: BYTES_MOST.setPicture, grammar: BYTES_MOST.setGrammar } as const
const SVG = '.svg'
const JSON_FILE = '.json'
const DOT = 0x2e
const BLANK = 0x20

/** What a picture is by the folder of the pack that it lies in. */
const PICTURE_IN: Record<string, 'icon' | 'shapePicture' | 'setPicture'> = { [ICONS]: 'icon', [SHAPES]: 'shapePicture', [ICON_SET]: 'setPicture' }

/** The signs that a disk of Windows refuses in a name, or that part a path on some disk. */
export const UNWRITABLE = '<>:"/\\|?*'

/**
 * The names that Windows keeps for its devices, whatever follows their first dot: a file of such a name cannot
 * be made there, or opens the device.
 */
const DEVICES = new Set(['CON', 'PRN', 'AUX', 'NUL', 'CONIN$', 'CONOUT$', ...['COM', 'LPT'].flatMap((port) => [...'0123456789¹²³'].map((digit) => port + digit))])

/** Whether Windows keeps this name for a device, in any capitals and whatever follows its first dot. */
export function isDevice(name: string): boolean {
  const dot = name.indexOf('.')
  return DEVICES.has((dot < 0 ? name : name.slice(0, dot)).trimEnd().toUpperCase())
}

/** Whether a file's name ends as `ending` does, in any capitals. */
function endsIn(file: string, ending: string): boolean {
  return file.length > ending.length && file.slice(-ending.length).toLowerCase() === ending
}

function holdsOneOf(name: string, signs: string): boolean {
  for (let at = 0; at < name.length; at += 1) if (signs.includes(name[at])) return true
  return false
}

/** Why the app writes no file under this name; null where it may. The length is asked before the name is read. */
export function nameLeft(name: string): PathLeft | null {
  if (name.length > PACK_LIMITS.fileName) return 'long'
  if (breaksALine(name)) return 'unseen'
  if (holdsOneOf(name, UNWRITABLE)) return 'signs'
  const last = name.charCodeAt(name.length - 1)
  if (last === DOT || last === BLANK) return 'ending'
  return isDevice(name) ? 'device' : null
}

/** The kind of a file by the folder it lies in and its ending; null where the folder holds no such file. */
function kindOf(folder: string, file: string): { kind: Exclude<PackFileKind, 'manifest'>; ending: string } | null {
  if (folder === SHAPES && endsIn(file, JSON_FILE)) return { kind: 'shape', ending: JSON_FILE }
  if (folder === ICON_SET && file === SET_GRAMMAR) return { kind: 'setGrammar', ending: JSON_FILE }
  if (!endsIn(file, SVG)) return null
  if (folder === '') return { kind: 'loosePicture', ending: SVG }
  return { kind: PICTURE_IN[folder], ending: SVG }
}

/**
 * The file of a pack that a path names, or why it names none that the app writes. A picture without the small
 * file beside it (`loosePicture`) is one only in a folder of icons: that is its caller's to know.
 */
export function readPackPath(path: string): PackPath | { left: PathLeft } {
  if (PACK_FILES_READ.includes(path)) return { kind: 'manifest', name: '', as: path }
  const slash = path.indexOf('/')
  const folder = slash < 0 ? '' : path.slice(0, slash)
  if (folder !== '' && !Object.hasOwn(PICTURE_IN, folder)) return { left: 'elsewhere' }
  const file = path.slice(slash + 1)
  if (file.indexOf('/') >= 0) return { left: 'deeper' }
  if (file.charCodeAt(0) === DOT) return { left: 'hidden' }
  const found = kindOf(folder, file)
  if (!found) return { left: 'elsewhere' }
  const name = file.slice(0, -found.ending.length)
  const left = nameLeft(name) ?? (found.kind === 'shape' && !isShapeId(name) ? 'shape-id' : null)
  return left ? { left } : { kind: found.kind, name, as: `${folder === '' ? '' : `${folder}/`}${name}${found.ending}` }
}

/**
 * What two paths have in common where a disk holds them as one file: the letters without their capitals, and a
 * letter with its marks written one way. Two files of a pack never share it. A disk of Windows holds two names
 * as one where their capitals are the same, so the capitals are asked first: the long s is an s there, and the
 * dotless i an i.
 */
export function onADisk(path: string): string {
  return path.normalize('NFC').toUpperCase().toLowerCase()
}
