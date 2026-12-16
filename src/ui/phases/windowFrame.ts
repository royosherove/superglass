import { useEffect, useState } from 'react'
import { stageOnPage } from '../../scene/bridge'
import { freeNow } from '../../scene/stage/freeNow'
import { READ_AS_FIXED } from '../../stageRoom'
import { shrunk } from '../kit'
import type { WindowFrame } from '../kit'

/** How the stage's room reads a thing of the page: the selector of its row, written in src/stageRoom/ranks.ts alone. */
const readBy = (id: 'phases-bar' | 'view-bar'): string => READ_AS_FIXED.flatMap((row) => (row.id === id ? [row.read.selector] : []))[0]

/**
 * The phases' window on the page WHILE IT STANDS AT ITS FIRST PLACE, in the band at the stage's top. Moved, it
 * carries `data-moved` (the kit's `FloatWindow`) and ends no strip of the stage's top: whoever reads the window
 * as that strip (the view's word to the stage's room, the least move of shapes that arrive) reads it by this.
 */
export const AT_FIRST_PLACE = readBy('phases-bar')

/** The air a moved window keeps from the edges of its frame, in px. */
const AIR = 8

/** The camera's row and the zoom's buttons, as the stage's room reads them from the page. */
const VIEW_BARS = readBy('view-bar')

/**
 * WHERE THE PHASES' WINDOW MAY STAND: inside the stage's free part (the stage less the bars along its edges; the
 * whole stage where nothing floats along one), and OVER THE CAMERA'S ROW AND THE ZOOM'S BUTTONS, whichever stands
 * highest (in 3D the camera's row stands on the zoom's buttons, in the corner, inside the free part): the page
 * paints them over the scene's overlay, so they would take the presses meant for the window. Less `AIR` all
 * round. The window's place is counted from the stage's top left corner. Read from the page whenever the window
 * is placed; null where there is no stage to measure.
 */
export function stageFrame(): WindowFrame | null {
  const stage = stageOnPage()
  if (!stage) return null
  const corner = stage.toPage(0, 0)
  const free = freeNow(true) ?? { x: 0, y: 0, width: stage.width, height: stage.height }
  const bars = [...document.querySelectorAll(VIEW_BARS)].map((bar) => bar.getBoundingClientRect()).filter((bar) => bar.height > 0)
  const foot = Math.min(free.y + free.height, ...bars.map((bar) => bar.top - corner.y))
  return { corner, box: shrunk({ ...free, height: foot - free.y }, AIR) }
}

/** How often the frame of a moved window, and of the chip in its corner, is looked at again, in ms (the rig looks at its free part the same way). */
export const LOOKED_EVERY = 400
/** For this many frames at the most a chip seated before its stage looks for it in every frame, two seconds: a page whose stage never comes (a window too small for one) is left to the watch above. */
export const FRAMES_FOR_A_STAGE = 120

/**
 * `stageFrame` for the kit's window, which asks its frame as it is placed: THE SAME FUNCTION UNTIL THE FRAME IS
 * ANOTHER for a reason the window cannot see (the view turns to 3D and the camera's row comes, the panel under
 * the drawing is made taller), then a new one, so that the window is placed again and stays inside. Looked at
 * only while `watched` (a window a person moved: at its first place the sheet lays it).
 */
export function useStageFrame(watched: boolean): () => WindowFrame | null {
  const [frame, setFrame] = useState(() => stageFrame)
  useEffect(() => {
    if (!watched) return
    let was = JSON.stringify(stageFrame())
    const looking = setInterval(() => {
      const now = JSON.stringify(stageFrame())
      if (now === was) return
      was = now
      setFrame(() => () => stageFrame())
    }, LOOKED_EVERY)
    return () => clearInterval(looking)
  }, [watched])
  return frame
}
