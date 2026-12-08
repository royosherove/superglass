import { useLayoutEffect, useState } from 'react'
import { useUI } from '../../../store/uiStore'
import { Button } from '../../kit'
import { setName } from './away'
import { PLACE_WITH_NO_STAGE, platePlace } from './platePlace'
import type { Box, PlatePlace, StageTop } from './platePlace'
import { STAGE_PARTS } from './stageParts'
import '../extend.css'
import './plate.css'

interface PaperPlateProps {
  /** The set the drawing is in. */
  set: string
  /** How many shapes of the drawing still wear a former paper of it. */
  shapes: number
  onNotNow: () => void
  onRepaint: () => void
}

/** "3 shapes of this drawing still have an earlier paper of Blueprint." */
function offerSaid(set: string, shapes: number): string {
  return `${shapes === 1 ? '1 shape of this drawing still has' : `${shapes} shapes of this drawing still have`} an earlier paper of ${setName(set)}.`
}

/** The box of the element `selector` finds, or null while there is none that takes room on the page. */
function boxOf(selector: string): Box | null {
  const box = document.querySelector(selector)?.getBoundingClientRect()
  return box && box.width > 0 && box.height > 0 ? box : null
}

/** What stands at the top of the stage now, and the side panel that may float over it. */
function stageTop(): StageTop {
  return { crumbs: boxOf(STAGE_PARTS.crumbs), card: boxOf(STAGE_PARTS.card), corner: boxOf(STAGE_PARTS.corner), side: boxOf(STAGE_PARTS.side) }
}

const samePlace = (a: PlatePlace | null, b: PlatePlace | null): boolean =>
  a === b || (a !== null && b !== null && a.top === b.top && a.left === b.left && a.maxWidth === b.maxWidth)

/**
 * Where the plate stands now, or null while the stage has no room for it (./platePlace.ts), measured again
 * whenever the page changes: the app's own tree draws the breadcrumb, a view's card, core's corner and the side
 * panel when it pleases, and each may come, grow and go while the plate waits for its answer.
 */
function usePlatePlace(): PlatePlace | null {
  const [place, setPlace] = useState<PlatePlace | null>(PLACE_WITH_NO_STAGE)
  useLayoutEffect(() => {
    const stage = document.querySelector(STAGE_PARTS.stage)
    if (!stage) return
    let frame = 0
    const measure = (): void => {
      frame = 0
      const next = platePlace(stage.getBoundingClientRect(), stageTop())
      setPlace((now) => (samePlace(now, next) ? now : next))
    }
    /** Once a frame at most, after the app's own tree has drawn. */
    const measureSoon = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure)
    }
    measure()
    const sizes = new ResizeObserver(measureSoon)
    sizes.observe(stage)
    // The side panel opens and closes by a class of the app's root, with no change of the page's tree.
    const side = document.querySelector(STAGE_PARTS.side)
    if (side) sizes.observe(side)
    const page = new MutationObserver(measureSoon)
    page.observe(document.body, { childList: true, subtree: true, characterData: true })
    window.addEventListener('resize', measureSoon)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      page.disconnect()
      window.removeEventListener('resize', measureSoon)
    }
  }, [])
  return place
}

function Plate({ set, shapes, onNotNow, onRepaint }: PaperPlateProps) {
  const place = usePlatePlace()
  if (place === null) return null
  return (
    <div className="xt-notice xt-paper" role="status" data-icons-repaint={set} style={place}>
      <span className="xt-notice__words">{offerSaid(set, shapes)}</span>
      <span className="xt-paper__answers">
        <Button size="sm" variant="ghost" onClick={onNotNow}>
          Not now
        </Button>
        <Button size="sm" onClick={onRepaint}>
          Repaint this drawing
        </Button>
      </span>
    </div>
  )
}

/**
 * The plate that offers "Repaint this drawing" (./paperPlateHost.tsx says when). It stands at the stage's top
 * until it is answered, and takes no keyboard. It is part of the interface and no part of the picture: while
 * the interface is hidden (presenting, a picture taken with no interface) it is not drawn, and it is back with
 * the interface (docs/design/ai-factory-spec.md, 2.8). Nor is it drawn while the top of the stage has no room
 * for it (a narrow window with a view's card and its panel): it is back with the room.
 */
export function PaperPlate(props: PaperPlateProps) {
  const interfaceShown = useUI((state) => state.showUI)
  return interfaceShown ? <Plate {...props} /> : null
}
