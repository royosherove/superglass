/**
 * The window in which the side panel gives way to the stage: the app starts it closed there, and opened there it
 * floats over the stage. The one place for the words; the style sheets say the same width where they must
 * (shell.css, factory.css: a style sheet cannot read it from here).
 */
export const NARROW_WINDOW = '(max-width: 900px)'

/** Whether the window is that narrow now. False where there is no window to ask (a test, the server). */
export function windowIsNarrow(): boolean {
  return typeof matchMedia === 'function' && matchMedia(NARROW_WINDOW).matches
}
