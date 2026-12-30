import type * as LayoutOrders from '../layoutOrders'

/**
 * For the rows that hold what a layout does by itself: the tries of other orders (../layoutOrders.ts) are put
 * aside while `aside` is true, and are the real ones while it is not.
 *
 *   vi.mock('./layoutOrders', async (real) => (await import('./testing/ordersAside')).ordersAside(await real()))
 */
export const tries = { aside: false }

export function ordersAside(real: typeof LayoutOrders): typeof LayoutOrders {
  return { ...real, fewestCrossings: (drawing, lay, asked) => (tries.aside ? lay(drawing, real.FOUND_ORDER) : real.fewestCrossings(drawing, lay, asked)) }
}
