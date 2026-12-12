import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/**
 * Whether a picture is in sight, as the browser says it: not while its part's rows are closed or another tab of
 * Settings shows, nor while it is scrolled out of the tab's rows. Where the browser cannot say, it counts as seen.
 */
export function useInSight(picture: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (!picture.current || typeof IntersectionObserver === 'undefined') return
    const sight = new IntersectionObserver((told) => setSeen(told[told.length - 1].isIntersecting))
    sight.observe(picture.current)
    return () => sight.disconnect()
  }, [picture])
  return seen
}
