import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { getRoutes } from '../../geometry/routing'
import { bridge, worldToScreen } from '../../scene/bridge'
import { stageBars } from '../../scene/factory/stageText'
import { freeNow } from '../../scene/stage/freeNow'
import { apartOnStage } from '../../store/apartOnStage'
import { getDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { onBarPlacedAnew } from '../chrome/barPlaced'
import { messageBoxes } from '../chrome/toastPointer'
import { screenBounds, selectionWorldPoints } from '../inspector/anchor'
import type { Box } from '../kit/placement'
import { signTop } from './place'

/*
 * Where the sign stands on the page, measured: its home at the top middle of the free part of the stage, and
 * what stands on the page that it gives way to (./place.ts has the rule). Everything here is in pixels of the
 * window; the style sheet takes the answer as two values of the overlay the sign is laid out in.
 */

const NOWHERE: Box = { left: 0, top: 0, width: 0, height: 0 }

/**
 * The bars of the stage, the toolbar of the selection among them, read from the page NOW: the toolbar moves in
 * the frame its shape is selected in, and a sign that lay on it for a quarter of a second would then jump.
 */
function barsOfStage(stage: Box): Box[] {
  return stageBars(true).map((bar) => ({ left: stage.left + bar.x, top: stage.top + bar.y, width: bar.width, height: bar.height }))
}

/** The selection on the screen, as the toolbar that follows it measures it: the shapes with the names under them. */
function selectionOnScreen(): Box | null {
  const doc = apartOnStage(getDoc())
  const { nodeIds, edgeIds } = useUI.getState().selection
  const seen = screenBounds(selectionWorldPoints(doc, nodeIds, edgeIds, getRoutes(doc)), worldToScreen)
  return seen ? { left: seen.left, top: seen.top, width: seen.right - seen.left, height: seen.bottom - seen.top } : null
}

/** The sign's two values of the style sheet (./layerSign.css), each from the overlay's top left-hand corner. */
interface Stands {
  left: string
  top: string
}

/** Where the sign stands at this moment: its home, or under what stands there that it gives way to. */
function standsNow(sign: HTMLElement): Stands {
  const overlay: Box = sign.offsetParent?.getBoundingClientRect() ?? NOWHERE
  const stage: Box = bridge.root?.gl.domElement.getBoundingClientRect() ?? overlay
  const bars = barsOfStage(stage)
  const part = freeNow()
  const free: Box = part ? { left: stage.left + part.x, top: stage.top + part.y, width: part.width, height: part.height } : stage
  // Under the bar "Showing n of m shapes" the overlay starts lower than the stage does (src/scene/overlay/overlay.css).
  const roomTop = Math.max(free.top, overlay.top)
  const middle = part ? free.left + free.width / 2 : overlay.left + overlay.width / 2

  // The sign as the page has it now, under the value it was last given: what the style sheet keeps above it is its gap.
  const box = sign.getBoundingClientRect()
  const given = Number.parseFloat(sign.style.getPropertyValue('--layer-sign-top')) || 0
  const gap = box.top - overlay.top - given
  const home: Box = { left: middle - box.width / 2, top: roomTop + gap, width: box.width, height: box.height }
  const selection = selectionOnScreen()
  const top = signTop({ home, gap, lowest: free.top + free.height }, [...messageBoxes(), ...bars], selection ? [selection] : [])

  return {
    left: part ? `${middle - overlay.left}px` : '50%',
    top: `${Math.round(top - gap - overlay.top)}px`,
  }
}

/**
 * Stands the sign in its place for as long as it is up: at once, so that it is there before the browser first
 * paints it, then on every animation frame, as the selection's toolbar follows the stage
 * (src/ui/inspector/useFollowSelection.ts), and in the pass that places that toolbar anew
 * (src/ui/chrome/barPlaced.ts): the sign's own frame may come before that pass, and the sign would lie on the
 * tools until the next. While a shape is armed the sign stands for long: the interface is hidden and shown, the
 * window changes its size, a card, a message or the selection's toolbar comes and goes. Where it stands is the
 * page's own layout: it is written straight to the element, and only when it moved; `moved` is then told, for
 * whoever stands by where the sign is.
 */
export function useSignPlace(up: boolean, moved?: () => void): RefObject<HTMLDivElement | null> {
  const sign = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = sign.current
    if (!up || !element) return
    let stands: Stands | null = null
    const place = () => {
      const now = standsNow(element)
      if (stands?.left === now.left && stands.top === now.top) return
      stands = now
      element.style.setProperty('--layer-sign-left', now.left)
      element.style.setProperty('--layer-sign-top', now.top)
      moved?.()
    }
    place()
    let frame = requestAnimationFrame(function follow() {
      place()
      frame = requestAnimationFrame(follow)
    })
    const stopHearingBar = onBarPlacedAnew(place)
    return () => {
      cancelAnimationFrame(frame)
      stopHearingBar()
    }
  }, [up, moved])
  return sign
}
