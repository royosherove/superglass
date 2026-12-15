import type * as Path from '../path'

/** How many routes were built: the router measures the line of every route it builds, once. */
export const built = { routes: 0 }

/**
 * The stand-in for `src/geometry/path` in a test that counts built routes: the module itself, with a
 * `measurePath` that counts each line it measures. A test file hands it to `vi.mock` for that module.
 */
export async function pathThatCounts(importOriginal: () => Promise<typeof Path>): Promise<typeof Path> {
  const real = await importOriginal()
  const measurePath: typeof real.measurePath = (...line) => {
    built.routes++
    return real.measurePath(...line)
  }
  return { ...real, measurePath }
}
