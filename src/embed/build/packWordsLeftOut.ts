import { TECH } from '../../name.mjs'

/**
 * The words of the packs that only the Library, the search and the card of a pack say. A viewer shows none of the
 * three, so its build loads the files of builtin/ without those words: each file is read as the app reads it, with
 * fewer keys, and no file of the repository changes. What a drawing or the card of a shape says stays.
 *
 * Pure: it is handed the text of a file and answers a text. A text that is no JSON object and a file that it does
 * not know pass as they are, and their reader says what is wrong with them, as in the app.
 */

/** How a source asks for a file: for its text (`?raw`), as ../../packs/shipped.ts does, or for the object that it writes, as ../../art/shippedSets.ts does. */
export type AskedAs = 'text' | 'object'

type Written = Record<string, unknown>

/** What the small file of a pack says to a person who looks for a pack. */
const OF_THE_LIBRARY: readonly string[] = ['about', 'use', 'together', 'release']

/** What stands for the sentence of a notice: that a pack has one tells the packs of the makers from the others (../../model/cloudMakers.ts). */
const HAS_A_NOTICE = 'x'

/** The small file of a pack as a text: without the words of the Library, and with a notice of one letter where it has one. */
function smallFileAsText(says: Written): Written {
  const kept = Object.fromEntries(Object.entries(says).filter(([key]) => !OF_THE_LIBRARY.includes(key)))
  if (typeof kept.notice === 'string' && kept.notice.trim() !== '') kept.notice = HAS_A_NOTICE
  return kept
}

/** The small file of a pack as an object: the name and the icon set of a pack that brings one, and nothing of any other. */
function smallFileAsObject({ name, brings }: Written): Written {
  const iconSet = (brings as { iconSet?: unknown } | undefined)?.iconSet
  return iconSet ? { name, brings: { iconSet } } : {}
}

/** The file of a shape: without the everyday words that the search finds it by. */
const shapeFile = ({ words: _words, ...kept }: Written): Written => kept

const inAFolderOfAPack = (rest: string): RegExp => new RegExp(`^builtin/[^/]+/${rest}$`)
const SMALL_FILE = inAFolderOfAPack(`(?:${TECH.packFile.read.map((name) => name.replaceAll('.', '\\.')).join('|')})`)
const SHAPE_FILE = inAFolderOfAPack('shapes/[^/]+\\.json')

/** What is left of a file that is asked for so; nothing for a file that is loaded whole. */
function shorterOf(file: string, askedAs: AskedAs): ((says: Written) => Written) | undefined {
  if (SMALL_FILE.test(file)) return askedAs === 'text' ? smallFileAsText : smallFileAsObject
  return SHAPE_FILE.test(file) ? shapeFile : undefined
}

function objectIn(text: string): Written | undefined {
  try {
    const says: unknown = JSON.parse(text)
    return typeof says === 'object' && says !== null && !Array.isArray(says) ? (says as Written) : undefined
  } catch {
    return undefined
  }
}

/** The text of a file, named from the top of the repository, as the build of the viewer loads it. */
export function packWordsLeftOut(file: string, text: string, askedAs: AskedAs): string {
  const shorter = shorterOf(file, askedAs)
  const says = shorter && objectIn(text)
  return shorter && says ? JSON.stringify(shorter(says)) : text
}
