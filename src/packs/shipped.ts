import { OWN_WORDS_FILE } from './ownWords'
import { RESOURCE_TYPES_FILE } from './resourceTypes'
import { ROWS_FILE } from './serviceRows'
import type { PackFound } from './take'

/**
 * The packs that come with the app: the folders of builtin/ at the repository's root, compiled in when the app
 * is built, so that they are there with no server and in a built copy, which has no loose folder. Each is handed
 * on as the texts of its files: its small file, the file of each shape, and the picture that stands beside a
 * shape's file where the pack draws that shape itself (shapes/<id>.svg). Nothing is read here: the loader says
 * what each text is worth. The pictures of an icon set are the artwork registry's to find. A folder may hold its
 * shapes as rows of one table (./serviceRows.ts) in place of a file a shape: the table's text is handed on too,
 * and so are the text of a folder's list of resource types (./resourceTypes.ts) and of its own words
 * (./ownWords.ts).
 */
const manifests = import.meta.glob('../../builtin/*/superglass-pack.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const shapes = import.meta.glob('../../builtin/*/shapes/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const tables = import.meta.glob('../../builtin/*/service-rows.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const typeLists = import.meta.glob('../../builtin/*/resource-types.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const ownWords = import.meta.glob('../../builtin/*/own-words.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const pictures = import.meta.glob('../../builtin/*/shapes/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** The files of one folder that end as said, each by its name without the ending, with its text. */
function filesOf(files: Record<string, string>, folder: string, ending: string): { id: string; text: string }[] {
  return Object.keys(files)
    .filter((file) => file.startsWith(folder))
    .map((file) => ({ id: file.slice(folder.length, -ending.length), text: files[file] }))
}

/** Every pack that comes with the app, as it was found, in the order of the folders' names. */
export function shippedPacks(): PackFound[] {
  return Object.keys(manifests)
    .sort()
    .map((path) => {
      const id = path.split('/')[3]
      const folder = `../../builtin/${id}/shapes/`
      return { id, manifest: manifests[path], shapes: filesOf(shapes, folder, '.json'), pictures: filesOf(pictures, folder, '.svg') }
    })
}

/** The text of the file of that name in a folder of builtin/, among the files that were found; undefined where the folder holds none. */
function fileOf(files: Record<string, string>, folder: string, name: string): string | undefined {
  const path = `../../builtin/${folder}/${name}`
  return Object.hasOwn(files, path) ? files[path] : undefined
}

/** The text of the table of rows that a folder of builtin/ holds; undefined for a folder that holds none. */
export function shippedTable(folder: string): string | undefined {
  return fileOf(tables, folder, ROWS_FILE)
}

/** The text of the list of resource types that a folder of builtin/ holds; undefined for a folder that holds none. */
export function shippedResourceTypes(folder: string): string | undefined {
  return fileOf(typeLists, folder, RESOURCE_TYPES_FILE)
}

/** The text of the own words that a folder of builtin/ holds; undefined for a folder that holds none. */
export function shippedOwnWords(folder: string): string | undefined {
  return fileOf(ownWords, folder, OWN_WORDS_FILE)
}
