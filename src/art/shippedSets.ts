import { isExtensionId } from '../extend/id'
import type { ShapeTheme } from './registry'

/**
 * The icon sets the app ships, as their own small files name them.
 *
 * A shipped set is a pack (docs/api.md, "Packs") in `builtin/` at the repository's root: the folder's name is the
 * set's id, its pictures lie in `iconSet/`, and its `superglass-pack.json` gives the set's name (`name`), its sentence
 * in the choosers (`about`), its place among the sets (`brings.iconSet.order`) and, where its lines are drawn by
 * hand, the word for that (`brings.iconSet.lines`). A pack that brings no icon set is no row here.
 *
 * This file reads the small files alone and, of the code, the rule of an id from outside the build and no more, so
 * whoever only names the sets (the row of the kind "icons": src/extend/icons/kind.ts) loads no picture with them.
 * The pictures are ./registry.ts's.
 */

/** What a pack's small file says, as far as an icon set reads it. */
export interface PackSays {
  name?: unknown
  about?: unknown
  brings?: { iconSet?: { order?: unknown; lines?: unknown } }
}

/** The id of a shipped pack: the name of the folder that its small file lies in. */
const idOf = (path: string): string => path.split('/').at(-2) ?? ''

/** What a small file writes at `brings.iconSet.lines` where the lines of a drawing in that set are drawn by hand. */
const BY_HAND = 'freehand'

/**
 * The ids of the sets whose small file says that their lines are drawn by hand, of small files by their paths. The
 * word counts to the letter, and only in a set of the build: an id from outside the build is never in.
 */
export function freehandIds(files: Readonly<Record<string, PackSays>>): ReadonlySet<string> {
  return new Set(
    Object.entries(files)
      .filter(([path, says]) => says.brings?.iconSet?.lines === BY_HAND && !isExtensionId(idOf(path)))
      .map(([path]) => idOf(path)),
  )
}

const SMALL_FILES = import.meta.glob('../../builtin/*/superglass-pack.json', { import: 'default', eager: true }) as Record<string, PackSays>

/** The place of a set whose small file gives none: behind every set that gives one. */
const NO_ORDER = 100

/** The shipped sets in the order the choosers list them: by the place each small file gives, then by name. */
export const SHIPPED_SETS: readonly ShapeTheme[] = Object.entries(SMALL_FILES)
  .flatMap(([path, says]) => {
    const set = says.brings?.iconSet
    if (!set) return []
    const id = idOf(path)
    return [
      {
        id,
        name: typeof says.name === 'string' && says.name.trim() ? says.name.trim() : id[0].toUpperCase() + id.slice(1).replace(/-/g, ' '),
        description: typeof says.about === 'string' ? says.about : '',
        order: typeof set.order === 'number' ? set.order : NO_ORDER,
      },
    ]
  })
  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  .map(({ id, name, description }) => ({ id, name, description }))

/**
 * The shipped sets whose lines are drawn by hand. src/freehand/on.ts alone reads this list: everyone else asks there.
 */
export const FREEHAND_SETS: ReadonlySet<string> = freehandIds(SMALL_FILES)
