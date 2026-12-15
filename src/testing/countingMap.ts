/**
 * A map behind a counter, for a test that holds what a piece of code costs by a count and not by the clock:
 * `asked` is told 1 for each ask of one entry (is it there, a read of it) and, for a walk of them all, how many
 * entries it walks. The same figure on every machine.
 */
export function countingMap<K, V>(map: ReadonlyMap<K, V>, asked: (entries: number) => void): ReadonlyMap<K, V> {
  const walked = <Walk>(walk: Walk): Walk => {
    asked(map.size)
    return walk
  }
  return {
    get size() {
      return map.size
    },
    get(key) {
      asked(1)
      return map.get(key)
    },
    has(key) {
      asked(1)
      return map.has(key)
    },
    forEach(each, self) {
      walked(map).forEach(each, self)
    },
    entries: () => walked(map.entries()),
    keys: () => walked(map.keys()),
    values: () => walked(map.values()),
    [Symbol.iterator]: () => walked(map[Symbol.iterator]()),
  }
}
