import type * as Path from '../path'
import type * as Routing from '../routing'

/**
 * The router with its searches counted, for the rows of what is searched once (`KeptWays` of ../routing.ts). A file
 * of rows lays it over the two modules:
 *
 *   vi.mock('../geometry/path', async (real) => counted(await real()))
 *   vi.mock('../geometry/routing', async (real) => forgetful(await real()))
 *
 * `searches`: how many searches for a way the router made. `forgets`: true while `routeEdge` is handed no way and no
 * route of an asking before, so that each way is searched again.
 */
export const router = { searches: 0, forgets: false }

export const counted = (real: typeof Path): typeof Path => ({
  ...real,
  orthogonalPathWithin: (...asked) => {
    router.searches++
    return real.orthogonalPathWithin(...asked)
  },
})

export const forgetful = (real: typeof Routing): typeof Routing => ({
  ...real,
  routeEdge: (doc, edge, kept, routes) => (router.forgets ? real.routeEdge(doc, edge) : real.routeEdge(doc, edge, kept, routes)),
})

/** What `work` gives, how many searches it made, and with `forgets` each way searched again. */
export function searching<T>(work: () => T, forgets = false): { given: T; searches: number } {
  const before = router.searches
  router.forgets = forgets
  try {
    const given = work()
    return { given, searches: router.searches - before }
  } finally {
    router.forgets = false
  }
}
