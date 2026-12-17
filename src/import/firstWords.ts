import { saidAlone } from '../drop/words'
import type { ImportFormat } from './format'

/** A file of a format as a sentence names it where the file's own name shows nothing: "a Mermaid file", "an Excalidraw file". */
export const aFileOf = ({ article, name }: Pick<ImportFormat, 'article' | 'name'>): string => `${article} ${name} file`

/**
 * THE FIRST WORDS OF THE BAR of a file that is converted: the file alone, before anything of it is read. This file
 * loads no reader, so that a door says them while the reader is still being loaded.
 */
export const convertingBegins = (format: Pick<ImportFormat, 'article' | 'name'>, fileName: string): string => `Converting ${saidAlone(fileName, aFileOf(format))}`
