/**
 * Tasks that take turns by a key: those of one key run one after the other, in the order in which they came, and
 * those of two keys do not wait for each other. A key is forgotten once its last task has ended.
 */
export class TurnsByKey {
  /** The last task of each key that has not ended. */
  private readonly last = new Map<string, Promise<unknown>>()

  /** Runs `task` once every task that came before it under this key has ended, however it ended, and answers what it answers. */
  take<T>(key: string, task: () => Promise<T>): Promise<T> {
    const next = (this.last.get(key) ?? Promise.resolve()).then(task)
    const ended = next.catch(() => undefined)
    this.last.set(key, ended)
    void ended.then(() => {
      if (this.last.get(key) === ended) this.last.delete(key)
    })
    return next
  }
}
