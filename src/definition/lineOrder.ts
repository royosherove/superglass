/**
 * The order of the items along the line of a factory. The line begins at each item that no connector of the line
 * enters, in reading order, and goes on where the item's connector leads: of two, to the first in reading order.
 * A connector to an item that is written already is not followed. What no beginning reaches (a line that comes
 * back to its start, an item that a branch left aside) follows from its first item in reading order.
 *
 * `items` are in reading order; `leads` says for an item the items that its connectors lead to.
 */
export function alongTheLine(items: readonly string[], leads: ReadonlyMap<string, readonly string[]>): string[] {
  const place = new Map(items.map((item, at): [string, number] => [item, at]))
  const entered = new Set(items.flatMap((item) => (leads.get(item) ?? []).filter((to) => to !== item)))
  const written = new Set<string>()
  const next = (item: string): string | undefined => {
    const open = (leads.get(item) ?? []).filter((to) => place.has(to) && !written.has(to))
    return open.reduce<string | undefined>((first, to) => (first === undefined || (place.get(to) ?? 0) < (place.get(first) ?? 0) ? to : first), undefined)
  }
  const follow = (from: string): void => {
    for (let item: string | undefined = from; item !== undefined && !written.has(item); item = next(item)) written.add(item)
  }
  for (const start of items) if (!entered.has(start)) follow(start)
  for (const rest of items) follow(rest)
  return [...written]
}
