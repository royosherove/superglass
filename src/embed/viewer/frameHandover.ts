import { PORT_WORD, TOKEN_META, tokenSaid } from '../loader/loaderStates.ts'
import type { FrameNote, FrameWord } from '../loader/loaderStates.ts'

/** What the handover reads of the window of a frame. */
type FrameWindow = Pick<Window, 'document' | 'parent' | 'addEventListener'>

/**
 * The handover on the side of the frame. The frame takes one port from the page that holds it, says over it
 * the token that its own page was laid with, then that it is here, and takes the next text that comes as the
 * text of its block, once. `shows` is handed that text and the way to say a word of the frame. A page that
 * holds no token was laid by no loader: its frame takes no port, says nothing and is handed nothing.
 */
export function takeTheBlock(frame: FrameWindow, shows: (text: string, say: (word: FrameWord | FrameNote) => void) => void): void {
  const token = frame.document.querySelector(`meta[name="${TOKEN_META}"]`)?.getAttribute('content')
  if (!token) return
  let port: MessagePort | undefined
  frame.addEventListener('message', (event) => {
    if (port || event.source !== frame.parent || event.data !== PORT_WORD || !event.ports[0]) return
    port = event.ports[0]
    const say = (word: FrameWord | FrameNote): void => port?.postMessage(word)
    let handed = false
    port.onmessage = ({ data }) => {
      if (handed || typeof data !== 'string') return
      handed = true
      shows(data, say)
    }
    port.postMessage(tokenSaid(token))
    say('here')
  })
}
