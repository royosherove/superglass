import { SHIPPED_SETS } from '../art/shippedSets'
import { NAME } from '../name.mjs'
import { shippedPacks } from '../packs/shipped'
import { EXTENSION_SUFFIX } from './format'
import { iconsKind } from './icons/kind'
import { PACK_FILE } from './packs/manifest'
import { EXTRA_SHAPES, PACK_WAY } from './ways'

/**
 * The examples of what a person can add, listed from the folders that hold them: the packs to copy under
 * examples/packs, the icon sets of builtin/, and the example files of the kinds. Nobody types a row: a folder
 * that is added tomorrow brings its own.
 *
 * Pure: no React, no DOM, no server. The small files are compiled in; an example file of a kind is read when
 * the list is asked for.
 */

export interface ExampleRow {
  /** The row of the ways that it is an example of: `pack`, or the id of a kind. */
  way: string
  name: string
  /** One sentence of what it shows. */
  shows: string
  /** Its folder or its file, from the folder of the app. */
  files: string
  /** How a person or an agent gets it: a sentence. */
  get: string
  /** What is typed or sent for it, where the sentence leads to one. */
  typed?: string
}

/** A sentence, and what is typed for it where it leads to one. */
export type ExampleLine = Pick<ExampleRow, 'get' | 'typed'>

/** The page of the skill that shows the list. */
export const EXAMPLES_PAGE = 'extend-examples.md'

/** The repository of extra packs as `pack install` takes it: its owner and its name. */
export const EXTRA_SHAPES_TYPED = new URL(EXTRA_SHAPES).pathname.slice(1)

/** The files of data at the top of each folder of examples/packs: the small file of a pack is one. */
const AT_PACKS = import.meta.glob('../../examples/packs/*/*.json', { import: 'default', eager: true }) as Record<string, unknown>
/** The files of data in the folder of examples of each kind. */
const AT_KINDS = import.meta.glob('./*/examples/*.json', { import: 'default' }) as Record<string, () => Promise<unknown>>

/** What a file of data says under a key, where it says a text. */
function said(file: unknown, key: string): string {
  const value = typeof file === 'object' && file !== null ? (file as Record<string, unknown>)[key] : undefined
  return typeof value === 'string' ? value.trim() : ''
}

function packsToCopy(): ExampleRow[] {
  const smallFile = `/${PACK_FILE}`
  return Object.keys(AT_PACKS)
    .filter((path) => path.endsWith(smallFile))
    .sort()
    .map((path) => ({
      way: PACK_WAY.id,
      name: said(AT_PACKS[path], 'name'),
      shows: said(AT_PACKS[path], 'about'),
      files: path.slice('../../'.length, -smallFile.length),
      get: `It comes with ${NAME.display}. Copy the folder, change the copy and check it:`,
      typed: PACK_WAY.check,
    }))
}

function iconSets(): ExampleRow[] {
  return SHIPPED_SETS.map(({ id, name, description }) => ({
    way: iconsKind.id,
    name,
    shows: description,
    files: `builtin/${id}/iconSet`,
    get: `It comes with ${NAME.display}. This operation puts it on a diagram:`,
    typed: JSON.stringify({ op: 'setSettings', shapeTheme: id }),
  }))
}

async function filesOfKinds(): Promise<ExampleRow[]> {
  const rows: ExampleRow[] = []
  for (const path of Object.keys(AT_KINDS).filter((one) => one.endsWith(EXTENSION_SUFFIX)).sort()) {
    const file = await AT_KINDS[path]()
    rows.push({ way: said(file, 'kind'), name: said(file, 'name'), shows: said(file, 'about'), files: `src/extend/${path.slice('./'.length)}`, get: 'In the app: File, Extensions, "Try an example".' })
  }
  return rows
}

/** Every example, one row each: the packs to copy, the icon sets that ship, the example files of the kinds. */
export async function examples(): Promise<readonly ExampleRow[]> {
  return [...packsToCopy(), ...iconSets(), ...(await filesOfKinds())]
}

/** What is not listed one by one, a sentence each: the packs of shapes that ship, and the extra packs. */
export function moreExamples(): readonly ExampleLine[] {
  const packs = shippedPacks().filter((pack) => pack.shapes.length > 0).length
  return [
    { get: `${packs} packs of shapes come with ${NAME.display}: every folder of builtin/ that has shapes/, each with its page, README.md.` },
    { get: `More packs to install, and a template for a pack of your own: ${EXTRA_SHAPES}. To see them listed, the person types:`, typed: `${NAME.command} pack install ${EXTRA_SHAPES_TYPED}` },
  ]
}
