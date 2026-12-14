import { FACTORY_FOLDER_LIMITS } from './limits'
import { ledByADot, placeOf } from './tree'

// oxlint-disable-next-line no-control-regex -- control characters are exactly what a kept path must not hold
const NEVER_IN_A_PATH = /[\\:\u0000-\u001f\u007f-\u009f]/

/**
 * Whether a file of a factory folder may be kept under this path, and handed out under it again: it is
 * factory.yaml or a path that the Open Factory Spec names, with "/" between its parts, no longer than a path of
 * a folder may be; no part is ".", ".." or led by a dot; and it holds no backslash, no colon and no control
 * character. So a kept path names a file inside the folder on every system, whoever wrote the path. THE ONE RULE
 * for what a drawing keeps and for whatever writes the files of a drawing again.
 */
export function isKeptPath(path: string, most: number = FACTORY_FOLDER_LIMITS.path): boolean {
  return path.length <= most && !NEVER_IN_A_PATH.test(path) && !path.split('/').some(ledByADot) && placeOf(path) !== null
}

/** Whether a kept file may carry the mark of a program: a file of a skill alone, the factory's or a worker's. */
export const mayBeProgram = (path: string): boolean => placeOf(path)?.kind === 'skill'
