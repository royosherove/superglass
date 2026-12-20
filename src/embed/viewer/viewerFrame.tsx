import { createRoot } from 'react-dom/client'
import { setConsoleFunction } from 'three'
import { parseDocument } from '../../model/validate'
import { bridge } from '../../scene/bridge'
import { readBlock } from '../block/readBlock'
import { answerDataAlone } from '../build/dataRequests.ts'
import { PORT_WORD } from '../loader/loaderStates.ts'
import type { FrameWord } from '../loader/loaderStates.ts'
import { holdStill } from './holdStill'
import { StageBoundary } from './stageBoundary'
import { overTheBound } from './stillBound'
import { StillStage } from './StillStage'

/**
 * Where the frame of an embedded diagram begins: the one script of the frame's page. It takes its port from
 * the page that holds it, and over the port the text of the block, as a text. The text is read as a block,
 * the diagram passes the validator, and only then is it put on the still stage, once, read only. The frame
 * says over its port that it is here, then that its first picture is drawn or why there is none. A stage
 * that throws while it draws is said the same way, with one sentence in its place.
 */

// The line about THREE.Clock is about the code of react-three-fiber, as the start of the app says (main.tsx).
setConsoleFunction((type, message, ...params) => {
  if (type === 'warn' && message.startsWith('THREE.Clock:')) return
  console[type](message, ...params)
})

// The label fonts stand inside this text: the text library is answered here, and no host is asked.
answerDataAlone()

/** The box of the stage: the whole frame, which has the height its page gave it, and never a scroll of its own. */
function boxOfTheFrame(): HTMLElement {
  for (const el of [document.documentElement, document.body]) Object.assign(el.style, { margin: '0', height: '100%', overflow: 'hidden' })
  const box = document.createElement('div')
  Object.assign(box.style, { position: 'fixed', inset: '0' })
  return document.body.appendChild(box)
}

/** Calls back once the stage has drawn a picture. */
function atFirstPicture(drawn: () => void): void {
  const look = (): void => {
    if ((bridge.store?.getState().gl.info.render.frame ?? 0) > 0) drawn()
    else requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

/**
 * Why a text is not shown, in the reader's word, or nothing where its diagram was put on the stage. Nothing
 * that a text holds makes it throw; where the stage throws later, `failed` is called.
 */
function shows(text: string, failed: () => void): FrameWord | undefined {
  try {
    const read = readBlock(text)
    if ('refused' in read) return read.refused
    const { doc } = parseDocument(read.diagram)
    // The six words of a block are a fixed list: a diagram of too many shapes is said with the word of a block that is too long.
    if (overTheBound(doc)) return 'too long'
    holdStill(doc)
  } catch {
    return 'no diagram'
  }
  createRoot(boxOfTheFrame()).render(
    <StageBoundary failed={failed}>
      <StillStage />
    </StageBoundary>,
  )
  return undefined
}

/**
 * The token of this frame, where its loader laid one into the page beside the script. The frame says it as
 * its first word, and such a loader hands the diagram over only then. Where no token is laid the loader sends
 * the diagram at once: the first text over the port is the diagram either way.
 */
const tokenOfTheFrame = (): string | null => document.querySelector('meta[name="frame-token"]')?.getAttribute('content') ?? null

let port: MessagePort | undefined

addEventListener('message', (event) => {
  if (port || event.source !== parent || event.data !== PORT_WORD || !event.ports[0]) return
  port = event.ports[0]
  const say = (word: FrameWord): void => port?.postMessage(word)
  let handed = false
  port.onmessage = ({ data }) => {
    if (handed || typeof data !== 'string') return
    handed = true
    const refusal = shows(data, () => say('no diagram'))
    if (refusal) say(refusal)
    else atFirstPicture(() => say('first picture'))
  }
  const token = tokenOfTheFrame()
  if (token !== null) port.postMessage(`token:${token}`)
  say('here')
})
