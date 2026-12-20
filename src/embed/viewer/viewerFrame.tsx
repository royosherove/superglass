import { createRoot } from 'react-dom/client'
import { setConsoleFunction } from 'three'
import { homeLoopsOf } from '../../model/homeLoop'
import { parseDocument } from '../../model/validate'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { readBlock } from '../block/readBlock'
import { answerDataAlone } from '../build/dataRequests.ts'
import { GRAPHICS_LOST, STAGE_MOUNTED } from '../loader/loaderStates.ts'
import type { FrameWord } from '../loader/loaderStates.ts'
import { takeTheBlock } from './frameHandover.ts'
import { holdStill } from './holdStill'
import { StageBoundary } from './stageBoundary'
import { overTheBound } from './stillBound'
import { routesPastTheBound } from './stillRoutes'
import { StillStage } from './StillStage'
import type { StillStageTells } from './StillStage'

/**
 * Where the frame of an embedded diagram begins: the one script of the frame's page. The page that holds the
 * frame hands it the text of its block (./frameHandover.ts). The text is read as a block, the diagram passes
 * the validator and the bound of the still stage (./stillBound.ts), and only then is it put on the still
 * stage, once, read only. The frame says over its port
 * that it is here, that its stage is mounted, then that its first picture is drawn or why there is none. A
 * stage that throws while it draws is said the same way, with one sentence in its place. Where the browser
 * takes the graphics of the stage away the frame says that too, and the page that holds it lays the block anew.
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
 * Why a text is not shown, in the reader's word, or nothing where its diagram was put on the stage. The answer
 * comes when the routes of the diagram are worked out, which hands the thread back to the page on the way
 * (./stillRoutes.ts). Nothing that a text holds makes it throw; where the stage throws later, `failed` is called. The stage itself tells
 * when it is mounted and when the browser takes its graphics away.
 */
async function shows(text: string, { failed, ...tells }: StillStageTells & { failed: () => void }): Promise<FrameWord | undefined> {
  try {
    const read = readBlock(text)
    if ('refused' in read) return read.refused
    const { doc } = parseDocument(read.diagram)
    // The six words of a block are a fixed list: a diagram past the bound of the still stage is said with the word of a block that is too long. Of its loops those that are drawn count.
    if (overTheBound(doc, homeLoopsOf(doc).length)) return 'too long'
    holdStill(doc)
    // The routes are worked out here, in slices and under their own bound, of the document as the store holds it: the stage then finds them made.
    if (await routesPastTheBound(useDoc.getState().doc)) return 'too long'
  } catch {
    return 'no diagram'
  }
  createRoot(boxOfTheFrame()).render(
    <StageBoundary failed={failed}>
      <StillStage {...tells} />
    </StageBoundary>,
  )
  return undefined
}

takeTheBlock(window, (text, say) => {
  void shows(text, { failed: () => say('no diagram'), mounted: () => say(STAGE_MOUNTED), graphicsLost: () => say(GRAPHICS_LOST) }).then((refusal) => {
    if (refusal) say(refusal)
    else atFirstPicture(() => say('first picture'))
  })
})
