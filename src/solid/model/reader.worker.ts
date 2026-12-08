/**
 * The worker that reads model files beside the page. It is a shell around one function, written against the
 * page's types (`addEventListener('message', …)`, `postMessage`), so no tsconfig changes. The page ends it on a
 * clock: nothing here needs to stop itself.
 *
 * It listens only once its roads are closed. In a browser that will not let one be closed it reads nothing and
 * says so, once: that is the browser's doing and not a file's, and the page answers that it has no worker.
 */
import { answerTo, handedOver } from './jobs'
import type { Ask, NotSealed } from './jobs'
import { closeTheRoads } from './seal'

try {
  closeTheRoads(globalThis)
  addEventListener('message', (event: MessageEvent<Ask>) => {
    void answerTo(event.data).then((answer) => postMessage(answer, { transfer: handedOver(answer) }))
  })
} catch {
  postMessage('not-sealed' satisfies NotSealed)
}
