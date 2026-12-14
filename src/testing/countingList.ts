/**
 * A list behind a counter, for a test that holds what a piece of code costs by a count and not by the clock:
 * `read` is told once for each read of an entry of the list. The same figure on every machine.
 */
export function countingList<T>(list: readonly T[], read: () => void): T[] {
  return new Proxy(list as T[], {
    get(target, key, receiver) {
      if (typeof key === 'string' && key !== 'length' && Number.isInteger(Number(key))) read()
      return Reflect.get(target, key, receiver)
    },
  })
}
