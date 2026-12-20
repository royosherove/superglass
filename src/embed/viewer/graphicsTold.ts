/**
 * Tells, once, that the browser has taken the graphics of a canvas inside an element away: what stood drawn
 * on it is gone. The browser says so to the canvas alone, so it is heard on the way down to it. Answers with
 * the way to stop listening.
 */
export function tellWhenGraphicsGo(within: HTMLElement, gone: () => void): () => void {
  const hears = (): void => gone()
  within.addEventListener('webglcontextlost', hears, { capture: true, once: true })
  return () => within.removeEventListener('webglcontextlost', hears, { capture: true })
}
