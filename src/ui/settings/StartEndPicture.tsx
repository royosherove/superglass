import { useEffect, useRef } from 'react'
import { BACKGROUNDS } from '../../model/defaults'
import { paintFlagInto } from '../../scene/startEnd/startEndPaint'
import type { FlagChoice } from '../../startEnd/flag/choice'
import { flagBox } from '../../startEnd/flag/forms'
import type { FlagKind } from '../../startEnd/flag/forms'
import { STILL_FRAME } from '../../startEnd/flag/wave'

/** The picture is painted this many pixels a pixel of the stage: clear on a screen a room looks at. */
const SCALE = 2
/** What the picture stands on: the canvas colour a new drawing has. */
const CANVAS = BACKGROUNDS[0].color

/**
 * A flag as the stage draws it with the choices (its picture, its colour, the most it may be), standing still,
 * beside the row that chooses its picture: the dialog covers the middle of the stage, so the row shows what was
 * picked. Painted by the stage's own painter. It says
 * nothing to a screen reader: the row's choice names the look.
 */
export function StartEndPicture({ kind, chosen }: { kind: FlagKind; chosen: FlagChoice }) {
  const { size, start, colour, end } = chosen
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height } = flagBox(size, kind)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, width * SCALE, height * SCALE)
    context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    paintFlagInto(context, { kind, size, start, colour, end, frame: STILL_FRAME, resolution: SCALE, plain: false })
  }, [kind, size, start, colour, end, width, height])
  return <canvas ref={canvas} className="settings__flag" width={width * SCALE} height={height * SCALE} style={{ width, height, background: CANVAS }} data-flag={kind} aria-hidden="true" />
}
