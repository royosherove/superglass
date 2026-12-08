/**
 * The picture files of the icon sets the app ships, as a test reads them from the repository: each set is a pack,
 * `builtin/<set>/iconSet/` at the repository's root.
 *
 * For tests alone: the app's own way to the pictures is `../registry.ts`.
 */
const FILES = import.meta.glob('../../../builtin/*/iconSet/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** The files of one shipped set: concept id to the file's text. Empty for a set that has no folder. */
export function filesOfSet(set: string): Record<string, string> {
  const folder = `../../../builtin/${set}/iconSet/`
  const out: Record<string, string> = {}
  for (const [path, text] of Object.entries(FILES)) {
    if (path.startsWith(folder)) out[path.slice(folder.length, -'.svg'.length)] = text
  }
  return out
}
