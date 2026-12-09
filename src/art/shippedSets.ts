import type { ShapeTheme } from './registry'

/**
 * The icon sets the app ships, as their own small files name them.
 *
 * A shipped set is a pack (docs/api.md, "Packs") in `builtin/` at the repository's root: the folder's name is the
 * set's id, its pictures lie in `iconSet/`, and its `superglass-pack.json` gives the set's name (`name`), its sentence
 * in the choosers (`about`) and its place among the sets (`brings.iconSet.order`). A pack that brings no icon set
 * is no row here.
 *
 * This file reads the small files alone and imports no code, so whoever only names the sets (the row of the kind
 * "icons": src/extend/icons/kind.ts) loads no picture with them. The pictures are ./registry.ts's.
 */

/** What a pack's small file says, as far as an icon set reads it. */
interface PackSays {
  name?: unknown
  about?: unknown
  brings?: { iconSet?: { order?: unknown } }
}

const SMALL_FILES = import.meta.glob('../../builtin/*/superglass-pack.json', { import: 'default', eager: true }) as Record<string, PackSays>

/** The place of a set whose small file gives none: behind every set that gives one. */
const NO_ORDER = 100

/** The shipped sets in the order the choosers list them: by the place each small file gives, then by name. */
export const SHIPPED_SETS: readonly ShapeTheme[] = Object.entries(SMALL_FILES)
  .flatMap(([path, says]) => {
    const set = says.brings?.iconSet
    if (!set) return []
    const id = path.split('/').at(-2) ?? ''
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
