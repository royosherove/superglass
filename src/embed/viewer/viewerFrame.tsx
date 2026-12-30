import { createRoot } from 'react-dom/client'
import { setConsoleFunction } from 'three'
import { homeLoopsOf } from '../../model/homeLoop'
import { fontsBrought } from '../../files/fontAsked'
import { DocumentError, parseDocument } from '../../model/validate'
import { bridge } from '../../scene/bridge'
import { handedToTheStage, handToTheStage } from '../../scene/readersStage'
import { keepLayerNames } from '../../scene/stage/sheets/nameTabs'
import { useDoc } from '../../store/docStore'
import { readBlock } from '../block/readBlock'
import { answerDataAlone } from '../build/dataRequests.ts'
import { GRAPHICS_LOST, HAS_PLAY, READER_PLAYED, READER_STOPPED, STAGE_MOUNTED } from '../loader/loaderStates.ts'
import type { Unshown } from '../loader/loaderStates.ts'
import { ShapeCard } from './card/shapeCard'
import { takeTheBlock } from './frameHandover.ts'
import { graphicsCanBeMade } from './graphicsTold'
import { oneFingerScrollsThePage } from './guestManners'
import { holdStill } from './holdStill'
import { fontKept, fontsOfBlock } from './keptFont'
import { InsidePlate } from './insidePlate'
import { showForAPhone, staysWhole, suitTheFrame } from './phoneView'
import { hearPlayTurned, playByItself } from './playOfTheBar'
import { ReaderBar } from './readerBar'
import { SentenceInPlace } from './sentenceInPlace'
import { StageBoundary } from './stageBoundary'
import { overTheBound } from './stillBound'
import { routesPastTheBound } from './stillRoutes'
import { StillStage } from './StillStage'
import type { StillStageTells } from './StillStage'
import { TurnHint } from './turnHint'
import { readerGoesInside } from './wayInside'

/**
 * Where the frame of an embedded diagram begins: the one script of the frame's page. The page that holds the
 * frame hands it the text of its block (./frameHandover.ts). The text is read as a block, the diagram passes
 * the validator and the bound of the still stage (./stillBound.ts), and only then is it put on the still
 * stage, once, read only, in the view that the block asks where it asks one. The frame says over its port
 * that it is here, that its stage is mounted, then that its first picture is drawn or why there is none. A
 * diagram that is not shown has the sentence that says why in its place (../loader/viewerSentences.ts), and
 * so has a stage that throws while it draws. Where the browser takes the graphics of the stage away the frame
 * says that too, and the page that holds it lays the block anew.
 *
 * A diagram that is shown is a guest in the page that holds it (./guestManners.ts): the wheel over it zooms
 * it, as on the canvas of the app, while the page stands still, and one finger scrolls the page. Its reader
 * has a bar over it that turns the view between 2D and 3D, fits the drawing, zooms it and plays it (./readerBar.tsx),
 * and in the 3D view a cube that turns it and a line that says how to turn it (./turnHint.tsx). Where the block
 * asks `play: auto` the data flow starts with the first picture, the bar stays in sight, the line leaves by itself, and the frame
 * says whether there is anything to play.
 * The bar and the manners are kept for as long as the stage stands: a frame that says a sentence has no bar
 * and hears no wheel, so the wheel over it scrolls the page.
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

/** Why a diagram that the validator refuses is not shown: it was made by a newer version, it holds more than a diagram may, or it is no diagram. */
function refusedAs(thrown: unknown): Unshown {
  const kind = thrown instanceof DocumentError ? thrown.kind : undefined
  return kind === 'newer' ? 'newer' : kind === 'too-large' ? 'too long' : 'no diagram'
}

/** Why a stage that has thrown is not shown: the browser makes no graphics for it, or the diagram cannot be drawn. Looked at once. */
let threwBecause: Unshown | undefined
const stageThrew = (): Unshown => (threwBecause ??= graphicsCanBeMade(document) ? 'no diagram' : 'no graphics')

/**
 * Why a text is not shown, by its word, or nothing where its diagram was put on the stage. The answer
 * comes when the routes of the diagram are worked out, which hands the thread back to the page on the way
 * (./stillRoutes.ts). Nothing that a text holds makes it throw; where the stage throws later, `failed` is called. The stage itself tells
 * when it is mounted and when the browser takes its graphics away.
 */
async function shows(text: string, stopped: boolean, { failed, hasPlay, turned, ...tells }: StillStageTells & { failed: (why: Unshown) => void; hasPlay: () => void; turned: (plays: boolean) => void }): Promise<Unshown | undefined> {
  let playsByItself = false
  let forAPhone = false
  try {
    const read = readBlock(text)
    if ('refused' in read) return read.refused
    const parsed = parseDocument(read.diagram)
    // Of the brand the still drawing has the font alone: the rest of it is for what is made later.
    const fonts = fontsOfBlock(read.fonts)
    const font = fontKept(read.diagram, fonts)
    const doc = font ? { ...parsed.doc, settings: { ...parsed.doc.settings, brand: { name: font.name, font } } } : parsed.doc
    fontsBrought(fonts)
    // The six words of a block are a fixed list: a diagram past the bound of the still stage is said with the word of a block that is too long. Of its loops those that are drawn count.
    if (overTheBound(doc, homeLoopsOf(doc).length)) return 'too long'
    playsByItself = read.play === 'auto'
    forAPhone = read.screen === 'phone'
    if (forAPhone) showForAPhone()
    if (read.screen === 'computer') handToTheStage({ close: true })
    if (read.names === 'off') keepLayerNames(false)
    holdStill(doc, read.view)
    readerGoesInside(read.view)
    // The routes are worked out here, in slices and under their own bound, of the document as the store holds it: the stage then finds them made.
    if (await routesPastTheBound(useDoc.getState().doc)) return 'too long'
  } catch (thrown) {
    return refusedAs(thrown)
  }
  createRoot(boxOfTheFrame()).render(
    <StageBoundary why={stageThrew} failed={failed}>
      <StillStage {...tells} />
      <TurnHint leaves={playsByItself} />
      <ReaderBar stays={playsByItself} />
      <ShapeCard />
      <InsidePlate />
    </StageBoundary>,
  )
  oneFingerScrollsThePage(document)
  // Before the page is told of the first picture, which then has the view that suits the frame.
  if (forAPhone) atFirstPicture(() => suitTheFrame(window))
  if (handedToTheStage().close) staysWhole(window)
  if (playsByItself) {
    hearPlayTurned(turned)
    atFirstPicture(() => void (playByItself(stopped) && hasPlay()))
  }
  return undefined
}

takeTheBlock(window, (text, say, stopped) => {
  void shows(text, stopped, { failed: say, hasPlay: () => say(HAS_PLAY), turned: (plays) => say(plays ? READER_PLAYED : READER_STOPPED), mounted: () => say(STAGE_MOUNTED), graphicsLost: () => say(GRAPHICS_LOST) }).then((why) => {
    if (!why) return atFirstPicture(() => say('first picture'))
    createRoot(boxOfTheFrame()).render(<SentenceInPlace why={why} />)
    say(why)
  })
})
