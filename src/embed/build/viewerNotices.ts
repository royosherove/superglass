/**
 * The file with the licences of what the viewer's file holds. The build writes it beside every copy of the
 * viewer's file, and the comment at the head of that file names it. It says the name and the version, the
 * licence of the app, then each package inside with its licence text as installed, or as the sources keep it
 * where the package brings none, then what else of others lies inside, and last the names and the pictures
 * of others, which are no licence. Every text goes in to the letter, so the file is UTF-8 and not plain ASCII.
 */
import { KEPT_TEXTS, type KeptText, keptTextOf, keptTextsHeld, pathOfKept } from './keptLicenceText.ts'
import { type KeptLine, lineOf } from './packagesInside.ts'
import { NOTICES_PAGE, offersAChoice, THE_OTHER_PACKAGES } from './pageOfNotices.ts'

/** The name of the file, as the folder of the block types it once. */
export { NOTICES_FILE } from '../block/besideNames.ts'

/**
 * Where a text of others is read: a file of the repository, whole or its first paragraph alone, the licence
 * files of an installed package, or the bullet of the page of notices that names the places of the thing.
 * Such a bullet is no licence: it says whose a name or a logo is.
 */
export type TextFrom = { file: string; firstParagraph?: true } | { installed: string } | { bullet: true }

/** Whether a text is the bullet of the page of notices. */
export const isTheBullet = (from: TextFrom): from is { bullet: true } => 'bullet' in from

/** A thing of others that lies in the repository itself. */
export interface OfOthers {
  /** What it is, as the notices file and the sentences of the build name it. */
  what: string
  /** The files of the repository that tell that it is inside: a file, or a folder with its slash. They are the places that its bullet of the page of notices names, in the order of the bullet. */
  inside: readonly string[]
  /** Where its text is read, in the order in which the texts go. */
  texts: readonly TextFrom[]
}

/**
 * The things of others in the repository that the viewer's file can hold, each with what tells that it is
 * inside and where its text stands. A text is read at the build; none is typed here. The table has one row
 * for each bullet of the page of notices on what lies in the repository, and a row holds the two together.
 */
export const OF_OTHERS_IN_THE_REPOSITORY: readonly OfOthers[] = [
  { what: 'AWS Architecture Icons', inside: ['builtin/aws/official/'], texts: [{ file: 'builtin/aws/official/NOTICE.md' }] },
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
  { what: 'The schemas of the Open Factory Spec', inside: ['src/openFactory/schema/spec-0.1/'], texts: [{ file: 'src/openFactory/schema/spec-0.1/LICENSE' }] },
  { what: 'the names in the Cloudflare pack', inside: ['builtin/cloudflare/'], texts: [{ bullet: true }] },
  { what: 'the names in the Azure pack', inside: ['builtin/azure/'], texts: [{ bullet: true }] },
  { what: 'the names in the Google Cloud pack', inside: ['builtin/gcp/'], texts: [{ bullet: true }] },
  { what: 'the names in the pack of data platforms', inside: ['builtin/data-platforms/'], texts: [{ bullet: true }] },
  { what: 'the names in the pack of business apps', inside: ['builtin/business-apps/'], texts: [{ bullet: true }] },
  { what: 'the playbooks that the incident response examples follow', inside: ['src/samples/response/'], texts: [{ bullet: true }] },
  { what: 'the pictures that recall a logo', inside: ['builtin/tiles/iconSet/'], texts: [{ bullet: true }] },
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
  /** The line of the page of notices that says under which licence the package is taken; it is said of a package that offers a choice of licences. */
  taken?: string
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
  /** The licence texts that the sources keep for packages which bring no licence file. */
  kept: readonly KeptText[]
  others: readonly OthersTold[]
  /** The bullets of the page of notices on names and pictures of others, each as it stands on the page. */
  named: readonly string[]
}

const RULE = '='.repeat(80)
const THIN_RULE = '-'.repeat(80)
const heading = (words: string): string => `${RULE}\n${words}\n${RULE}\n`
const laid = ({ said, text }: TextLaid): string => `${said}:\n${THIN_RULE}\n${text}${text.endsWith('\n') ? '' : '\n'}${THIN_RULE}\n`

