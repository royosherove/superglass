import { TECH } from '../name.mjs'

/**
 * The text of a pack's file as a build carries it. A file of builtin/ is written for a person to read, a
 * property a line and indented, and the app compiles in the text of each (./shipped.ts). Its reader needs none
 * of the line breaks and spaces that stand between the words of the JSON, so a build leaves them out (the plugin
 * `packsWithoutSpaces` of vite.config.ts) and the first download does not pay for them.
 *
 * Nothing else changes: every text, number and name is carried as it is written. A file that is no JSON is
 * carried whole, since taking a space from between two of its words could make it read as another file; its
 * reader then says what is wrong with it.
 */
const BETWEEN_WORDS = [' ', '\t', '\n', '\r']

/** The files of builtin/ that are carried so, by the id that the bundler asks them under: a pack's small file under every name that it is read under, each file of its shapes, its list of resource types and its own words (./resourceTypes.ts and ./ownWords.ts name the files). */
const CARRIED = new RegExp(`/builtin/[^/]+/(?:${TECH.packFile.read.map((name) => name.replace(/\./g, '\\.')).join('|')}|shapes/[^/]+\\.json|resource-types\\.json|own-words\\.json)\\?raw$`)

/** Whether a build carries the file that the bundler asks under this id without its spaces. */
export const isCarriedWithoutSpaces = (id: string): boolean => CARRIED.test(id)

export function withoutSpaces(file: string): string {
  try {
    JSON.parse(file)
  } catch {
    return file
  }
  let carried = ''
  let inText = false
  for (let at = 0; at < file.length; at += 1) {
    const char = file[at]
    if (!inText && BETWEEN_WORDS.includes(char)) continue
    carried += char
    // Inside a text a backslash goes with the character after it, so that an escaped quote does not end the text.
    if (inText && char === '\\') carried += file[(at += 1)]
    else if (char === '"') inText = !inText
  }
  return carried
}
