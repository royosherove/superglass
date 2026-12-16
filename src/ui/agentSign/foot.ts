import { useLayoutEffect, useState } from 'react'

/** A box of the window, px. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Where the sign stands on the stage: px from the stage's foot and right edge, its short form, and whether it has room at all. */
export interface Place {
  foot: number
  right: number
  narrow: boolean
  room: boolean
}

/** The gap above what the sign stands over, and its distance from the corner where it stands over nothing. */
const GAP = 8
const CORNER = 12
/** The room at the right of the stage that the sign may take: its greatest width and the corner's distance. */
const COLUMN = 270
/** Under this width of the stage the sign is its dot and its clock alone. */
const NARROW_UNDER = 600
/** A side panel that floats over the stage must leave this much of the stage, or nothing of the diagram is seen and the sign is not drawn. */
const LEAST_STAGE_LEFT = 88

/** What the sign stands above where it crosses the sign's column: the view bars, the card that steps a piece of work and what stays of the phases' window while it is put away. */
export const UNDER = '.chrome-viewbar__stack, .run-debug__card, .ph-away'
/** The card's root says where the card stands (ui/runDebug/RunDebugCard.tsx): the card moves without changing its size. */
const MOVED_BY = '.run-debug'
/** The side panel: in a narrow window it floats over the right of the stage (styles/shell.css). */
const PANEL = '.app__side'

const hasSize = (box: Box): boolean => box.right > box.left && box.bottom > box.top

/**
 * Where the sign stands: 8 px above the higher of the things under it that cross its column, 12 px above the
 * stage's foot where none does; 12 px left of the stage's right edge, or of a side panel that floats over the stage.
 */
export function placeOn(stage: Box, under: readonly Box[], panel: Box | null): Place {
  const edge = panel !== null && hasSize(panel) && panel.left < stage.right && panel.right > stage.left ? Math.max(stage.left, panel.left) : stage.right
  const tops = under.filter((box) => hasSize(box) && box.right > edge - COLUMN && box.left < edge).map((box) => box.top)
  return {
    foot: tops.length === 0 ? CORNER : Math.round(stage.bottom - Math.min(...tops)) + GAP,
    right: Math.round(stage.right - edge) + CORNER,
    narrow: stage.right - stage.left < NARROW_UNDER,
    room: edge === stage.right || edge - stage.left >= LEAST_STAGE_LEFT,
  }
}

/**
 * Keeps the sign where `placeOn` says, measured when the stage, the things under the sign or the side panel
 * change their size, come, go or are moved: no frame loop. It writes `--agent-sign-foot`, `--agent-sign-right`,
 * `data-narrow` and `data-no-room` on the sign, which its sheet reads, and says whether the stage is too narrow
 * for more than the sign's short form. Until the stage is measured it says narrow: nothing unfolds, and no
 * stream is opened, for the one draw before the stage's width is known.
 */
export function usePlace(sign: HTMLElement | null): boolean {
  const [narrow, setNarrow] = useState(true)
  useLayoutEffect(() => {
    const stage = sign?.parentElement
    if (!sign || !stage) return
    let stands = ''
    const measure = (): void => {
      const panel = document.querySelector(PANEL)
      const place = placeOn(stage.getBoundingClientRect(), [...stage.querySelectorAll(UNDER)].map((element) => element.getBoundingClientRect()), panel?.getBoundingClientRect() ?? null)
      const now = `${place.foot} ${place.right} ${place.narrow} ${place.room}`
      if (now === stands) return
      stands = now
      sign.style.setProperty('--agent-sign-foot', `${place.foot}px`)
      sign.style.setProperty('--agent-sign-right', `${place.right}px`)
      sign.toggleAttribute('data-narrow', place.narrow)
      sign.toggleAttribute('data-no-room', !place.room)
      setNarrow(place.narrow)
    }
    const sizes = new ResizeObserver(measure)
    const moves = new MutationObserver(measure)
    const watch = (): void => {
      sizes.disconnect()
      moves.disconnect()
      for (const element of [stage, ...stage.querySelectorAll(UNDER), ...document.querySelectorAll(PANEL)]) sizes.observe(element)
      for (const element of stage.querySelectorAll(MOVED_BY)) moves.observe(element, { attributes: true, attributeFilter: ['style'] })
      measure()
    }
    const comings = new MutationObserver(watch)
    comings.observe(stage, { childList: true, subtree: true })
    watch()
    return () => {
      sizes.disconnect()
      moves.disconnect()
      comings.disconnect()
    }
  }, [sign])
  return narrow
}
