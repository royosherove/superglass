/**
 * The licence texts that the build of the viewer reads from the disk. The folder of a package holds the files
 * of a stranger: a text is read only from a plain file of that folder whose name is a usual name of a licence
 * file, never by a path that the package names and never through a link, and only up to a bound.
 */
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Inside, KeptLine } from './packagesInside.ts'
import { firstParagraph, noticesText, othersInside, type PackageTold, type TextFrom, type TextLaid } from './viewerNotices.ts'

/** The usual names of a licence file, a notice file and a copying file, and the endings that they are seen with. A name counts in small and in capital letters. */
const USUAL_NAMES = ['licence', 'license', 'notice', 'copying']
const USUAL_ENDINGS = ['', '.txt', '.md', '.markdown']
const usual = (name: string): boolean => USUAL_NAMES.some((usualName) => USUAL_ENDINGS.some((ending) => name.toLowerCase() === `${usualName}${ending}`))

/** The most bytes of one licence file. The longest of a package inside the viewer has about 4,500. */
export const MOST_BYTES = 200_000

/** A file as text, to the letter. It throws at a file past the bound and at one that is not UTF-8, which would not come out as the same bytes. */
function textOf(file: string, said: string): string {
  const bytes = lstatSync(file).size
  if (bytes > MOST_BYTES) throw new Error(`${said} is ${bytes} bytes long, over the ${MOST_BYTES} of a licence text.`)
  const read = readFileSync(file)
  const text = read.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(read)) throw new Error(`${said} is not written in UTF-8.`)
  return text
}

/**
 * The licence files of the package in a folder, in the order of their names; none for a package that brings
 * none. It throws at a file of such a name that is a link, wherever the link leads.
 */
export function licenceFilesOf(folder: string, name: string): TextLaid[] {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => usual(entry.name) && !entry.isDirectory())
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((entry) => {
      const said = `${entry.name} of the package ${name}`
      if (!entry.isFile()) throw new Error(`${said} is a link and not a plain file: it is not read.`)
      return { said: `${entry.name}, as installed`, text: textOf(join(folder, entry.name), said) }
    })
}

/** What the notices file says of the app itself, and the top of the repository that it is built from. */
export interface BuiltFrom {
  top: string
  name: string
  version: string
}

/** A package inside, with its folder, its version and the licence that it declares. */
export type PackageFound = Omit<PackageTold, 'texts'> & { folder: string }

/**
 * The text of the notices file for what the modules show inside: the licence file of the app, the licence
 * files of each package from its own folder, and the texts of the things of others in the repository that
 * the files show inside. A thing whose text is that of a package inside stands under that package.
 */
export function noticesOfTheViewer({ top, name, version }: BuiltFrom, packages: readonly PackageFound[], files: Inside['files'], list: readonly KeptLine[]): string {
  const inTheTop = (file: string): string => join(top, ...file.split('/'))
  const read = (from: TextFrom): TextLaid[] =>
    'installed' in from
      ? licenceFilesOf(inTheTop(`node_modules/${from.installed}`), from.installed).map(({ said, text }) => ({ said: `${said} in the package ${from.installed}`, text }))
      : [{ said: from.firstParagraph ? `The first paragraph of ${from.file}` : from.file, text: from.firstParagraph ? firstParagraph(textOf(inTheTop(from.file), from.file)) : textOf(inTheTop(from.file), from.file) }]
  return noticesText({
    name,
    version,
    licence: textOf(inTheTop('LICENSE'), 'LICENSE'),
    packages: packages.map(({ folder, ...told }) => ({ ...told, texts: licenceFilesOf(folder, told.name) })),
    list,
    others: othersInside(files).map(({ what, texts }) => {
      const withPackage = texts.flatMap((from) => ('installed' in from && packages.some((one) => one.name === from.installed) ? [from.installed] : []))[0]
      return withPackage === undefined ? { what, texts: texts.flatMap(read) } : { what, texts: [], withPackage }
    }),
  })
}
