import type { ID, NodeItem } from '../types'

/**
 * The shapes of a diagram behind a counter, for a test that holds what a pass costs by a count and not by the
 * clock. `asked` is told 1 for each ask of one shape (is it there, a read of it) and, for a walk of them all,
 * how many shapes it walks. The same figure on every machine.
 */
export function countingShapes(nodes: Record<ID, NodeItem>, asked: (shapes: number) => void): Record<ID, NodeItem> {
  return new Proxy(nodes, {
    get(target, key, receiver) {
      if (typeof key === 'string') asked(1)
      return Reflect.get(target, key, receiver)
    },
    has(target, key) {
      asked(1)
      return Reflect.has(target, key)
    },
    getOwnPropertyDescriptor(target, key) {
      asked(1)
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
    ownKeys(target) {
      const keys = Reflect.ownKeys(target)
      asked(keys.length)
      return keys
    },
  })
}
