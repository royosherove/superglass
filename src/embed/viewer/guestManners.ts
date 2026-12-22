/**
 * The manners of a diagram that is a guest in a page of a person's own. The wheel over the diagram is the
 * diagram's, as on the canvas of the app: it zooms with no key held, and so do a pinch and the wheel with
 * Ctrl or Cmd. The page stands still meanwhile, at the two ends of the zoom too, and scrolls under a wheel
 * beside the diagram and under one finger. A right press that did not drag gives the menu of the browser.
 * While the frame has the whole screen no page lies under the finger, and one finger moves the drawing.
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

/** One finger in the small frame: all that stands in the frame hands the browser its up and down. */
const IN_THE_FRAME = '* { touch-action: pan-y !important }'

/**
 * The root of the frame while it has the whole screen, in the two spellings that browsers have for it. A
 * browser drops a whole rule at a word of its selector that it does not know, so each spelling is the
 * selector of a rule of its own, and the rule of the small frame names neither.
 */
const HAS_THE_SCREEN = [':root:fullscreen', ':root:-webkit-full-screen'] as const

/**
 * One finger on the whole screen: every touch is the stage's again. The root alone says so. A browser gives
 * a touch what the thing under it and all that it stands in allow together, up to the nearest thing that
 * scrolls: the root's word holds for the stage, and a list that scrolls by itself keeps its up and down.
 */
const ON_THE_SCREEN = HAS_THE_SCREEN.map((root) => `${root} { touch-action: none !important }`)

/**
 * Gives one finger back to the page: drawn up or down over the diagram it scrolls the page, and the browser
 * takes the touch from the stage. The camera of the stage asks for every touch, as a property of the box
 * that its canvas stands in; a style sheet of the frame's own says otherwise for all that stands in the
 * frame, and wins. Two fingers still reach the stage. While the frame has the whole screen the same sheet
 * gives the one finger to the stage, by rules that the browser itself switches on and off: nothing listens
 * for the screen and no style is written when it comes or goes. In a browser that makes no style sheet by
 * script the touch stays the stage's, and the diagram is shown all the same.
 */
export function oneFingerScrollsThePage(page: Document): void {
  try {
    const Sheet = page.defaultView?.CSSStyleSheet
    if (!Sheet) return
    const sheet = new Sheet()
    sheet.replaceSync([IN_THE_FRAME, ...ON_THE_SCREEN].join('\n'))
    page.adoptedStyleSheets = [...page.adoptedStyleSheets, sheet]
  } catch {
    // Nothing to give back with.
  }
}
