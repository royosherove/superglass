/**
 * The licence texts that the build of the viewer reads from the disk. The folder of a package holds the files
 * of a stranger: a text is read only from a plain file of that folder whose name is a usual name of a licence
 * file, never by a path that the package names and never through a link, and only up to a bound. The texts
 * that the sources keep are read by the same rules, each from a plain file of their one folder.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { KEPT_TEXTS, type KeptText, keptName, keptOf } from './keptLicenceText.ts'
import type { Inside, KeptLine } from './packagesInside.ts'
import { bulletOf, bulletsInTheRepository, IN_THE_REPOSITORY, lineOfAChoice, NOTICES_PAGE } from './pageOfNotices.ts'
import { firstParagraph, isTheBullet, noticesText, type OfOthers, othersInside, type PackageTold, type TextFrom, type TextLaid } from './viewerNotices.ts'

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

/**
 * The licence texts that a folder keeps, in the order of the names of their files; none where the folder does
 * not stand. Every entry of the folder is one: it throws at an entry that is no plain file, and at a name that
 * stands for no package and version.
 */
export function keptTextsIn(folder: string): KeptText[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((entry) => {
      const said = `${KEPT_TEXTS}/${entry.name}`
      if (!entry.isFile()) throw new Error(`${said} is not a plain file: it is not read.`)
      const of = keptOf(entry.name)
      if (!of) throw new Error(`${said} does not bear the name of a kept licence text: the text of a package at a version is kept as ${keptName('@scope/name', '1.2.3')}.`)
      return { file: entry.name, ...of, text: textOf(join(folder, entry.name), said) }
    })
}

/** What the notices file says of the app itself, the top of the repository that it is built from, and the folder of the licence texts that the sources keep. */
export interface BuiltFrom {
  top: string
  name: string
  version: string
  kept: string
}

/** A package inside, with its folder, its version and the licence that it declares. */
export type PackageFound = Omit<PackageTold, 'texts' | 'taken'> & { folder: string }

/**
 * The text of the notices file for what the modules show inside: the licence file of the app, the licence
 * files of each package from its own folder, the kept text of a package that brings none, and the texts of
 * the things of others in the repository that the files show inside. A thing whose text is that of a package
 * inside stands under that package, and one whose notice is its bullet of the page of notices gets that
 * bullet as the page has it. A package gets the line that the page says of it on a choice of licences. The
 * page is read from the top of the repository, by the rules of a licence text.
 */
export function noticesOfTheViewer({ top, name, version, kept }: BuiltFrom, packages: readonly PackageFound[], files: Inside['files'], list: readonly KeptLine[]): string {
  const inTheTop = (file: string): string => join(top, ...file.split('/'))
  const page = textOf(inTheTop(NOTICES_PAGE), NOTICES_PAGE)
  const bullets = bulletsInTheRepository(page)
  const bulletOn = ({ what, inside }: OfOthers): string => {
    const bullet = bulletOf(bullets, inside)
    if (!bullet) throw new Error(`Under "${IN_THE_REPOSITORY}", ${NOTICES_PAGE} has not one bullet that names ${inside.join(', ')} and no other place: the notices file takes its paragraph on ${what} from that bullet.`)
    return bullet.line
  }
  const read = (from: TextFrom): TextLaid[] =>
    isTheBullet(from)
      ? []
      : 'installed' in from
        ? licenceFilesOf(inTheTop(`node_modules/${from.installed}`), from.installed).map(({ said, text }) => ({ said: `${said} in the package ${from.installed}`, text }))
        : [{ said: from.firstParagraph ? `The first paragraph of ${from.file}` : from.file, text: from.firstParagraph ? firstParagraph(textOf(inTheTop(from.file), from.file)) : textOf(inTheTop(from.file), from.file) }]
  const inside = othersInside(files)
  return noticesText({
    name,
    version,
    licence: textOf(inTheTop('LICENSE'), 'LICENSE'),
    packages: packages.map(({ folder, ...told }) => ({ ...told, texts: licenceFilesOf(folder, told.name), taken: lineOfAChoice(page, told.name) })),
    list,
    kept: keptTextsIn(kept),
    others: inside
      .filter(({ texts }) => !texts.every(isTheBullet))
      .map(({ what, texts }) => {
        const withPackage = texts.flatMap((from) => ('installed' in from && packages.some((one) => one.name === from.installed) ? [from.installed] : []))[0]
        return withPackage === undefined ? { what, texts: texts.flatMap(read) } : { what, texts: [], withPackage }
      }),
    named: inside.filter(({ texts }) => texts.some(isTheBullet)).map(bulletOn),
  })
}
