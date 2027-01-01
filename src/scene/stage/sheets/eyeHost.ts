import { useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import type { RefObject } from 'react'
import { findStage } from '../../overlay/stageDom'

/**
 * Where the eyes of the layers' name tabs stand in the page (TabEye.tsx).
 *
 * They are HTML at places of the scene, and the scene puts such HTML beside its canvas. In the page that is
 * BEFORE the bars and cards that float over the stage, and Tab goes by the page: it came to every eye before
 * it came to the first bar, so the button of a card that stood two steps of Tab from a bar stood three or more
 * from it. What a person reached by the keyboard they still reach, in as many steps: the eyes stand in an overlay
 * of their own at the END of the stage, where Tab comes to them after the last of the bars and cards.
 *
 * It is one more of the stage's overlays (`.app__overlay`, styles/shell.css): it covers the stage and takes no
 * pointer itself, what stands in it does. Last in the page, for Tab, it is the lowest of them in the stacking:
 * it stands on the canvas and UNDER the bars, the cards and the legend that float over the stage (one rule of
 * styles/shell.css, at a level that styles/tokens.css names), so that whatever lies over an eye covers it and
 * takes the click. By the same class it is part of "the bars on the stage" that F6 goes to
 * (commands/defs/focus.ts).
 */

/** The eyes' overlay carries this attribute. */
export const EYE_HOST_ATTRIBUTE = 'data-layer-eyes'

/**
 * The eyes' overlay of the stage this canvas is on; null off a stage. It is made by whoever asks first: the
 * stage's input as it is attached (../input.ts lays the stage's wheel on it, so that a wheel on an eye zooms
 * the stage), before any eye stands in it.
 */
export function eyeHost(canvas: Element): HTMLElement | null {
  const stage = findStage(canvas)
  if (!stage) return null
  const there = [...stage.children].find((child): child is HTMLElement => child.hasAttribute(EYE_HOST_ATTRIBUTE))
  if (there) return there
  const host = document.createElement('div')
  host.className = 'app__overlay'
  host.setAttribute(EYE_HOST_ATTRIBUTE, '')
  // Each eye is placed from the corner of the canvas. A bar over the stage moves the other overlays down
  // (`top` in ui/phases/phases.css and ../../overlay/overlay.css), and this one stays on the canvas.
  host.style.inset = '0'
  return stage.appendChild(host)
}

/** The eyes' overlay of the stage that is being drawn, as the scene's HTML takes a place to stand in. */
export function useEyeHost(): RefObject<HTMLElement> | undefined {
  const canvas = useThree((three) => three.gl.domElement)
  return useMemo(() => {
    const host = eyeHost(canvas)
    return host ? { current: host } : undefined
  }, [canvas])
}
