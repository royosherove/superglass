import { IMPORT_LIMITS } from '../limits'
import { soFar, stepOf } from '../progress'
import type { teller } from '../progress'
import type { Refused } from '../result'
import { drawnOf } from './drawn'
import type { Walked } from './drawn'
import { D2_LIMITS } from './limits'
import { Stop } from './scan'
import { Walk } from './walk'

const UTF8 = new TextDecoder('utf-8', { fatal: true })

/** The text of a file's bytes; or why they are not read: more than a file may have, or no UTF-8. */
function textOf(bytes: Uint8Array): { text: string } | { refused: Refused } {
  if (bytes.length > D2_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  try {
    return { text: UTF8.decode(bytes) }
  } catch {
    return { refused: { kind: 'notText' } }
  }
}

/**
 * What the root board of a D2 file draws, before it is laid out. The text is walked once, a part at a time where
 * `tell` says how far the reading is; it is waited for, so that a page can draw in between.
 */
export async function drawnFrom(bytes: Uint8Array, tell?: ReturnType<typeof teller>): Promise<Walked> {
  const read = textOf(bytes)
  if ('refused' in read) return read
  const { text } = read
  const walk = new Walk(text)
  const step = tell ? stepOf(text.length) : text.length
  const counts = () => soFar(walk.things.length - 1, walk.lines.length, IMPORT_LIMITS.laidOfEach)
  try {
    if (tell) await tell(0, counts())
    while (walk.at < text.length) {
      walk.to(walk.at + step)
      if (tell && walk.at < text.length) await tell(Math.floor((walk.at / text.length) * bytes.length), counts())
    }
    walk.ended()
    return drawnOf(walk)
  } catch (stop) {
    if (stop instanceof Stop) return { refused: stop.refused }
    throw stop
  }
}
