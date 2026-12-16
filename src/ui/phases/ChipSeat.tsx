import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import type { WindowFrame } from '../kit'
import type { Box } from '../kit/headDrag'
import type { Phase } from '../../model/types'
import { stageOnPage } from '../../scene/bridge'
import { selectionBarRead, stageBars } from '../../scene/factory/stageText'
import { CORNERS } from '../whatIs/corner'
import type { StageCorner } from '../whatIs/corner'
import { inCornersOnScreen } from '../whatIs/onStage'
import { onBarPartsChanged, windowSeat } from './barParts'
import { chipStands, chipStoodIn, nearestCorner } from './chipCorner'
import { useChipDrag } from './useChipDrag'
import { FRAMES_FOR_A_STAGE, LOOKED_EVERY, stageFrame } from './windowFrame'
import { seatChip, usePhasesWindow } from './windowKept'

/** The corner the chip stands in and its distance from that corner's two edges of the stage, in px. */
interface Stands {
  corner: StageCorner
  from: CSSProperties
}

/**
 * What stands in a corner of the stage already, read from the page, each box counted from the stage's top left
 * corner: the bars and cards of the stage but the tools of a selection, which keep off the chip themselves; the
 * view cube; the cards of the page.
 */
function takenNow(stage: { width: number; height: number }, frame: WindowFrame): Box[] {
  const bars = stageBars(true)
  const tools = selectionBarRead()
  const onPage = { left: frame.corner.x, top: frame.corner.y, width: stage.width, height: stage.height }
  const cards = inCornersOnScreen(onPage).map((card) => ({ x: card.left - onPage.left, y: card.top - onPage.top, width: card.width, height: card.height }))
  return [...bars.filter((bar) => bar !== tools), ...cards]
}

/**
 * Where the chip stands right now, read from the page: in the corner `asked` of the box the window may stand in,
 * clear of what stands in a corner already. Null where there is no stage to measure.
 */
function standsNow(chip: HTMLElement | null, asked: StageCorner): Stands | null {
  const stage = stageOnPage()
  const frame = stageFrame()
  if (!chip || !stage || !frame) return null
  const size = { width: chip.offsetWidth, height: chip.offsetHeight }
  const { corner, box } = chipStands(asked, frame.box, size, takenNow(stage, frame))
  const { right, foot } = CORNERS[corner]
  return {
    corner,
    from: {
      ...(right ? { right: stage.width - box.x - box.width, left: 'auto' } : { left: box.x, right: 'auto' }),
      ...(foot ? { bottom: stage.height - box.y - box.height, top: 'auto' } : { top: box.y, bottom: 'auto' }),
    },
  }
}

/**
 * THE ONE SEAT OF THE CHIP that stays while the phases' window is put away, in every view where a phase holds
 * the stage: a corner of the stage, the one this browser keeps (./windowKept.ts). The chip itself comes from the window's slot (./barParts.ts). It ends nothing
 * of the stage's top and takes no room from a fit; the stage's room reads it from the page where it stands
 * (src/stageRoom/ranks.ts). Its place is looked at again as a moved window's is, and when the browser's window
 * changes its size. A page that has just loaded draws the seat before there is a stage to measure: until there
 * is one the sheet lays the chip in the corner the seat names (./phases.css) and every frame looks again, for
 * `FRAMES_FOR_A_STAGE` frames at the most, so the chip never waits beside its corner for the next look. It tells
 * the corner in which the chip stands, for the command that takes it one corner on (./chipCorner.ts). A person
 * takes it anywhere but on the arrows of its picker and drags it (./useChipDrag.ts): let go, it rests in the
 * nearest corner that is free, at once, and that corner is kept.
 */
export function ChipSeat({ phases }: { phases: readonly Phase[] }) {
  const seat = useSyncExternalStore(onBarPartsChanged, windowSeat, windowSeat)
  const chip = useRef<HTMLDivElement>(null)
  const asked = usePhasesWindow((s) => s.corner)
  const [stands, setStands] = useState<Stands | null>(null)
  useLayoutEffect(() => {
    const look = (): boolean => {
      const now = standsNow(chip.current, asked)
      chipStoodIn(now?.corner ?? asked)
      setStands((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now))
      return now !== null
    }
    let nextFrame = 0
    let frames = 0
    const untilMeasured = (): void => {
      if (!look() && seat && ++frames <= FRAMES_FOR_A_STAGE) nextFrame = requestAnimationFrame(untilMeasured)
    }
    untilMeasured()
    const looking = setInterval(look, LOOKED_EVERY)
    window.addEventListener('resize', look)
    return () => {
      cancelAnimationFrame(nextFrame)
      clearInterval(looking)
      window.removeEventListener('resize', look)
      chipStoodIn(null)
    }
  }, [seat, asked])
  const drag = useChipDrag((at) => {
    const stage = stageOnPage()
    const frame = stageFrame()
    if (stage && frame) seatChip(nearestCorner(at, frame.box, takenNow(stage, frame), stands?.corner ?? asked))
  })
  if (!seat) return null
  const from = drag.held ? { left: drag.held.x, top: drag.held.y, right: 'auto', bottom: 'auto' } : stands?.from
  return (
    <div ref={chip} className="ph-away" data-corner={stands?.corner ?? asked} data-held={drag.held ? '' : undefined} style={from} onPointerDown={drag.onPointerDown}>
      {seat.away(phases)}
    </div>
  )
}
