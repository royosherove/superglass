/**
 * The items of a record behind a counter, for a test that holds what a piece of code costs by a count and not by
 * the clock: `read` is told once for each read of a field of one of the items. The same figure on every machine.
 */
export function countingItems<T extends object>(items: Readonly<Record<string, T>>, read: () => void): Record<string, T> {
  const behind = (item: T): T =>
    new Proxy(item, {
      get(target, key, receiver) {
        read()
        return Reflect.get(target, key, receiver)
      },
    })
  return Object.fromEntries(Object.entries(items).map(([id, item]) => [id, behind(item)]))
}
