/**
 * The manners of a diagram that is a guest in a page of a person's own. The wheel over the diagram is the
 * diagram's, as on the canvas of the app: it zooms with no key held, and so do a pinch and the wheel with
 * Ctrl or Cmd. The page stands still meanwhile, at the two ends of the zoom too, and scrolls under a wheel
 * beside the diagram and under one finger. A right press that did not drag gives the menu of the browser.
 *
 * The stage itself takes every wheel and every right press for the drawing, as it must in the app. Nothing
 * of the stage changes here: each event is heard at the window of the frame on its way down, before the
 * canvas hears it, and the ask for a menu is stopped there where it is the page's.
 */

/** How far a right press must move, in pixels, to be a drag of the camera and not a press for the menu. */
export const RIGHT_DRAG = 4

/** What the manners hear of the window of a frame. */
type FrameWindow = Pick<Window, 'addEventListener' | 'removeEventListener'>

const ON_THE_WAY_DOWN = { capture: true, passive: false } as const

/** Keeps the manners in a frame, and answers with the way to stop. */
export function beAGoodGuest(frame: FrameWindow): () => void {
  // Every wheel goes on down to the stage. It is refused here, wherever in the frame it is turned, as the stage hears none over a control of the bar: the page would scroll, and at a pinch, which comes as a wheel with Ctrl, a browser would zoom the whole page.
  const onWheel = (wheel: WheelEvent): void => wheel.preventDefault()

  let rightPress: { x: number; y: number } | undefined
  const onPointerDown = (press: PointerEvent): void => {
    if (press.button === 2) rightPress = { x: press.clientX, y: press.clientY }
  }
  const onContextMenu = (asked: MouseEvent): void => {
    const dragged = rightPress !== undefined && Math.hypot(asked.clientX - rightPress.x, asked.clientY - rightPress.y) > RIGHT_DRAG
    rightPress = undefined
    // After a right drag the camera's own refusal stands. Otherwise nothing under the window hears the ask, so nothing refuses the menu.
    if (!dragged) asked.stopPropagation()
  }

  frame.addEventListener('wheel', onWheel, ON_THE_WAY_DOWN)
  frame.addEventListener('pointerdown', onPointerDown, true)
  frame.addEventListener('contextmenu', onContextMenu, true)
  return () => {
    frame.removeEventListener('wheel', onWheel, ON_THE_WAY_DOWN)
    frame.removeEventListener('pointerdown', onPointerDown, true)
    frame.removeEventListener('contextmenu', onContextMenu, true)
  }
}

/**
 * Gives one finger back to the page: drawn up or down over the diagram it scrolls the page, and the browser
 * takes the touch from the stage. The camera of the stage asks for every touch, as a property of the box
 * that its canvas stands in; a style sheet of the frame's own says otherwise for all that stands in the
 * frame, and wins. Two fingers still reach the stage. In a browser that makes no style sheet by script the
 * touch stays the stage's, and the diagram is shown all the same.
 */
export function oneFingerScrollsThePage(page: Document): void {
  try {
    const Sheet = page.defaultView?.CSSStyleSheet
    if (!Sheet) return
    const sheet = new Sheet()
    sheet.replaceSync('* { touch-action: pan-y !important }')
    page.adoptedStyleSheets = [...page.adoptedStyleSheets, sheet]
  } catch {
    // Nothing to give back with.
  }
}
