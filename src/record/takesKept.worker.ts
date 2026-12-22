import { bytesOfTake } from './takesKept'
import type { TakeToWrite } from './takesKept'

/**
 * The worker that writes one take as the bytes that are kept of it, beside the page, and hands them over
 * without a copy. Written against the page's types, as the other workers of the app are.
 */
addEventListener('message', (event: MessageEvent<TakeToWrite>) => {
  const bytes = bytesOfTake(event.data)
  postMessage(bytes, { transfer: 'why' in bytes ? [] : [bytes.buffer] })
})
