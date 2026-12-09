import { formatCount } from '../../factory/words'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { ICONS, SHAPES } from './packPath'

/**
 * What is said of the files a reader of a pack leaves, where two readers leave the same thing: the server,
 * which reads a folder of a workspace, and the judge of a repository's listing. One sentence a reason, with how
 * many it left and never the name of a stranger's file.
 */

/** "1 link", "2,003 pictures". */
export function counted(count: number, one: string): string {
  return `${formatCount(count)} ${one}${count === 1 ? '' : 's'}`
}

export const was = (count: number): string => (count === 1 ? 'was' : 'were')

const MB = 1024 * 1024

export const LEFT_SAYS = {
  links: (many: number): string => `${counted(many, 'link')} ${was(many)} passed over: a pack brings its own files, and a link points at another place.`,
  manyPictures: (many: number): string => `${counted(many, 'picture')} more ${was(many)} left: ${formatCount(PACK_LIMITS.icons)} is the most a pack brings.`,
  full: (many: number): string => `${counted(many, 'picture')} ${was(many)} left: the pictures of a pack may be ${PACK_LIMITS.packBytes / MB} MB in all.`,
  manyShapes: (many: number): string => `${counted(many, 'shape')} more ${was(many)} left: ${PACK_LIMITS.shapes} is the most a pack brings.`,
  stray: (many: number): string => `${counted(many, 'picture')} in "${SHAPES}" ${was(many)} passed over: ${many === 1 ? 'it goes' : 'they go'} with no shape that was taken.`,
  loose: (many: number, file: string = PACK_FILE): string => `${counted(many, '.svg file')} beside ${file} ${was(many)} passed over: a pack with the small file keeps its pictures in its folder "${ICONS}".`,
} as const
