import { saidAlone } from '../drop/words'
import type { ImportFormat } from './format'

/** A file of a format as a sentence names it where the file's own name shows nothing: "a Mermaid file", "an Excalidraw file". */
export const aFileOf = ({ article, name }: Pick<ImportFormat, 'article' | 'name'>): string => `${article} ${name} file`

/** A file of any format of a list, as a sentence offers them: "a draw.io file", "a draw.io or Mermaid file", "a draw.io, Mermaid or DOT file". */
export function anyFileOf(formats: ReadonlyArray<Pick<ImportFormat, 'article' | 'name'>>): string {
  const names = formats.map(({ name }) => name)
  return aFileOf({ article: formats[0].article, name: names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0] })
}

/**
 * THE FIRST WORDS OF THE BAR of a file that is converted: the file alone, before anything of it is read. This file
 * loads no reader, so that a door says them while the reader is still being loaded.
 */
export const convertingBegins = (format: Pick<ImportFormat, 'article' | 'name'>, fileName: string): string => `Converting ${saidAlone(fileName, aFileOf(format))}`
