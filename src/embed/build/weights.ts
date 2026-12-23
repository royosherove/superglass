import { insideOf } from './packagesInside.ts'

/**
 * What weighs in the built scripts of the viewer, as the bundler tells it: the lengths of the modules, summed
 * by package and by the first two folders of a file of the repository, or by package and by file. The names
 * are from the top of the repository, so a table is the same wherever it is built.
 */

/** A module of a built script: its name as the bundler has it, and the length of its text in the script. */
export interface ModuleWeight {
  id: string
  length: number
}

/** A part of the viewer, a package or a folder of the repository, with the lengths of its modules together. */
export interface Weight {
  name: string
  length: number
}

/** What the table says before its lines: what a length is, and so what it can be read for. */
export const WEIGHTS_HEAD =
  'What weighs in the viewer, by package and by the first two folders of a file, the heaviest first. A length is of the text of the modules before the bundler makes their names short: read the shares, not bytes of the file.'

/** What stands before the lines of the `most` heaviest files. */
export const filesHead = (most: number): string => `The ${most} heaviest files of the viewer by the same lengths; a package is one line by its name.`

/** How a file of the repository is named in a table: by its part, the first two folders, or by its own path from the top. */
export type FileNamed = 'part' | 'file'

/** A name that the bundler made itself begins with this mark. */
const MADE = '\0'
const MADE_BY_THE_BUNDLER = 'made by the bundler'

/** The first two folders of a file of the repository; a file at the top by its own name. */
function foldersOf(file: string): string {
  const folders = file.split('/').slice(0, -1)
  return folders.length === 0 ? file : folders.slice(0, 2).join('/')
}

/** The part that a module is of. It throws at a module that lies elsewhere: the table could not name it alike on every machine. */
function partOf(id: string, top: string, by: FileNamed): string {
  const { packages, files } = insideOf([id], top)
  if (packages.length > 0) return packages[0].name
  if (files.length > 0) return by === 'file' ? files[0] : foldersOf(files[0])
  if (id.startsWith(MADE)) return MADE_BY_THE_BUNDLER
  throw new Error(`A module inside the viewer is neither of a package nor of the repository: ${id}.`)
}

/**
 * The parts of the viewer with their lengths, the heaviest first, parts of one length by their names. `top` is
 * the top of the repository; `by` says how a file of the repository is named, a package always by its name.
 */
export function weightsOf(modules: readonly ModuleWeight[], top: string, by: FileNamed = 'part'): Weight[] {
  const lengths = new Map<string, number>()
  for (const { id, length } of modules) {
    const name = partOf(id, top, by)
    lengths.set(name, (lengths.get(name) ?? 0) + length)
  }
  return [...lengths].map(([name, length]) => ({ name, length })).sort((a, b) => b.length - a.length || (a.name < b.name ? -1 : 1))
}

const together = (weights: readonly Weight[]): number => weights.reduce((sum, { length }) => sum + length, 0)

/**
 * The `most` heaviest parts, a line each: its length, its share of all the parts and its name. Where more
 * parts stand, a last line says the others together.
 */
export function weightLines(weights: readonly Weight[], most: number): string[] {
  const others = weights.slice(most)
  const shown = [...weights.slice(0, most), ...(others.length > 0 ? [{ name: `the ${others.length} others`, length: together(others) }] : [])]
  const all = together(weights)
  const width = Math.max(...shown.map(({ length }) => String(length).length))
  return shown.map(({ name, length }) => `${String(length).padStart(width)} ${((100 * length) / all).toFixed(1).padStart(5)}% ${name}`)
}
