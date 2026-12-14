/** What the wait needs of the window: `requestIdleCallback` where the browser has it. */
type Page = Pick<Window, 'setTimeout' | 'clearTimeout'> & Partial<Pick<Window, 'requestIdleCallback' | 'cancelIdleCallback'>>

/** The longest that a page which is never at rest keeps `begin` waiting, in milliseconds. */
export const AT_THE_LATEST_MS = 5000

/**
 * Runs `begin` when the browser next has nothing to do, so that it takes no time from the first drawing of the
 * page; in a browser that cannot say when that is, after what is under way. Answers what calls the wait off, or
 * ends what was begun.
 */
export function atRest(begin: () => () => void, page: Page = window): () => void {
  let end: () => void
  const run = (): void => {
    end = begin()
  }
  if (page.requestIdleCallback && page.cancelIdleCallback) {
    const asked = page.requestIdleCallback(run, { timeout: AT_THE_LATEST_MS })
    end = () => page.cancelIdleCallback?.(asked)
  } else {
    const timer = page.setTimeout(run, 0)
    end = () => page.clearTimeout(timer)
  }
  return () => end()
}
