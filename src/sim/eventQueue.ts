/** One thing due to happen inside the time window the engine is currently processing. */
export interface QueuedEvent<T> {
  /** Seconds from the start of the window. */
  at: number
  /** Insertion order, so events due at the same instant always run in the same order. */
  seq: number
  kind: number
  target: T
}

/**
 * Min-heap of the events due inside one step, ordered by time and then by insertion.
 * Handling events strictly in time order (rather than shape by shape) is what makes a run depend on the seed
 * and not on how the frames happened to slice time.
 */
export class EventQueue<T> {
  private heap: QueuedEvent<T>[] = []
  private counter = 0

  get size(): number {
    return this.heap.length
  }

  clear(): void {
    this.heap.length = 0
    this.counter = 0
  }

  push(at: number, kind: number, target: T): void {
    const heap = this.heap
    const event: QueuedEvent<T> = { at, seq: this.counter++, kind, target }
    let i = heap.length
    heap.push(event)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!before(event, heap[parent])) break
      heap[i] = heap[parent]
      i = parent
    }
    heap[i] = event
  }

  /** Removes and returns the earliest event, or undefined when there is none. */
  pop(): QueuedEvent<T> | undefined {
    const heap = this.heap
    const top = heap[0]
    const last = heap.pop()
    if (heap.length === 0 || last === undefined) return top
    let i = 0
    const half = heap.length >> 1
    while (i < half) {
      let child = 2 * i + 1
      if (child + 1 < heap.length && before(heap[child + 1], heap[child])) child++
      if (!before(heap[child], last)) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = last
    return top
  }
}

function before<T>(a: QueuedEvent<T>, b: QueuedEvent<T>): boolean {
  return a.at < b.at || (a.at === b.at && a.seq < b.seq)
}
