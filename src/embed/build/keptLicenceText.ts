/**
 * The licence texts that the sources keep for a package inside the viewer's file which brings no licence file
 * of its own: one plain text file for one package at one version, the text to the letter and nothing else.
 * The name of the file is made from the name of the package and its version, and read back from it. Both are
 * words of a stranger, so a name is only compared with the names that the folder lists: no path is made of it.
 */

/** The folder of the kept texts, from the top of the repository. */
export const KEPT_TEXTS = 'src/embed/build/licenceTexts'

const ENDING = '.txt'
/** The sign between the name and the version. Neither is written with it, so the name of a file holds it once. */
const BEFORE_THE_VERSION = '='
/** What the slash of a scoped name is written as; the at sign of a name stays. */
const IN_A_NAME: Readonly<Record<string, string>> = { '/': '+', '@': '@' }
const OF_A_NAME: Readonly<Record<string, string>> = { '+': '/' }
const AS_IT_STANDS = /[a-z0-9._-]/

/** A word for the name of a file: small letters, digits, dot, hyphen and underscore stand, a sign of the table as the table says, and every other sign as a percent sign and the four hex digits of its number. */
const written = (word: string, table: Readonly<Record<string, string>>): string =>
  Array.from({ length: word.length }, (_, at) => word[at])
    .map((sign) => (AS_IT_STANDS.test(sign) ? sign : (table[sign] ?? `%${sign.charCodeAt(0).toString(16).padStart(4, '0')}`)))
    .join('')

/** The word that a part of the name of a file was written from. */
const readBack = (part: string, table: Readonly<Record<string, string>>): string => part.replace(/%([0-9a-f]{4})|(.)/gs, (_, number: string | undefined, sign: string) => (number === undefined ? (table[sign] ?? sign) : String.fromCharCode(Number.parseInt(number, 16))))

/** The name of the file that keeps the licence text of a package at a version. No two packages and no two versions share one, also where capitals are not told apart. */
export const keptName = (name: string, version: string): string => `${written(name, IN_A_NAME)}${BEFORE_THE_VERSION}${written(version, {})}${ENDING}`

/** Where the text of a package at a version is kept, from the top of the repository. */
export const pathOfKept = (name: string, version: string): string => `${KEPT_TEXTS}/${keptName(name, version)}`

/** The package and the version that the name of a file stands for; nothing for a name that `keptName` does not write. */
export function keptOf(file: string): { name: string; version: string } | undefined {
  const at = file.indexOf(BEFORE_THE_VERSION)
  if (at < 0 || !file.endsWith(ENDING)) return undefined
  const of = { name: readBack(file.slice(0, at), OF_A_NAME), version: readBack(file.slice(at + 1, -ENDING.length), {}) }
  return keptName(of.name, of.version) === file ? of : undefined
}

/** A kept text as read: the name of its file in the folder, the package and the version that the name stands for, and the text to the letter. */
export interface KeptText {
  file: string
  name: string
  version: string
  text: string
}

/** What the kept texts are held against: a package inside the file at a version, with the licence files that it brings. */
interface Brings {
  name: string
  version: string
  texts: readonly unknown[]
}

/** The kept text of a package at its version, where the sources keep one. */
export const keptTextOf = (kept: readonly KeptText[], { name, version }: { name: string; version: string }): KeptText | undefined => kept.find((one) => one.name === name && one.version === version)

/**
 * Holds every kept text to a package inside the file that brings no licence file, at the version of the text.
 * It throws, with what to do, at a text of a package that is not inside, at one of a package that brings a
 * licence file of its own, and at one of another version than the one inside: a text of one version is never
 * laid in for another. The sentence is the same from the texts in any order.
 */
export function keptTextsHeld(kept: readonly KeptText[], inside: readonly Brings[]): void {
  for (const { file, name, version } of [...kept].sort((a, b) => (a.file < b.file ? -1 : 1))) {
    const said = `${KEPT_TEXTS}/${file}`
    const ofTheName = inside.filter((one) => one.name === name)
    if (ofTheName.length === 0) throw new Error(`${said} keeps a licence text of the package ${name}, which is not inside the file: take the kept text out.`)
    const atTheVersion = ofTheName.filter((one) => one.version === version)
    const withoutAFile = ofTheName.filter(({ texts }) => texts.length === 0)
    if (atTheVersion.some(({ texts }) => texts.length > 0) || withoutAFile.length === 0) throw new Error(`${said} keeps a licence text of the package ${name}, which brings a licence file of its own as installed: take the kept text out.`)
    if (atTheVersion.length > 0) continue
    const versions = [...new Set(withoutAFile.map((one) => one.version))].sort()
    const [theInside, theirPlaces] = [versions.map((one) => `${name} ${one}`), versions.map((one) => pathOfKept(name, one))].map((words) => words.join(' and '))
    throw new Error(`${said} keeps the licence text of ${name} ${version}, and the package inside the file is ${theInside}: read the licence of ${theInside} and lay it in as ${theirPlaces}, then take the text of ${version} out. A text of one version is never laid in for another.`)
  }
}