/** The sentence of a package that brings no licence file. */
export const BRINGS_NO_FILE = 'The package as installed brings no licence file.'

/**
 * The text of the notices file. It is the same from the packages and from the kept texts in any order, and it
 * names no folder. A package that brings no licence file gets the text that the sources keep for its version,
 * and one sentence where they keep none. It throws where a package brings no licence file and its line of the
 * kept list does not say so, where a line says so of a package that brings one, and where a kept text is not
 * of such a package at its version: no text is ever written in the place of a missing one. A package that
 * offers a choice of licences gets the line of the page of notices on the licence taken, and it throws where
 * the page has none.
 */
export function noticesText({ name, version, licence, packages, list, kept, others, named }: NoticesOf): string {
  // A package stands once for each version and text: told twice alike it stands once, and the order is of what is told, not of the telling.
  const told = new Map(packages.map((one) => [JSON.stringify([one.name, one.version, one.declares, one.taken, one.texts.map(({ said, text }) => [said, text])]), one]))
  const inOrder = [...told.keys()].sort().map((key) => told.get(key)!)
  keptTextsHeld(kept, inOrder)
  const withoutAFile = (one: PackageTold): string[] => {
    const text = keptTextOf(kept, one)
    return text === undefined ? [`${BRINGS_NO_FILE}\n`] : [`${BRINGS_NO_FILE}\nThe text that follows is the licence of that version, as the sources of ${name} keep it.\n`, laid({ said: `${KEPT_TEXTS}/${text.file}`, text: text.text })]
  }
  const ofAPackage = (one: PackageTold): string => {
    const line = list.find((kept) => kept.name === one.name)
    if (!line) throw new Error(`The kept list has no line for the package ${one.name}.`)
    if (one.texts.length === 0 && !line.noFile) throw new Error(`The package ${one.name} brings no licence file: lay the licence text of its version ${one.version} in as ${pathOfKept(one.name, one.version)} first, and only then end its line with the words of "${lineOf({ ...line, noFile: true })}".`)
    if (one.texts.length > 0 && line.noFile) throw new Error(`The package ${one.name} brings a licence file (${one.texts.map(({ said }) => said).join(', ')}): its line is "${lineOf({ ...line, noFile: false })}".`)
    if (offersAChoice(one.declares) && one.taken === undefined) throw new Error(`The package ${one.name} offers a choice of licences (${one.declares}): say first in ${NOTICES_PAGE}, under "${THE_OTHER_PACKAGES}", under which of them ${name} takes it, in a line that begins with a hyphen, a space and the name of the package between backquotes.`)
    const taken = offersAChoice(one.declares) ? [`The licence that ${name} takes it under, in the words of ${NOTICES_PAGE}:\n${one.taken}\n`] : []
    const also = others.filter(({ withPackage }) => withPackage === one.name).map(({ what }) => `Also under this text: ${what}.\n`)
    return [`${one.name} ${one.version}\nLicence, as the package declares it: ${one.declares}\n`, ...taken, ...also, ...(one.texts.length === 0 ? withoutAFile(one) : one.texts.map(laid))].join('')
  }
  const ofOthers = ({ what, texts, withPackage }: OthersTold): string => [`${what}\n`, ...(withPackage === undefined ? texts.map(laid) : [`Under the licence of the package ${withPackage}, whose text stands above.\n`])].join('')
  return [
    `${name} ${version}\nThe licences of what the viewer of embedded diagrams holds.\n`,
    `${heading(`${name} ${version}`)}${licence}${licence.endsWith('\n') ? '' : '\n'}`,
    ...(inOrder.length > 0 ? [heading('Packages inside the file'), ...inOrder.map(ofAPackage)] : []),
    ...(others.length > 0 ? [heading(`Of others, in the sources of ${name}`), ...others.map(ofOthers)] : []),
    ...(named.length > 0 ? [heading(`Names and pictures of others, in the sources of ${name}: not a licence`), ...named.map((bullet) => `${bullet}\n`)] : []),
  ].join('\n')
}
