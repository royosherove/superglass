import { pictureIdOf } from './loader'

/**
 * The official pictures that are not of the first set, as ONE chunk: this module holds the eager glob and is
 * itself only ever imported with `import()` (./loader.ts), so the bundler puts the 227 files into one file that
 * the first paint does not wait for. Nothing else may import it.
 */
const files = import.meta.glob('../../../builtin/aws/official/rest/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Artwork text by picture id. */
export const REST: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(files).map(([path, svg]) => [pictureIdOf(path), svg]))
