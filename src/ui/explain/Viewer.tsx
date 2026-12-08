import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { stageBox } from '../../scene/overlay/stageDom'
import { Button, Dialog } from '../kit'
import { closeLarge, stepLarge, useShownLarge } from './shownLarge'
import type { Shown } from './shownLarge'
import { CLOSE, NEXT_PICTURE, PICTURE, PREVIOUS_PICTURE, whichPicture } from './words'

/** How much of the stage, each way, what is shown large may take. */
const SHARE_OF_STAGE = 0.8

/**
 * THE ONE LARGE VIEWER of the page, over the stage. What an explanation shows small (a picture) is shown here
 * as large as four fifths of the stage and never larger than its own pixels, wherever it was pressed, while
 * building and while presenting alike: a room cannot read a screenshot in a card. One at a time.
 *
 * It is a dialog of the kit, and so a floating layer: the card that says what a shape is goes while it is open,
 * Esc closes it before Esc ends presenting, a press beside it closes it, and the keyboard goes back to where it
 * was. As it opens the keyboard is on "Close", which stands under the picture, always in view. Where the
 * explanation has more pictures than one, the Left and Right arrows go from one to the next, and two buttons
 * beside "Close" say so.
 */
export function ExplainViewer() {
  const shown = useShownLarge((s) => s.shown)
  return shown ? <Large shown={shown} /> : null
}

/** The room what is shown large has, in px: four fifths of the stage as it stands now, each way. */
interface Room {
  width: number
  height: number
}

function roomNow(): Room {
  const { width, height } = stageBox() ?? { width: window.innerWidth, height: window.innerHeight }
  return { width: Math.floor(width * SHARE_OF_STAGE), height: Math.floor(height * SHARE_OF_STAGE) }
}

/** The room as the picture's rule of the viewer's sheet reads it (./explain.css). */
const roomStyle = ({ width, height }: Room): CSSProperties => ({ '--explain-large-w': `${width}px`, '--explain-large-h': `${height}px` }) as CSSProperties
/** The widest the dialog is: the picture's room and the dialog's own padding beside it. A wide picture leaves no empty plate. */
const widest = ({ width }: Room): string => `calc(${width}px + 2 * var(--sp-4))`

/** The arrow keys' steps, by the key: the dialog keeps every key from the app (the clicker's keys while presenting), so they are heard on the page. */
const STEP_OF: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 }

function onArrow(event: KeyboardEvent): void {
  if (!Object.hasOwn(STEP_OF, event.key) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  stepLarge(STEP_OF[event.key])
}

function Large({ shown: { pictures, at } }: { shown: Shown }) {
  const [room, setRoom] = useState(roomNow)
  useEffect(() => {
    const measure = (): void => setRoom(roomNow())
    window.addEventListener('resize', measure)
    document.addEventListener('keydown', onArrow)
    return () => {
      window.removeEventListener('resize', measure)
      document.removeEventListener('keydown', onArrow)
    }
  }, [])
  const picture = pictures[at]
  const several = pictures.length > 1
  const foot = (
    <>
      {several && (
        <Button shortcut="ArrowLeft" disabled={at === 0} onClick={() => stepLarge(-1)}>
          {PREVIOUS_PICTURE}
        </Button>
      )}
      <Button data-autofocus variant="primary" shortcut="Escape" className="explain-viewer__close" onClick={closeLarge}>
        {CLOSE}
      </Button>
      {several && (
        <Button shortcut="ArrowRight" disabled={at === pictures.length - 1} onClick={() => stepLarge(1)}>
          {NEXT_PICTURE}
        </Button>
      )}
    </>
  )
  const title = picture.alt || PICTURE
  return (
    <Dialog open onClose={closeLarge} title={several ? `${title} (${whichPicture(at, pictures.length)})` : title} footer={foot} width={widest(room)} className="explain-viewer">
      <img className="explain-viewer__picture" data-testid="explain-large" src={picture.src} alt={picture.alt} style={roomStyle(room)} />
    </Dialog>
  )
}
