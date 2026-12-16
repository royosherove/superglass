import { saidAlone } from '../drop/words'
import { FORMAT } from './firstElement'

/**
 * THE FIRST WORDS OF THE BAR of a file that is converted: the file alone, before anything of it is read. This file
 * loads nothing more of the reader, so that a door says them while the reader is still being loaded.
 */
export const convertingBegins = (fileName: string): string => `Converting ${saidAlone(fileName, `a ${FORMAT} file`)}`
