/**
 * FOR TESTS ALONE: reads model files in a realm that has no `Worker` (Node, jsdom). The page's end never calls
 * the reader: it knows a worker and nothing else, so where there is none it answers `no-worker`. This stands a
 * made-up `Worker` in such a realm, which answers with the reader's one function, in that realm. It refuses
 * where a real `Worker` is, so no browser can ever read a stranger's file on the page's own thread through it.
 */
import { answerTo } from '../jobs'
import type { Answer, Ask } from '../jobs'

type Listener = (event: { data: Answer }) => void

class WorkerHere {
  private listeners: Listener[] = []
  private ended = false

  addEventListener(type: string, listener: Listener): void {
    if (type === 'message') this.listeners.push(listener)
  }

  postMessage(ask: Ask): void {
    void answerTo(ask).then((answer) => {
      if (!this.ended) for (const listener of this.listeners) listener({ data: answer })
    })
  }

  terminate(): void {
    this.ended = true
  }
}

/** Model files are read in this realm from here on; what it answers puts the realm back as it was. */
export function readModelsHere(): () => void {
  if (typeof Worker !== 'undefined') throw new Error('This realm has a Worker of its own: a model file is never read beside one.')
  Reflect.set(globalThis, 'Worker', WorkerHere)
  return () => {
    Reflect.deleteProperty(globalThis, 'Worker')
  }
}
