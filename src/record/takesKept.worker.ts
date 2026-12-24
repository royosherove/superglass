import { bytesJudged, bytesOfTake } from './takesKept'
import type { AsideAsked } from './takesKept'

/**
 * The worker that does one piece of work on a take beside the page: it writes a take as the bytes that are kept
 * of it, or judges the bytes of a kept take and hands back those that hold a recording. Bytes are handed over
 * without a copy. Written against the page's types, as the other workers of the app are.
 */
addEventListener('message', ({ data }: MessageEvent<AsideAsked>) => {
  if (data instanceof Uint8Array) {
    const judged = bytesJudged(data)
    return postMessage(judged, { transfer: 'why' in judged ? [] : [judged.bytes.buffer] })
  }
  const bytes = bytesOfTake(data)
  postMessage(bytes, { transfer: 'why' in bytes ? [] : [bytes.buffer] })
})
