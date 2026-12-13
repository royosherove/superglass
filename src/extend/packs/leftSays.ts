import { formatCount } from '../../factory/words'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { ICONS, SHAPES } from './packPath'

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

/** What a look at a folder of packs says of the folders whose names no pack can have: how many it passed over. */
export const foldersPassedSaid = (count: number): string => `${formatCount(count)} ${count === 1 ? 'folder was' : 'folders were'} passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.`

const MB = 1024 * 1024

export const LEFT_SAYS = {
  links: (many: number): string => `${counted(many, 'link')} ${was(many)} passed over: a pack brings its own files, and a link points at another place.`,
  manyPictures: (many: number): string => `${counted(many, 'picture')} more ${was(many)} left: ${formatCount(PACK_LIMITS.icons)} is the most a pack brings.`,
  full: (many: number): string => `${counted(many, 'picture')} ${was(many)} left: the pictures of a pack may be ${PACK_LIMITS.packBytes / MB} MB in all.`,
  manyShapes: (many: number): string => `${counted(many, 'shape')} more ${was(many)} left: ${PACK_LIMITS.shapes} is the most a pack brings.`,
  stray: (many: number): string => `${counted(many, 'picture')} in "${SHAPES}" ${was(many)} passed over: ${many === 1 ? 'it goes' : 'they go'} with no shape that was taken.`,
  smallFile: (file: string, link: boolean): string => `${file} is ${link ? 'a link' : 'no file'}: a pack's small file is a plain file of its own.`,
  smallHeavy: (file: string, bytes: number): string => `${file} is ${formatCount(bytes)} bytes; ${formatCount(PACK_LIMITS.manifestBytes)} is the most the small file may be.`,
  unread: (file: string): string => `${file} cannot be read.`,
  unlisted: 'This folder cannot be listed: give yourself the right to read it.',
  cut: `This folder holds more than ${formatCount(PACK_LIMITS.names)} files: what is past them was not looked at.`,
  /** `where` is a shape's file, said in quotation marks. */
  shapeLeft: (where: string, fault: string): string => `${where} was left: ${fault}`,
  shapeNote: (where: string, note: string): string => `${where}: ${note}`,
  /** Of a pack that brings shapes in a folder whose name a drawing cannot keep them under (`canNameShapes`). */
  nameKeepsNoShape:
    'The shapes of this pack were left: a drawing keeps a shape under its pack\'s folder\'s name, and this folder\'s name is not one of lower-case letters, digits and hyphens, 30 at the most.',
  loose: (many: number, file: string = PACK_FILE): string => `${counted(many, '.svg file')} beside ${file} ${was(many)} passed over: a pack with the small file keeps its pictures in its folder "${ICONS}".`,
} as const
