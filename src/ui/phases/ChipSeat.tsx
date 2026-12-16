import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import type { Phase } from '../../model/types'
import { stageOnPage } from '../../scene/bridge'
import { selectionBarRead, stageBars } from '../../scene/factory/stageText'
import { CORNERS } from '../whatIs/corner'
import type { StageCorner } from '../whatIs/corner'
import { inCornersOnScreen } from '../whatIs/onStage'
import { onBarPartsChanged, windowSeat } from './barParts'
import { chipStands, FIRST_CORNER } from './chipCorner'
import { LOOKED_EVERY, stageFrame } from './windowFrame'

/** The corner the chip stands in and its distance from that corner's two edges of the stage, in px. */
interface Stands {
  corner: StageCorner
  from: CSSProperties
}

/**
 * Where the chip stands right now, read from the page: in its corner of the box the window may stand in, clear of
 * what stands in a corner already (the bars and cards of the stage but the tools of a selection, which keep off
 * the chip themselves; the view cube; the cards of the page). Null where there is no stage to measure.
 */
function standsNow(chip: HTMLElement | null): Stands | null {
  const stage = stageOnPage()
  const frame = stageFrame()
  if (!chip || !stage || !frame) return null
  const bars = stageBars(true)
  const tools = selectionBarRead()
  const onPage = { left: frame.corner.x, top: frame.corner.y, width: stage.width, height: stage.height }
  const cards = inCornersOnScreen(onPage).map((card) => ({ x: card.left - onPage.left, y: card.top - onPage.top, width: card.width, height: card.height }))
  const size = { width: chip.offsetWidth, height: chip.offsetHeight }
  const { corner, box } = chipStands(FIRST_CORNER, frame.box, size, [...bars.filter((bar) => bar !== tools), ...cards])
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
 * the stage: a corner of the stage. The chip itself comes from the window's slot (./barParts.ts). It ends nothing
 * of the stage's top and takes no room from a fit; the stage's room reads it from the page where it stands
 * (src/stageRoom/ranks.ts). Its place is looked at again as a moved window's is, and when the browser's window
 * changes its size; until the stage is measured the sheet lays it in the first corner (./phases.css).
 */
export function ChipSeat({ phases }: { phases: readonly Phase[] }) {
  const seat = useSyncExternalStore(onBarPartsChanged, windowSeat, windowSeat)
  const chip = useRef<HTMLDivElement>(null)
  const [stands, setStands] = useState<Stands | null>(null)
  useLayoutEffect(() => {
    const look = (): void => {
      const now = standsNow(chip.current)
      setStands((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now))
    }
    look()
    const looking = setInterval(look, LOOKED_EVERY)
    window.addEventListener('resize', look)
    return () => {
      clearInterval(looking)
      window.removeEventListener('resize', look)
    }
  }, [seat])
  if (!seat) return null
  return (
    <div ref={chip} className="ph-away" data-corner={stands?.corner ?? FIRST_CORNER} style={stands?.from}>
      {seat.away(phases)}
    </div>
  )
}
