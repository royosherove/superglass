/**
 * The file with the licences of what the viewer's file holds. The build writes it beside every copy of the
 * viewer's file, and the comment at the head of that file names it. It says the name and the version, the
 * licence of the app, then each package inside with its licence text as installed, then what else of others
 * lies inside. Every text goes in to the letter, so the file is UTF-8 and not plain ASCII.
 */
import { type KeptLine, lineOf } from './packagesInside.ts'

/** The name of the file, typed once. It ends as plain text, which no browser reads as a page. */
export const NOTICES_FILE = 'viewer.notices.txt'

/** Where a text of others is read: a file of the repository, whole or its first paragraph alone, or the licence files of an installed package. */
export type TextFrom = { file: string; firstParagraph?: true } | { installed: string }

/** A thing of others that lies in the repository itself. */
export interface OfOthers {
  /** What it is, as the notices file names it. */
  what: string
  /** The files of the repository that tell that it is inside: a file, or a folder with its slash. */
  inside: readonly string[]
  /** Where its text is read, in the order in which the texts go. */
  texts: readonly TextFrom[]
}

/**
 * The things of others in the repository that the viewer's file can hold, each with what tells that it is
 * inside and where its text stands. A text is read at the build; none is typed here.
 */
export const OF_OTHERS_IN_THE_REPOSITORY: readonly OfOthers[] = [
  { what: 'AWS Architecture Icons', inside: ['src/art/official/aws/'], texts: [{ file: 'src/art/official/aws/NOTICE.md' }] },
  {
    what: 'The font DejaVu Sans Mono',
    inside: ['src/assets/fonts/dejavu-sans-mono/'],
    texts: [{ file: 'src/assets/fonts/dejavu-sans-mono/SUBSET.txt', firstParagraph: true }, { file: 'src/assets/fonts/dejavu-sans-mono/LICENSE.txt' }],
  },
  {
    what: 'Lucide icon drawings, copied into the sources',
    inside: ['src/glyphs/data.ts', 'src/art/signGlyphs.ts', 'builtin/notation/iconSet/', 'builtin/schematic/iconSet/', 'builtin/slate/iconSet/', 'builtin/tiles/iconSet/'],
    texts: [{ installed: 'lucide-react' }],
  },
]

/** The things of the table that a list of files of the repository shows inside. */
export const othersInside = (files: readonly string[]): OfOthers[] =>
  OF_OTHERS_IN_THE_REPOSITORY.filter(({ inside }) => inside.some((told) => files.some((file) => (told.endsWith('/') ? file.startsWith(told) : file === told))))

/** The first paragraph of a text: what stands before its first empty line. */
export const firstParagraph = (text: string): string => text.trimStart().split(/\r?\n[ \t]*\r?\n/)[0]

/** A text that goes into the notices file, with what it is said to be. */
export interface TextLaid {
  /** What the text is: the name of a licence file, or a file of the repository from its top. */
  said: string
  text: string
}

/** A package inside the viewer's file as the notices file tells it. */
export interface PackageTold {
  name: string
  version: string
  /** The licence that the package declares, in its own words. */
  declares: string
  /** Its licence files as installed; none for a package that brings none. */
  texts: readonly TextLaid[]
}

/** A thing of others in the repository with its texts as read; `withPackage` names the package inside under whose text it stands, and then it brings no text of its own. */
export interface OthersTold {
  what: string
  texts: readonly TextLaid[]
  withPackage?: string
}

/** What the notices file is made of. */
export interface NoticesOf {
  /** The name of the app and its version. */
  name: string
  version: string
  /** The licence file of the app, whole. */
  licence: string
  packages: readonly PackageTold[]
  /** The kept list of the packages inside: its lines say which packages are known to bring no licence file. */
  list: readonly KeptLine[]
  others: readonly OthersTold[]
}

const RULE = '='.repeat(80)
const THIN_RULE = '-'.repeat(80)
const heading = (words: string): string => `${RULE}\n${words}\n${RULE}\n`
const laid = ({ said, text }: TextLaid): string => `${said}:\n${THIN_RULE}\n${text}${text.endsWith('\n') ? '' : '\n'}${THIN_RULE}\n`

/** The sentence of a package that brings no licence file. */
export const BRINGS_NO_FILE = 'The package as installed brings no licence file.'

/**
 * The text of the notices file. It is the same from the packages in any order, and it names no folder. It
 * throws where a package brings no licence file and its line of the kept list does not say so, and where a
 * line says so of a package that brings one: no text is ever written in the place of a missing one.
 */
export function noticesText({ name, version, licence, packages, list, others }: NoticesOf): string {
  // A package stands once for each version and text: told twice alike it stands once, and the order is of what is told, not of the telling.
  const told = new Map(packages.map((one) => [JSON.stringify([one.name, one.version, one.declares, one.texts.map(({ said, text }) => [said, text])]), one]))
  const inOrder = [...told.keys()].sort().map((key) => told.get(key)!)
  const ofAPackage = (one: PackageTold): string => {
    const line = list.find((kept) => kept.name === one.name)
    if (!line) throw new Error(`The kept list has no line for the package ${one.name}.`)
    if (one.texts.length === 0 && !line.noFile) throw new Error(`The package ${one.name} brings no licence file: where that is known and accepted, its line is "${lineOf({ ...line, noFile: true })}".`)
    if (one.texts.length > 0 && line.noFile) throw new Error(`The package ${one.name} brings a licence file (${one.texts.map(({ said }) => said).join(', ')}): its line is "${lineOf({ ...line, noFile: false })}".`)
    const also = others.filter(({ withPackage }) => withPackage === one.name).map(({ what }) => `Also under this text: ${what}.\n`)
    return [`${one.name} ${one.version}\nLicence, as the package declares it: ${one.declares}\n`, ...also, ...(one.texts.length === 0 ? [`${BRINGS_NO_FILE}\n`] : one.texts.map(laid))].join('')
  }
  const ofOthers = ({ what, texts, withPackage }: OthersTold): string => [`${what}\n`, ...(withPackage === undefined ? texts.map(laid) : [`Under the licence of the package ${withPackage}, whose text stands above.\n`])].join('')
  return [
    `${name} ${version}\nThe licences of what the viewer of embedded diagrams holds.\n`,
    `${heading(`${name} ${version}`)}${licence}${licence.endsWith('\n') ? '' : '\n'}`,
    ...(inOrder.length > 0 ? [heading('Packages inside the file'), ...inOrder.map(ofAPackage)] : []),
    ...(others.length > 0 ? [heading(`Of others, in the sources of ${name}`), ...others.map(ofOthers)] : []),
  ].join('\n')
}
