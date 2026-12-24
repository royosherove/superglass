/**
 * WHAT THE THREAD THAT READS A MODEL FILE DOES, as one function of a port and a realm: its entry
 * (./modelReaderEntry.ts) hands it the thread's own, a test a pair of its own.
 *
 * It listens only once the roads of the realm are closed, as the worker of the page does; in a realm that will
 * not let one be closed it reads nothing and says so, once. It is handed the bytes of ONE file and nothing beside
 * them: a model whose bytes lie in another file is refused as a file that was dropped alone is.
 */
import type { MessagePort } from 'node:worker_threads'
import { answerTo, handedOver } from '../src/solid/model/jobs'
import type { NotSealed } from '../src/solid/model/jobs'
import { closeTheRoads } from '../src/solid/model/seal'

export function readModelsOn(port: MessagePort, realm: object): void {
  try {
    closeTheRoads(realm)
  } catch {
    port.postMessage('not-sealed' satisfies NotSealed)
    return
  }
  port.on('message', (bytes: Uint8Array<ArrayBuffer>) => {
    // One ask a thread: its number tells nothing apart.
    void answerTo({ n: 0, ask: 'read', file: new Blob([bytes]) }).then((answer) => port.postMessage(answer, handedOver(answer)))
  })
}
