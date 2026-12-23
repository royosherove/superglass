import { bytesOfTake, takeOfBytes } from './takesKept'
import type { AsideAsked } from './takesKept'

/**
 * The worker that does one piece of work on a take beside the page: it writes a take as the bytes that are kept
 * of it and hands them over without a copy, or reads the bytes of a kept take. Written against the page's
 * types, as the other workers of the app are.
 */
addEventListener('message', ({ data }: MessageEvent<AsideAsked>) => {
  if (data instanceof Uint8Array) return postMessage(takeOfBytes(data))
  const bytes = bytesOfTake(data)
  postMessage(bytes, { transfer: 'why' in bytes ? [] : [bytes.buffer] })
})
