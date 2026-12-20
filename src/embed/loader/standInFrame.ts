import { readBlock } from '../block/readBlock.ts'
import { PORT_WORD, TOKEN_META, tokenSaid } from './loaderStates.ts'
import type { FrameWord } from './loaderStates.ts'

/**
 * A stand-in for the stage, as the one script of a frame: it takes its port, says the token of its page over
 * it first, reads the text of the block that then comes and answers as the stage will: the first picture, or
 * why there is none. Its picture is one
 * line of text with the diagram's name. The tests of the loader run against it until the stage is laid in.
 */

/** The name that a diagram gives itself, where it gives one as a text. */
const nameOf = (diagram: unknown): string => {
  const name = typeof diagram === 'object' && diagram !== null ? (diagram as { name?: unknown }).name : undefined
  return typeof name === 'string' ? name : 'no name'
}

/** The token that the page of this frame was laid with. */
const tokenHeld = (): string => document.querySelector(`meta[name="${TOKEN_META}"]`)?.getAttribute('content') ?? ''

let port: MessagePort | undefined

addEventListener('message', (event) => {
  if (port || event.source !== parent || event.data !== PORT_WORD || !event.ports[0]) return
  port = event.ports[0]
  const say = (word: FrameWord): void => port?.postMessage(word)
  port.onmessage = ({ data }) => {
    if (typeof data !== 'string') return
    const read = readBlock(data)
    if ('refused' in read) return say(read.refused)
    document.documentElement.style.overflow = 'hidden'
    document.body.textContent = `A stand-in for the stage drew: ${nameOf(read.diagram)}`
    say('first picture')
  }
  port.postMessage(tokenSaid(tokenHeld()))
  say('here')
})
