import { searchSteps } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument } from '../../model/types'
import { ROUTE_STEPS_BOUND } from './stillBound'

/**
 * About how many search steps the work takes before it hands the thread back: a slice ends with the connector
 * that passes them. A slice of so many steps holds the thread of a page for about 50 ms.
 */
export const SLICE_STEPS = 100_000

/** What ends the routing of a diagram that is past the bound: thrown here and caught here alone. */
const PAST_THE_BOUND = new Error('The routes of the diagram take more search steps than the still stage is given.')

/**
 * Hands the thread back to the page by a task: what waits there (a key, a click, a frame of the screen) comes
 * first. The task is a message over a channel of its own and not a timer: a browser holds the timers of a
 * page that is not in front back, and the work would stand with them.
 */
export const byATask = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

/**
 * Works out the routes of a diagram as the stage will ask for them, in slices, and says whether they took more
 * search steps than `bound`.
 *
 * The frame of a block runs on the thread of the page that holds it, so the work is not done in one piece.
 * The router keeps what it works out about a connector by the connector and its two shapes: each connector is
 * routed in a document of the same shapes that holds it alone, which is where the searches are, and after
 * about `SLICE_STEPS` steps the thread is handed back (`handBack`) before the next. Then the whole document is
 * routed, which lays the connectors beside one another: the longest piece of the work is that, or one
 * connector. A diagram past the bound is given up at the connector that passed it. For a diagram within the
 * bound the routes stand with the document, the ones that routing it in one piece gives: the stage that asks
 * for them takes no step more.
 */
export async function routesPastTheBound(doc: ArchDocument, bound: number = ROUTE_STEPS_BOUND, handBack: () => Promise<void> = byATask): Promise<boolean> {
  const began = searchSteps()
  const past = (): boolean => searchSteps() - began > bound
  let sliceBegan = began
  for (const edge of Object.values(doc.edges)) {
    getRoutes({ ...doc, edges: { [edge.id]: edge } })
    if (past()) return true
    if (searchSteps() - sliceBegan >= SLICE_STEPS) {
      await handBack()
      sliceBegan = searchSteps()
    }
  }
  await handBack()
  try {
    getRoutes(doc, () => {
      if (past()) throw PAST_THE_BOUND
    })
  } catch (stop) {
    if (stop !== PAST_THE_BOUND) throw stop
    return true
  }
  return false
}
