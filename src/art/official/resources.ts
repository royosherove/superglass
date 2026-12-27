import { pictureIdOf } from './loader'

/**
 * AWS's resource icons, as ONE chunk of their own: this module holds the eager glob and is itself only ever
 * imported with `import()` (./loader.ts), so the bundler puts the files into one file that nothing waits for
 * until a resource icon is asked for. Nothing else may import it.
 */
const files = import.meta.glob('../../../builtin/aws/official/resources/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Artwork text by picture id. */
export const RESOURCES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(files).map(([path, svg]) => [pictureIdOf(path), svg]))
